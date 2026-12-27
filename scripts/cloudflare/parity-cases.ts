import { LEGACY_REDIRECTS } from '../../lib/legacyRedirects.ts'

export type ParityTarget = 'cloudflare' | 'netlify'

export interface ParityCase {
  name: string
  path: string
  requestHeaders?: Record<string, string>
  status: number
  /** Expected Location as a path plus search; the runner also requires the base URL's origin. */
  location?: string
  /** Exact value, pattern, or `null` for a header that must be absent. */
  headers?: Record<string, string | RegExp | null>
  bodyIncludes?: string
  cloudflareOnly?: boolean
}

const HSTS = { 'strict-transport-security': 'max-age=31536000' }
const ROOT_HEADERS = { vary: 'Accept-Language, Cookie', 'cache-control': 'private, no-store' }
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
// `Vary` may list other values before or after Accept, so match it as one list item.
const VARY_ACCEPT = /(^|,\s*)Accept(\s*,|$)/

function redirectCases(): ParityCase[] {
  // Both slash forms: Netlify and the Worker must answer the source with or without the trailing slash.
  const cases = LEGACY_REDIRECTS.flatMap(({ from, to }) =>
    [from, `${from}/`].map((path): ParityCase => ({ name: `legacy ${path}`, path, status: 301, location: to }))
  )
  const product = LEGACY_REDIRECTS.find(({ from }) => from === '/product')
  if (!product) throw new Error('/product is no longer a legacy redirect: update the query case')
  cases.push({
    name: 'legacy redirect keeps the query',
    path: `${product.from}?x=1`,
    status: 301,
    location: `${product.to}?x=1`,
  })
  return cases
}

function slashCases(): ParityCase[] {
  return [
    { name: 'locale root gets a trailing slash', path: '/en', status: 301, location: '/en/' },
    { name: 'page gets a trailing slash', path: '/en/pricing', status: 301, location: '/en/pricing/' },
    { name: 'slash redirect keeps the query', path: '/en?utm=1', status: 301, location: '/en/?utm=1' },
    { name: '.html page is canonicalised', path: '/en/pricing.html', status: 301, location: '/en/pricing/' },
    { name: 'uppercase locale is lowercased', path: '/EN/', status: 301, location: '/en/' },
    { name: 'uppercase locale without a slash gets one', path: '/EN', status: 301, location: '/en/' },
    { name: 'uppercase page is lowercased', path: '/En/pricing', status: 301, location: '/en/pricing/' },
    { name: 'missing accented path is 404', path: '/ca/participaci%C3%B3', status: 404 },
  ]
}

function rootCases(): ParityCase[] {
  return [
    { name: 'root without preferences', path: '/', status: 302, location: '/en/', headers: ROOT_HEADERS },
    {
      name: 'root follows Accept-Language',
      path: '/',
      requestHeaders: { 'accept-language': 'ca,en;q=0.5' },
      status: 302,
      location: '/ca/',
      headers: ROOT_HEADERS,
    },
    {
      name: 'root weighs Accept-Language by q-value',
      path: '/',
      requestHeaders: { 'accept-language': 'fr;q=0.2, ca;q=0.9' },
      status: 302,
      location: '/ca/',
      headers: ROOT_HEADERS,
    },
    {
      name: 'root honours the language cookie',
      path: '/',
      requestHeaders: { cookie: 'nf_lang=es' },
      status: 302,
      location: '/es/',
      headers: ROOT_HEADERS,
    },
    { name: 'root keeps the query', path: '/?a=1', status: 302, location: '/en/?a=1', headers: ROOT_HEADERS },
  ]
}

/** `noindex` is the NOINDEX build. A workers.dev host adds its own `noindex` to a production build. */
function robotsHeader(noindex: boolean, workersDev: boolean): RegExp | string | null {
  if (noindex) return /noindex, nofollow/
  return workersDev ? 'noindex' : null
}

function pageCases(robots: RegExp | string | null): ParityCase[] {
  return [
    {
      name: 'locale home has the security headers',
      path: '/en/',
      status: 200,
      headers: {
        ...HSTS,
        'x-frame-options': 'DENY',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'content-security-policy': /^default-src 'self'/,
        link: /rel="api-catalog"/,
        'x-robots-tag': robots,
      },
    },
  ]
}

function markdownCases(): ParityCase[] {
  const markdown = { 'content-type': 'text/markdown; charset=utf-8', vary: VARY_ACCEPT, 'x-robots-tag': /noindex/ }
  const accept = { accept: 'text/markdown' }
  return [
    {
      name: 'markdown twin of the docs index',
      path: '/en/developers/docs/',
      requestHeaders: accept,
      status: 200,
      headers: markdown,
    },
    {
      name: 'markdown twin without the trailing slash',
      path: '/en/developers/docs',
      requestHeaders: accept,
      status: 200,
      headers: markdown,
    },
    {
      name: 'browser Accept gets HTML, not the twin',
      path: '/en/developers/docs/',
      requestHeaders: { accept: BROWSER_ACCEPT },
      status: 200,
      headers: { 'content-type': /^text\/html/ },
    },
    {
      name: 'docs .md mirror is noindexed',
      path: '/en/developers/docs.md',
      status: 200,
      headers: { 'x-robots-tag': /noindex/ },
    },
  ]
}

function fileCases(): ParityCase[] {
  return [
    {
      name: 'api catalog is a linkset',
      path: '/.well-known/api-catalog',
      status: 200,
      headers: { 'content-type': /^application\/linkset\+json/ },
    },
    {
      name: 'ARD manifest is readable cross-origin',
      path: '/.well-known/ard.json',
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
    },
    { name: '_headers is not served', path: '/_headers', status: 404 },
    { name: '_redirects is not served', path: '/_redirects', status: 404 },
    { name: 'missing asset is 404', path: '/assets/nope.js', status: 404 },
    {
      name: 'version.json is never cached',
      path: '/version.json',
      status: 200,
      headers: { 'cache-control': 'no-store' },
      cloudflareOnly: true,
    },
    {
      name: '/en/index.html is canonicalised',
      path: '/en/index.html',
      status: 301,
      location: '/en/',
      cloudflareOnly: true,
    },
  ]
}

function notFoundCases(): ParityCase[] {
  return [
    { name: 'unknown path serves the English 404', path: '/nope-parity', status: 404, bodyIncludes: 'lang="en"' },
    {
      name: 'unknown Catalan path serves the Catalan 404',
      path: '/ca/nope-parity',
      status: 404,
      bodyIncludes: 'lang="ca"',
      cloudflareOnly: true,
    },
  ]
}

/** The expected behaviour of a site. `noindex` is the `NOINDEX` build of a non-production deploy. */
export function buildParityCases({
  target,
  noindex,
  workersDev = false,
}: {
  target: ParityTarget
  noindex: boolean
  workersDev?: boolean
}): ParityCase[] {
  const cases = [
    ...redirectCases(),
    ...slashCases(),
    ...rootCases(),
    ...pageCases(robotsHeader(noindex, workersDev)),
    ...markdownCases(),
    ...fileCases(),
    ...notFoundCases(),
  ]
  return cases.filter((c) => target === 'cloudflare' || !c.cloudflareOnly)
}
