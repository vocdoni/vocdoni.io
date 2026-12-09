import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { withTrailingSlash } from '../lib/url-form'

// Dev-only middleware that serves Keystatic's local API at /api/keystatic/*, so
// the admin at /keystatic can read and write content files on disk during
// `pnpm dev`. Keystatic storage is local-only, so there is no production API
// counterpart; this plugin is inert outside `vite serve`.
//
// Keystatic (and its React-heavy deps) are imported lazily inside configureServer
// so they never enter the production build graph or the config-load module graph.

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })

const headerEntries = (headers: unknown): [string, string][] => {
  if (!headers) return []
  if (typeof Headers !== 'undefined' && headers instanceof Headers) return [...headers.entries()]
  if (Array.isArray(headers)) return headers as [string, string][]
  return Object.entries(headers as Record<string, string>)
}

export function keystaticApiPlugin(): Plugin {
  return {
    name: 'keystatic-local-api',
    apply: 'serve',
    async configureServer(server) {
      // Vike 301s a slashless /keystatic route to its slash form, whose empty last segment makes
      // Keystatic's router answer Not found. Adding the slash here serves 200 and keeps the URL slashless.
      server.middlewares.use((req: IncomingMessage & { originalUrl?: string }, _res: ServerResponse, next) => {
        const path = req.url?.split(/[?#]/)[0] ?? ''
        if (path === '/keystatic' || path.startsWith('/keystatic/')) {
          // Vike reads req.originalUrl first, so both must change.
          req.url = req.originalUrl = withTrailingSlash(req.url ?? '')
        }
        next()
      })

      // Load keystatic.config through Vite's runtime module loader rather than a
      // static `import('../keystatic.config')`. A relative dynamic import is
      // statically analyzable, so Vite's esbuild config bundler inlines the config
      // file and hoists its `import '@keystatic/core'` to eager evaluation at
      // config-load time - before Vite sets NODE_ENV=production. That pins React to
      // its development build while react-dom later loads production, breaking the
      // prerender pass with "dispatcher.getOwner is not a function". ssrLoadModule
      // keeps keystatic (and React) out of the config graph entirely.
      const [{ makeGenericAPIRouteHandler }, keystaticConfig] = await Promise.all([
        import('@keystatic/core/api/generic'),
        server.ssrLoadModule('/keystatic.config.ts').then((m) => m.default),
      ])
      const handler = makeGenericAPIRouteHandler({ config: keystaticConfig })

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        if (!req.url || !req.url.startsWith('/api/keystatic')) return next()
        try {
          const host = req.headers.host || 'localhost'
          const request = {
            method: req.method || 'GET',
            url: `http://${host}${req.url}`,
            headers: {
              get: (name: string) => {
                const value = req.headers[name.toLowerCase()]
                return Array.isArray(value) ? value.join(', ') : (value ?? null)
              },
            },
            json: async () => {
              const body = await readBody(req)
              return body ? JSON.parse(body) : undefined
            },
          }

          const result = await handler(request)
          res.statusCode = result.status ?? 200
          for (const [key, value] of headerEntries(result.headers)) res.setHeader(key, value)
          res.end(result.body == null ? undefined : Buffer.from(result.body as Uint8Array | string))
        } catch (error) {
          server.config.logger.error(`[keystatic] ${(error as Error).message}`)
          res.statusCode = 500
          res.end('Keystatic API error')
        }
      })
    },
  }
}
