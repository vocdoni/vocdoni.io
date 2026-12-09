import { matchLocale } from './locale-match'
import { withTrailingSlash } from './url-form'
import { localeDefault, locales, type Locale } from '@/locales'

export const LOCALE_PREFERENCE_KEY = 'vocdoni-locale-preference'

export function normalizeLogicalPath(value: string) {
  if (!value || value === '/' || value === '/#' || value === '/?') return '/'
  const withSlash = value.startsWith('/') ? value : `/${value}`
  const withoutTrailing = withSlash.endsWith('/') ? withSlash.slice(0, -1) : withSlash
  return withoutTrailing || '/'
}

export function resolvePreferredLocale(
  savedLocale: string | null | undefined,
  browserLanguages: readonly string[],
  supportedLocales: readonly string[] = locales,
  defaultLocaleValue: string = localeDefault
) {
  if (savedLocale && supportedLocales.includes(savedLocale)) {
    return savedLocale
  }

  return matchLocale(browserLanguages, supportedLocales, defaultLocaleValue)
}

export function buildLocaleRedirectTarget(logicalPath: string, locale: string, search = '', hash = '') {
  const normalizedPath = normalizeLogicalPath(logicalPath)
  const bare = normalizedPath === '/' ? `/${locale}` : `/${locale}${normalizedPath}`
  return `${withTrailingSlash(bare)}${search}${hash}`
}

export function getCompatibilityRedirectTarget(logicalPath: string, locale: Locale = localeDefault) {
  return buildLocaleRedirectTarget(logicalPath, locale)
}
