// Relative imports only: this module is loaded by `vite.config.ts` at config-load time
// through the plugin import graph, where the `@` alias is unavailable.
// Same constraint as lib/legacyRedirects.ts.

/**
 * Locale-aware redirect rules for the Netlify `_redirects` file (AC2).
 *
 * Every unprefixed logical path gets:
 *   1. A `Language=<L>  302` rule per served non-default locale that this path exists in.
 *      More specific variants (e.g. pt-br) precede their base locale (pt) so Netlify
 *      matches the right variant when the visitor's first Accept-Language is pt-BR.
 *   2. An unconditional 301 to /en/<path>/ as the catch-all for crawlers and browsers
 *      whose first Accept-Language is English or unknown.
 *
 * Rules must appear in `_redirects` AFTER all legacy redirect rules (legacy rules win).
 * The paths `/` and `/keystatic*` must be excluded: the edge function and admin handle them.
 *
 * Netlify behaviour: a rule is not applied when a static file already exists at the path.
 * Removing the compat-redirect HTML stubs from prerendering (pages/+onPrerenderStart.ts)
 * is therefore a prerequisite for these rules to take effect in production.
 */

/** A logical path and the locales it was authored in. null = every served locale. */
export interface LocaleRoute {
  path: string
  /** Locales this path exists in, or null for "all served locales". */
  locales: string[] | null
}

/**
 * Sort non-default locales so more specific variants (e.g. pt-br) precede their base
 * (e.g. pt). The Netlify `Language=` rule matches the visitor's FIRST Accept-Language
 * entry, so pt-br must come before pt or a pt-BR visitor would hit the pt rule first.
 * Alphabetical otherwise (preserves deterministic output).
 */
export function sortLocalesSpecificFirst(locales: string[]): string[] {
  return [...locales].sort((a, b) => {
    // b is a region-specific variant of a (e.g. a=pt, b=pt-br): b goes before a.
    if (b.startsWith(a + '-')) return 1
    // a is a region-specific variant of b (e.g. a=pt-br, b=pt): a goes before b.
    if (a.startsWith(b + '-')) return -1
    return a.localeCompare(b)
  })
}

/**
 * Build the locale redirect section of the Netlify `_redirects` file.
 *
 * @param routes - Logical paths and their locale availability (output of route discovery).
 *   For blog posts not authored in a given locale, the Language= rule is omitted so the
 *   visitor falls through to the unconditional /en/ 301. This avoids cross-locale
 *   redirects and keeps every URL in a single hop.
 * @param allLocales - All served locales, including the default.
 * @param defaultLocale - The default locale (e.g. 'en'); the unconditional 301 targets this.
 * @returns The locale redirect section as a string ready to append after the legacy section.
 */
export function buildLocaleRedirectLines(
  routes: LocaleRoute[],
  allLocales: readonly string[],
  defaultLocale: string
): string {
  const nonDefaultLocales = sortLocalesSpecificFirst((allLocales as string[]).filter((l) => l !== defaultLocale))

  const lines: string[] = [
    '# Locale redirects - generated from lib/localeRedirects.ts. Do not edit by hand.',
    '# Language= rules (302) route visitors whose first Accept-Language matches a served locale.',
    '# The unconditional 301 at the end of each block consolidates crawlers and /en/ browsers.',
    '',
    '# blog.vocdoni.io used to Cloudflare-redirect here; serve a real 301 to avoid a 404.',
    '/blog/robots.txt  /robots.txt  301',
    '',
  ]

  for (const { path: rawPath, locales: pathLocales } of routes) {
    const p = rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath

    for (const locale of nonDefaultLocales) {
      // Omit the Language= rule for locales that do not have this path (e.g. blog posts
      // not translated into locale L). The unconditional 301 below catches those visitors.
      if (pathLocales !== null && !pathLocales.includes(locale)) continue
      lines.push(`${p}  /${locale}${p}/  302  Language=${locale}`)
    }
    // Unconditional 301 consolidates link equity to the English canonical.
    lines.push(`${p}  /${defaultLocale}${p}/  301`)
    lines.push('')
  }

  return lines.join('\n')
}
