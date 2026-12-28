/**
 * Shared URL-form utilities.
 *
 * No `@` alias imports: this module is also loaded by vite.config.ts-time plugin
 * code where esbuild does not resolve tsconfig path aliases (same constraint as
 * `lib/legacyRedirects.ts` and `lib/llms/routes.ts`).
 */

/** Static file extensions the site serves. Any other dotted last segment is a slug. */
const FILE_EXTENSIONS = new Set(
  'css gif html ico jpeg jpg js json md pdf png svg txt webmanifest webp woff woff2 xml yaml yml'.split(' ')
)

/**
 * Appends a trailing slash, the form the Worker serves with 200 (`en/pricing/index.html`);
 * the slashless form is a 301 to it. Only a `FILE_EXTENSIONS` suffix on the last segment
 * counts as a file. Query and hash stay after the slash.
 */
export function withTrailingSlash(path: string): string {
  if (!path) return path
  // External URLs: leave unchanged.
  if (path.startsWith('http://') || path.startsWith('https://')) return path

  // Find where the path ends (before ? or #).
  const sepIdx = path.search(/[?#]/)
  const base = sepIdx === -1 ? path : path.slice(0, sepIdx)
  const rest = sepIdx === -1 ? '' : path.slice(sepIdx)

  // Root stays as-is.
  if (base === '/') return path

  // Already has trailing slash.
  if (base.endsWith('/')) return path

  // Don't add a slash when the last segment is a static file (.md, .xml, .webp, ...).
  const lastSegment = base.split('/').filter(Boolean).pop() ?? ''
  const extension = /\.([a-z0-9]+)$/i.exec(lastSegment)?.[1].toLowerCase()
  if (extension && FILE_EXTENSIONS.has(extension)) return path

  return base + '/' + rest
}
