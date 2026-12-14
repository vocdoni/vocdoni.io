import { majorityExampleFigures } from '@/lib/majority'
import { quorumExampleFigures } from '@/lib/quorum'

/** Publication and last substantive update of a learn guide, as `YYYY-MM-DD`. */
export interface LearnGuideDates {
  published: string
  modified: string
}

/**
 * Per-guide dates, keyed by the route slug under `/learn/`. They feed the Article JSON-LD and the visible
 * "Updated" line; `published` is the date of the guide's first commit. A guide without an entry shows neither.
 */
const LEARN_GUIDE_DATES: Record<string, LearnGuideDates> = {
  'quorum-meaning-for-online-voting': { published: '2026-08-26', modified: '2026-12-14' },
  'simple-absolute-and-qualified-majority': { published: '2026-12-14', modified: '2026-12-14' },
}

export function getLearnGuideDates(slug: string | undefined): LearnGuideDates | undefined {
  return slug ? LEARN_GUIDE_DATES[slug] : undefined
}

/** The route slug of a `/learn/<slug>` path, or undefined for anything else. */
export function getLearnGuideSlug(urlLogical: string): string | undefined {
  if (!urlLogical.startsWith('/learn/')) return undefined
  return urlLogical.split('/')[2] || undefined
}

/**
 * Interpolation values a guide's copy uses (`{{majority}}` and the like), computed and formatted for the locale.
 * The page passes them to `t()` and the FAQ JSON-LD applies them to the raw locale strings, so both agree.
 */
const LEARN_GUIDE_FIGURES: Record<string, (locale: string) => Record<string, number>> = {
  'quorum-meaning-for-online-voting': () => quorumExampleFigures(),
  'simple-absolute-and-qualified-majority': majorityExampleFigures,
}

export function getLearnGuideValues(slug: string | undefined, locale: string): Record<string, string> {
  const figures = slug ? LEARN_GUIDE_FIGURES[slug] : undefined
  if (!figures) return {}
  const format = new Intl.NumberFormat(locale)
  return Object.fromEntries(Object.entries(figures(locale)).map(([key, value]) => [key, format.format(value)]))
}

/** Replaces `{{name}}` placeholders the way i18next does; unknown names are left as they are. */
export function interpolate(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([\w]+)\s*\}\}/g, (match, name: string) => values[name] ?? match)
}
