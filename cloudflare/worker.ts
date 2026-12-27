import { classifyAgent } from '../lib/agent-category.ts'
import { HSTS_VALUE } from '../lib/cloudflare-assets.ts'
import { buildHttpLogEvent, captureEndpoint, DEFAULT_POSTHOG_HOST, isDocumentPath } from '../lib/http-log.ts'
import { MARKDOWN_CONTENT_TYPE, markdownTwinFor, mergeVary, prefersMarkdown } from '../lib/markdown-negotiation.ts'
import { resolveRootLocale } from '../lib/locale-match.ts'
import { locales, localeDefault } from '../locales/index.ts'

export interface Env {
  ASSETS: { fetch(input: Request | URL | string): Promise<Response> }
  POSTHOG_KEY?: string
  POSTHOG_HOST?: string
  /** Set only on the production Worker; www and http requests are redirected to it. */
  CANONICAL_HOST?: string
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}

type CloudflareRequest = Request & { cf?: { verifiedBotCategory?: string | null } }

/** Only HSTS: `_headers` is not applied to responses built here. */
const redirect = (status: number, location: string, headers: HeadersInit = {}): Response =>
  new Response(null, { status, headers: { ...headers, location, 'strict-transport-security': HSTS_VALUE } })

/** Turns a 307 or a 404 from the assets into a 301, keeping the headers they carry. */
const movedPermanently = (response: Response, location: string): Response => {
  const headers = new Headers(response.headers)
  headers.delete('content-type')
  headers.delete('content-length')
  headers.delete('etag')
  headers.set('location', location)
  headers.set('strict-transport-security', HSTS_VALUE)
  return new Response(null, { status: 301, headers })
}

function canonicalRedirect(request: Request, canonicalHost: string): Response | null {
  const url = new URL(request.url)
  const fromWww = url.hostname === `www.${canonicalHost}`
  const fromHttp = url.hostname === canonicalHost && url.protocol === 'http:'
  if (!fromWww && !fromHttp) return null
  return redirect(301, `https://${canonicalHost}${url.pathname}${url.search}`)
}

/** Logs a bot's page fetch to PostHog. It is isolated from the response: any failure is swallowed. */
function reportCrawler(request: Request, env: Env, ctx: ExecutionContext): void {
  try {
    if (request.method !== 'GET' || !env.POSTHOG_KEY) return
    const url = new URL(request.url)
    if (!isDocumentPath(url.pathname)) return
    const userAgent = request.headers.get('user-agent')
    const agent = classifyAgent(userAgent, (request as CloudflareRequest).cf?.verifiedBotCategory)
    if (!agent) return
    const send = buildHttpLogEvent(
      {
        url: request.url,
        userAgent,
        ip: request.headers.get('cf-connecting-ip'),
        referrer: request.headers.get('referer'),
        agentCategory: agent.category,
        agentCategorySource: agent.source,
        requestId: request.headers.get('cf-ray'),
        method: request.method,
        host: 'cloudflare',
      },
      env.POSTHOG_KEY
    )
      .then((event) =>
        fetch(captureEndpoint(env.POSTHOG_HOST || DEFAULT_POSTHOG_HOST), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(event),
          signal: AbortSignal.timeout(2000),
        })
      )
      .then(
        () => undefined,
        () => undefined
      )
    ctx.waitUntil(send)
  } catch {
    // Reporting must never affect the response.
  }
}

function rootRedirect(request: Request): Response {
  const locale = resolveRootLocale(
    request.headers.get('cookie'),
    request.headers.get('accept-language'),
    locales,
    localeDefault
  )
  const { search } = new URL(request.url)
  return redirect(302, `/${locale}/${search}`, {
    vary: 'Accept-Language, Cookie',
    'cache-control': 'private, no-store',
  })
}

/** Serves the markdown twin of a page to clients that ask for it. Falls through (undefined) otherwise. */
async function markdownResponse(request: Request, url: URL, env: Env): Promise<Response | undefined> {
  if (request.method !== 'GET' || !prefersMarkdown(request.headers.get('accept'))) return
  const twin = markdownTwinFor(url.pathname, locales)
  if (!twin) return
  const response = await env.ASSETS.fetch(new Request(new URL(twin, url)))
  if (!response.ok) return

  const headers = new Headers(response.headers)
  // The body comes out of fetch already decoded, so these would describe bytes we no longer have.
  headers.delete('content-encoding')
  headers.delete('content-length')
  headers.set('content-type', MARKDOWN_CONTENT_TYPE)
  headers.set('vary', mergeVary(headers.get('vary'), 'Accept'))
  return new Response(response.body, { status: response.status, headers })
}

/** Lowercases the letters of a path but not its `%XX` escapes, which are case-sensitive for the assets. */
const lowercaseLetters = (pathname: string): string =>
  pathname
    .split(/(%[0-9a-fA-F]{2})/)
    .map((part, index) => (index % 2 === 1 ? part : part.toLowerCase()))
    .join('')

async function assetResponse(request: Request, url: URL, env: Env): Promise<Response> {
  const response = await env.ASSETS.fetch(request)
  if (response.status === 307) return movedPermanently(response, response.headers.get('location') ?? url.href)
  if (response.status !== 404) return response

  const lowerPath = lowercaseLetters(url.pathname)
  if (lowerPath === url.pathname) return response

  // Built from `url` and not from a string: `new URL('//evil.com/', url)` would change the host.
  const lowerUrl = new URL(url)
  lowerUrl.pathname = lowerPath
  // Manual, so a 307 (the slash form) is read here and not followed.
  const lower = await env.ASSETS.fetch(new Request(lowerUrl, { redirect: 'manual' }))
  // The origin prefix keeps a path such as `//EVIL.com/` on this site.
  if (lower.status === 200) return movedPermanently(response, `${url.origin}${lowerPath}${url.search}`)
  if (lower.status !== 307) return response

  const location = lower.headers.get('location')
  if (!location) return response
  const target = new URL(location, lowerUrl)
  // A protocol-relative Location would leave the site; the requested path itself is never a target.
  if (target.origin !== url.origin || target.pathname === url.pathname) return response
  target.search = url.search
  return movedPermanently(response, target.href)
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (env.CANONICAL_HOST) {
      const canonical = canonicalRedirect(request, env.CANONICAL_HOST)
      if (canonical) return canonical
    }
    reportCrawler(request, env, ctx)
    try {
      const url = new URL(request.url)
      if (url.pathname === '/') return rootRedirect(request)
      const markdown = await markdownResponse(request, url, env)
      if (markdown) return markdown
      return await assetResponse(request, url, env)
    } catch {
      return env.ASSETS.fetch(request)
    }
  },
}
