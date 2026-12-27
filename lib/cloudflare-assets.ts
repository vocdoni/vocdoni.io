// Pure transforms of Netlify `_headers` and `_redirects` into the Cloudflare Workers Static Assets form.
// No imports, so the tsx script can load it as-is. Only a narrow grammar is accepted, and the rest throws with
// the line quoted: Cloudflare silently drops or misreads what it cannot parse.

export const HSTS_VALUE = 'max-age=31536000'

export const CLOUDFLARE_LIMITS = {
  headerRules: 100,
  headerLine: 2000,
  staticRedirects: 2000,
  dynamicRedirects: 100,
  redirectLine: 1000,
  files: 20000,
  fileBytes: 25 * 1024 * 1024,
}

const WORKERS_DEV_PATH = 'https://:worker.:subdomain.workers.dev/*'
const WORKERS_DEV_HEADERS = ['  X-Robots-Tag: noindex']
// The Worker answers 307 for slash canonicalisation, so a 307 from `_redirects` would be rewritten.
const REDIRECT_STATUSES = ['301', '302', '303', '308']
// Cloudflare drops a rule to an index page as a loop.
const INDEX_TARGET = /\/index(\.html)?$/

// Dot and empty segments are excluded because Cloudflare normalises the path through `new URL`.
const SEGMENT = String.raw`(?!\.\.?(?:/|$))[A-Za-z0-9._~-]+`
const STATIC_SOURCE = new RegExp(`^/(?:${SEGMENT}/)*(?:${SEGMENT})?$`)
const SPLAT_SOURCE = new RegExp(String.raw`^/(?:${SEGMENT}/)*\*$`)
const TARGET_SEGMENT = `(?:${SEGMENT}|:splat)`
const TARGET = new RegExp(`^(?:https://[A-Za-z0-9.-]+)?/(?:${TARGET_SEGMENT}/)*${TARGET_SEGMENT}?$`)
// `:seg1` to `:seg9` only: Cloudflare would replace `:seg1` inside `:seg10`.
const HEADER_SEGMENT = String.raw`(?:(?!\.\.?(?:/|$))[A-Za-z0-9._~*-]+|:seg[1-9])`
const HEADER_PATH = new RegExp(`^/(?:${HEADER_SEGMENT}/)*(?:${HEADER_SEGMENT})?$`)
// The space after the colon keeps Cloudflare from reading `Name://...` as a path.
const HEADER_LINE = /^\s+[A-Za-z][A-Za-z0-9-]*: +\S/

interface HeaderBlock {
  path: string
  lines: string[]
}
// Blank and comment lines are kept verbatim between the blocks.
type HeaderItem = string | HeaderBlock

// A declaration, not an arrow const: only a declared `never` function narrows the caller's types.
function fail(where: string, reason: string, line: string): never {
  throw new Error(`${where}: ${reason}: "${line}"`)
}

// Cloudflare matches one splat per path, so every star but the last becomes a placeholder.
function toHeaderPath(where: string, path: string, line: string): string {
  if (path === WORKERS_DEV_PATH) return path
  const invalid = () =>
    fail(where, 'path must be relative, of plain characters, "*" and at most nine ":segN" placeholders', line)
  if (!HEADER_PATH.test(path)) invalid()

  const stars = path.split('*').length - 1
  let seen = 0
  const rewritten = path.replace(/\*/g, (star, at: number) => {
    if (++seen === stars) return star
    if (path[at - 1] !== '/' || (path[at + 1] ?? '/') !== '/') {
      fail(where, 'only a "*" that is a whole segment can become a placeholder', line)
    }
    return `:seg${seen}`
  })
  if (!HEADER_PATH.test(rewritten)) invalid()
  const names = rewritten.match(/:seg\d/g) ?? []
  // A repeated placeholder parses but never matches.
  if (new Set(names).size !== names.length) fail(where, 'the same placeholder would appear twice', line)
  return rewritten
}

function parseHeaders(text: string): HeaderItem[] {
  const items: HeaderItem[] = []
  let current: HeaderBlock | undefined
  text
    .replace(/\n$/, '')
    .split('\n')
    .forEach((line, index) => {
      const where = `_headers line ${index + 1}`
      if (line.length > CLOUDFLARE_LIMITS.headerLine) fail(where, 'line over 2,000 characters', line)
      if (line.trim() === '' || line.startsWith('#')) {
        items.push(line)
        current = undefined
      } else if (/^\s/.test(line)) {
        if (!current) fail(where, 'header line outside a path', line)
        if (!HEADER_LINE.test(line)) fail(where, 'header line must read "Name: value"', line)
        current.lines.push(line)
      } else {
        current = { path: toHeaderPath(where, line.trimEnd(), line), lines: [] }
        items.push(current)
      }
    })
  return items
}

/**
 * Rewrites a Netlify `_headers` file for Cloudflare. Adds HSTS to the `/*` block, which Netlify
 * sends by default and Cloudflare does not, and a noindex block for workers.dev hosts.
 */
export function toCloudflareHeaders(text: string): string {
  const items = parseHeaders(text)
  const blocks = items.filter((item): item is HeaderBlock => typeof item !== 'string')

  const root = blocks.find((block) => block.path === '/*')
  if (!root) throw new Error('_headers: no "/*" block to carry Strict-Transport-Security')
  const hsts = `Strict-Transport-Security: ${HSTS_VALUE}`
  const existingHsts = root.lines.find((line) => /^\s+Strict-Transport-Security:/i.test(line))
  if (!existingHsts) root.lines.push(`  ${hsts}`)
  else if (existingHsts.trim() !== hsts)
    fail('_headers', 'a different Strict-Transport-Security is already set', existingHsts)

  const empty = blocks.find((block) => block.lines.length === 0)
  if (empty) fail('_headers', 'a path with no header lines is dropped by Cloudflare', empty.path)

  if (!blocks.some((block) => block.path === WORKERS_DEV_PATH)) {
    if (items.length && items[items.length - 1] !== '') items.push('')
    items.push({ path: WORKERS_DEV_PATH, lines: [...WORKERS_DEV_HEADERS] })
  }

  const ruleCount = items.filter((item) => typeof item !== 'string').length
  if (ruleCount > CLOUDFLARE_LIMITS.headerRules) {
    throw new Error(`_headers: ${ruleCount} rules, Cloudflare allows ${CLOUDFLARE_LIMITS.headerRules}`)
  }

  const lines = items.flatMap((item) => (typeof item === 'string' ? [item] : [item.path, ...item.lines]))
  return lines.join('\n') + '\n'
}

/**
 * Rewrites a Netlify `_redirects` file for Cloudflare. A static source is emitted with and without
 * its trailing slash, because Netlify redirects both forms and Cloudflare matches exactly.
 */
export function toCloudflareRedirects(text: string): string {
  const out: string[] = []
  const seen = new Map<string, string>()
  let statics = 0
  let dynamics = 0
  let sawDynamic = false

  const push = (line: string) => {
    if (line.length > CLOUDFLARE_LIMITS.redirectLine) fail('_redirects', 'line over 1,000 characters', line)
    out.push(line)
  }

  text
    .replace(/\n$/, '')
    .split('\n')
    .forEach((line, index) => {
      const where = `_redirects line ${index + 1}`
      const trimmed = line.trim()
      if (trimmed === '' || trimmed.startsWith('#')) return push(line)

      const fields = trimmed.split(/\s+/)
      if (fields.length < 2 || fields.length > 3) {
        fail(where, 'expected "from to [status]" (conditions such as Language= are not supported)', line)
      }
      const [from, to, status = '301'] = fields
      const dynamic = SPLAT_SOURCE.test(from)
      if (!dynamic && !STATIC_SOURCE.test(from)) {
        fail(where, 'source must be a plain path, optionally ending in "/*" (no ":", "?" or "#")', line)
      }
      if (!TARGET.test(to)) fail(where, 'target must be a plain relative path or https URL', line)
      if (!dynamic && to.includes(':splat')) fail(where, '":splat" needs a source ending in "/*"', line)
      if (INDEX_TARGET.test(to)) fail(where, 'Cloudflare drops a rule to an index page as a loop', line)
      if (!REDIRECT_STATUSES.includes(status)) {
        const reason =
          status === '307'
            ? '307 is reserved for the Worker slash canonicalisation'
            : `status must be one of ${REDIRECT_STATUSES.join(', ')}`
        fail(where, reason, line)
      }
      // Cloudflare counts every rule after the first dynamic one against the dynamic limit.
      if (!dynamic && sawDynamic) fail(where, 'static rules must come before dynamic ones', line)
      sawDynamic ||= dynamic
      // Cloudflare's `/old/*` does not match `/old`. Statics come first, so `seen` already holds them.
      const bare = from.slice(0, -2)
      if (dynamic && bare && !seen.has(bare)) {
        fail(where, `"${from}" does not match "${bare}", add a static rule for "${bare}" before it`, line)
      }

      // `/` and a splat source have no trailing-slash twin.
      const base = from.length > 1 ? from.replace(/\/$/, '') : from
      const variants = dynamic || base === '/' ? [base] : [base, `${base}/`]
      for (const variant of variants) {
        const rule = `${to}  ${status}`
        const existing = seen.get(variant)
        // Identical rules repeat on a second run, which is what keeps this idempotent.
        if (existing === rule) continue
        // Cloudflare keeps only the first rule for a source.
        if (existing !== undefined) fail(where, `conflicts with an earlier rule for ${variant}`, line)
        seen.set(variant, rule)
        if (dynamic) dynamics++
        else statics++
        push(`${variant}  ${rule}`)
      }
    })

  if (statics > CLOUDFLARE_LIMITS.staticRedirects) {
    throw new Error(`_redirects: ${statics} static redirects, Cloudflare allows ${CLOUDFLARE_LIMITS.staticRedirects}`)
  }
  if (dynamics > CLOUDFLARE_LIMITS.dynamicRedirects) {
    throw new Error(
      `_redirects: ${dynamics} dynamic redirects, Cloudflare allows ${CLOUDFLARE_LIMITS.dynamicRedirects}`
    )
  }
  return out.join('\n') + '\n'
}

/**
 * Throws when a redirect source is also a file of the build: Netlify serves the file, since no rule is
 * forced, but Cloudflare runs `_redirects` before the asset lookup and would hide it.
 * `files` are relative to the asset directory, with "/" separators.
 */
export function checkRedirectsShadowNoFile(redirects: string, files: string[]): void {
  const existing = new Set(files)
  for (const line of redirects.split('\n')) {
    const from = line.trim().split(/\s+/)[0]
    if (!from.startsWith('/')) continue
    let file: string | undefined
    if (from.endsWith('/*')) {
      const prefix = from.slice(1, -1)
      file = files.find((name) => name.startsWith(prefix))
    } else {
      // The forms Cloudflare's `auto-trailing-slash` serves a path from, with and without the slash.
      const base = from.slice(1).replace(/\/$/, '')
      const candidates = base ? [base, `${base}.html`, `${base}/index.html`] : ['index.html']
      file = candidates.find((name) => existing.has(name))
    }
    if (file !== undefined) fail('_redirects', `source would hide the file "${file}"`, line)
  }
}
