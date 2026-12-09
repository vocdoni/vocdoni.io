import { describe, expect, it } from 'vitest'

import { matchLocale, parseAcceptLanguage, readCookie, resolveRootLocale } from '@/lib/locale-match'

const supported = ['ca', 'de', 'en', 'es', 'pt', 'pt-br']

describe('matchLocale', () => {
  it('falls back to the region code when the base language is not supported', () => {
    expect(matchLocale(['gl-ES', 'es-ES'], supported, 'en')).toBe('es')
  })

  it('prefers the exact region code over the base language', () => {
    expect(matchLocale(['pt-BR'], supported, 'en')).toBe('pt-br')
    expect(matchLocale(['pt-PT'], supported, 'en')).toBe('pt')
  })

  it('returns the fallback when nothing matches', () => {
    expect(matchLocale(['sv', 'nl'], supported, 'en')).toBe('en')
  })
})

describe('parseAcceptLanguage', () => {
  it('orders by quality and keeps header order on ties', () => {
    expect(parseAcceptLanguage('es;q=0.5,ca;q=0.9')).toEqual(['ca', 'es'])
    expect(parseAcceptLanguage('sv,de')).toEqual(['sv', 'de'])
  })

  it('drops wildcards, q=0 and unparsable weights', () => {
    expect(parseAcceptLanguage('*,de;q=0,fr;q=abc,es')).toEqual(['es'])
  })

  it('returns an empty list for a missing header', () => {
    expect(parseAcceptLanguage(null)).toEqual([])
    expect(parseAcceptLanguage('')).toEqual([])
  })
})

describe('readCookie', () => {
  it('finds a cookie among others', () => {
    expect(readCookie('a=1; nf_lang=de; b=2', 'nf_lang')).toBe('de')
  })

  it('returns null when absent', () => {
    expect(readCookie('a=1', 'nf_lang')).toBeNull()
    expect(readCookie(null, 'nf_lang')).toBeNull()
  })
})

describe('resolveRootLocale', () => {
  it('uses the nf_lang cookie over Accept-Language', () => {
    expect(resolveRootLocale('theme=dark; nf_lang=ca', 'de', supported, 'en')).toBe('ca')
  })

  it('ignores an unsupported nf_lang cookie', () => {
    expect(resolveRootLocale('nf_lang=xx', 'de', supported, 'en')).toBe('de')
  })

  it('falls back to English without a cookie or Accept-Language', () => {
    expect(resolveRootLocale(null, null, supported, 'en')).toBe('en')
  })
})
