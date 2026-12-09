/**
 * Locale matching for the bare-root redirect. Dependency free, so the Deno edge function
 * (`netlify/edge-functions/root-locale.ts`) and Vitest can both import it.
 */

/**
 * First language that matches a supported locale: the exact region code (`pt-br`), then the base
 * language (`gl-es` -> `gl`, then the region `es`), in the order given.
 */
export function matchLocale(languages: readonly string[], supported: readonly string[], fallback: string): string {
  for (const language of languages) {
    if (!language) continue
    const parts = language.split(/[-_]/).map((part) => part.toLowerCase())
    const full = parts.join('-')
    if (supported.includes(full)) return full
    if (supported.includes(parts[0])) return parts[0]
    if (parts[1] && supported.includes(parts[1])) return parts[1]
  }
  return fallback
}

/**
 * Language tags of an `Accept-Language` header, best first. A missing `q` means 1; `*`, `q=0` and
 * unparsable weights are dropped. Ties keep header order.
 */
export function parseAcceptLanguage(header: string | null): string[] {
  if (!header) return []
  const entries: { language: string; quality: number }[] = []
  for (const part of header.split(',')) {
    const [rawLanguage, ...params] = part.split(';')
    const language = rawLanguage.trim()
    if (!language || language === '*') continue
    let quality = 1
    for (const param of params) {
      const [key, value] = param.split('=')
      if (key.trim().toLowerCase() === 'q' && value !== undefined) quality = Number(value)
    }
    if (quality > 0) entries.push({ language, quality })
  }
  return entries.sort((a, b) => b.quality - a.quality).map((entry) => entry.language)
}

/** Value of a cookie from a `Cookie` header, or null when absent. */
export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const cookie = part.trim()
    if (cookie.startsWith(`${name}=`)) return cookie.slice(name.length + 1)
  }
  return null
}

/**
 * Locale for the bare `/`: the `nf_lang` cookie when it names a supported locale, otherwise the
 * `Accept-Language` list.
 */
export function resolveRootLocale(
  cookieHeader: string | null,
  acceptLanguage: string | null,
  supported: readonly string[],
  fallback: string
): string {
  const saved = readCookie(cookieHeader, 'nf_lang')
  if (saved && supported.includes(saved)) return saved
  return matchLocale(parseAcceptLanguage(acceptLanguage), supported, fallback)
}
