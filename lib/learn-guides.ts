import { learnDates, type ContentDates } from '@/lib/content-dates'
import { quorumExampleFigures } from '@/lib/quorum'

/** Dates of a learn guide, from the map the Article JSON-LD and the sitemap use. They feed the visible "Updated" line. */
export function getLearnGuideDates(slug: string | undefined): ContentDates | undefined {
  return slug ? learnDates[slug] : undefined
}

/** The route slug of a `/learn/<slug>` path, or undefined for anything else. */
export function getLearnGuideSlug(urlLogical: string): string | undefined {
  if (!urlLogical.startsWith('/learn/')) return undefined
  return urlLogical.split('/')[2] || undefined
}

/**
 * Interpolation values a guide's copy uses (`{{majority}}` and the like), formatted for the locale.
 * The page passes them to `t()` and the FAQ JSON-LD applies them to the raw locale strings, so both agree.
 */
export function getLearnGuideValues(slug: string | undefined, locale: string): Record<string, string> {
  if (slug !== 'quorum-meaning-for-online-voting') return {}
  const format = new Intl.NumberFormat(locale)
  return Object.fromEntries(Object.entries(quorumExampleFigures()).map(([key, value]) => [key, format.format(value)]))
}

/** Replaces `{{name}}` placeholders the way i18next does; unknown names are left as they are. */
export function interpolate(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([\w]+)\s*\}\}/g, (match, name: string) => values[name] ?? match)
}
