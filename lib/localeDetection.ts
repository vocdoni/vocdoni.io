import { Locale, locales } from '@/locales'
import { matchLocale } from './locale-match'

const LOCALE_PREFERENCE_KEY = 'vocdoni-locale-preference'

/**
 * Detects the browser's preferred locale from navigator.languages.
 * Uses a multi-level fallback:
 * 1. Try the exact region-specific code (e.g., 'pt-br' from 'pt-BR')
 * 2. Try matching first part of locale code (e.g., 'ca' from 'ca-ES')
 * 3. If no match, try second part (e.g., 'es' from 'ca-ES')
 * 4. Continue through all browser languages
 * 5. Fallback to 'en' if no matches found
 */
export function detectBrowserLocale(): Locale {
  if (typeof window === 'undefined' || !window.navigator) {
    return 'en'
  }

  const browserLanguages = window.navigator.languages || [window.navigator.language].filter(Boolean)

  return matchLocale(browserLanguages, locales, 'en') as Locale
}

/**
 * Gets the saved locale preference from localStorage.
 * Returns null if no preference is saved.
 */
export function getLocalePreference(): Locale | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    const saved = window.localStorage.getItem(LOCALE_PREFERENCE_KEY)
    if (saved && locales.includes(saved as Locale)) {
      return saved as Locale
    }
  } catch (error) {
    // localStorage might not be available (private browsing, etc.)
    console.warn('Failed to read locale preference from localStorage:', error)
  }

  return null
}

/**
 * Saves the locale preference to localStorage and to the `nf_lang` cookie, which
 * `cloudflare/worker.ts` reads to pick the locale for `/`. The name stays as it is:
 * visitors hold the cookie for a year.
 */
export function setLocalePreference(locale: Locale): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.localStorage.setItem(LOCALE_PREFERENCE_KEY, locale)
  } catch (error) {
    // localStorage might not be available (private browsing, etc.)
    console.warn('Failed to save locale preference to localStorage:', error)
  }

  try {
    // max-age=31536000 = 1 year. SameSite=Lax is the safe default for a first-party
    // preference cookie; Secure ensures it is only sent over HTTPS on production.
    document.cookie = `nf_lang=${locale}; path=/; max-age=31536000; SameSite=Lax; Secure`
  } catch {
    // Should not throw in normal use, but guard anyway.
  }
}
