import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { buildRedirectsFile } from '../lib/legacyRedirects'

/**
 * Emits `_redirects` into the client build output from the single source of truth
 * in `lib/legacyRedirects.ts`. `pnpm cf:prepare` adapts it, and Cloudflare issues real 301s from it on
 * production, the dev site and PR previews.
 *
 * Mirrors `plugins/vike-sitemap.ts`: generated at build time, never committed, so it cannot drift.
 */
export function legacyRedirectsPlugin(): Plugin {
  let resolvedOutDir: string
  let clientOutDir: string
  let isSSRBuild = false
  let ran = false

  return {
    name: 'legacy-redirects-plugin',
    configResolved(config) {
      isSSRBuild = !!config.build.ssr
      resolvedOutDir = config.build.outDir ? path.resolve(config.build.outDir) : path.resolve('dist')
      clientOutDir = resolvedOutDir.endsWith(`${path.sep}client`) ? resolvedOutDir : path.join(resolvedOutDir, 'client')
    },
    async closeBundle() {
      if (isSSRBuild) return
      if (ran) return
      ran = true

      await fs.mkdir(clientOutDir, { recursive: true })
      const content = buildRedirectsFile()
      await fs.writeFile(path.join(clientOutDir, '_redirects'), content, 'utf8')
    },
  }
}
