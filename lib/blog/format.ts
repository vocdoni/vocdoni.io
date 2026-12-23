// Client-safe blog helpers (no content glob), usable from components.

const BASQUE_MONTHS = [
  'urtarrila',
  'otsaila',
  'martxoa',
  'apirila',
  'maiatza',
  'ekaina',
  'uztaila',
  'abuztua',
  'iraila',
  'urria',
  'azaroa',
  'abendua',
]

export const formatDate = (date: string, locale: string): string => {
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return date
  // Blog dates are date-only (YYYY-MM-DD = UTC midnight); pin to UTC so the day
  // never shifts in negative-offset timezones.
  // Chrome ships no Basque date data and falls back to the browser's language, which breaks hydration. Same text as Node.
  if (locale === 'eu') {
    return `${d.getUTCFullYear()}(e)ko ${BASQUE_MONTHS[d.getUTCMonth()]}ren ${d.getUTCDate()}(a)`
  }
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d)
}

export const authorInitials = (name: string): string =>
  name
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
