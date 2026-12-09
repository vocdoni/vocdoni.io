import { Locale, localeDefault, locales } from '@/locales'
import type { PageContext } from 'vike/types'

const extractLocale = (urlPathname: string) => {
  const path = urlPathname.split('/')

  let locale: string
  let urlPathnameWithoutLocale: string
  let hasLocalePrefix = false

  const first = path[1] || ''
  if (locales.includes(first as Locale)) {
    hasLocalePrefix = true
    locale = first
    urlPathnameWithoutLocale = '/' + (path.slice(2).join('/') || '')
  } else {
    locale = localeDefault
    urlPathnameWithoutLocale = urlPathname || '/'
  }

  return { locale, urlPathnameWithoutLocale, hasLocalePrefix }
}

const onBeforeRoute = (pageContext: PageContext) => {
  const { urlOriginal } = pageContext

  // The Keystatic admin (/keystatic) lives outside the localized site: no locale
  // prefix, no compatibility redirect. Route it verbatim.
  const pathname = urlOriginal.split('?')[0]
  if (pathname === '/keystatic' || pathname.startsWith('/keystatic/')) {
    return {
      pageContext: {
        isCompatibilityRedirect: false,
        locale: localeDefault,
        urlLogical: pathname,
      },
    }
  }

  // Split off the query and hash so the trailing slash is stripped from the path only.
  const suffixIdx = urlOriginal.search(/[?#]/)
  const pathOnly = suffixIdx === -1 ? urlOriginal : urlOriginal.slice(0, suffixIdx)
  const suffix = suffixIdx === -1 ? '' : urlOriginal.slice(suffixIdx)

  const { urlPathnameWithoutLocale, locale, hasLocalePrefix } = extractLocale(pathOnly)

  // Strip one trailing slash so a client-side navigation to /en/pricing/ gives
  // urlLogical = '/pricing' exactly as /en/pricing does. The root '/' is left unchanged.
  const rawLogical = urlPathnameWithoutLocale
  const logicalPath = rawLogical !== '/' && rawLogical.endsWith('/') ? rawLogical.slice(0, -1) : rawLogical
  const urlLogical = logicalPath + suffix

  return {
    pageContext: {
      isCompatibilityRedirect: !hasLocalePrefix,
      locale,
      urlLogical,
    },
  }
}

export default onBeforeRoute
