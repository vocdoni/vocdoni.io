import { describe, expect, it } from 'vitest'

import { locales } from '@/locales'
import { onPrerenderStart } from '@/pages/+onPrerenderStart'

describe('onPrerenderStart', () => {
  it('emits only locale-prefixed pages (no unprefixed compat stubs)', async () => {
    const result = await onPrerenderStart({
      pageContexts: [{ urlOriginal: '/contact' }],
    } as any)

    const pageContexts = result.prerenderContext.pageContexts

    // No unprefixed compat redirect page should be emitted.
    expect(pageContexts.some((item: { urlOriginal: string }) => item.urlOriginal === '/contact')).toBe(false)

    // One locale-prefixed page per locale.
    expect(pageContexts).toHaveLength(locales.length)
    locales.forEach((locale) => {
      const pageContext = pageContexts.find(
        (item: { urlOriginal: string }) => item.urlOriginal === `/${locale}/contact`
      )
      expect(pageContext).toBeDefined()
      expect(pageContext?.isCompatibilityRedirect).toBe(false)
      expect(pageContext?.locale).toBe(locale)
    })
  })

  it('emits locale roots without extra segments for the home page', async () => {
    const result = await onPrerenderStart({
      pageContexts: [{ urlOriginal: '/' }],
    } as any)

    const pageContexts = result.prerenderContext.pageContexts

    // No unprefixed root should be emitted.
    expect(pageContexts.some((item: { urlOriginal: string }) => item.urlOriginal === '/')).toBe(false)

    expect(pageContexts).toHaveLength(locales.length)
    locales.forEach((locale) => {
      const pageContext = pageContexts.find((item: { urlOriginal: string }) => item.urlOriginal === `/${locale}`)
      expect(pageContext).toBeDefined()
      expect(pageContext?.locale).toBe(locale)
    })
  })

  it('still emits a single unprefixed shell for keystatic', async () => {
    const result = await onPrerenderStart({
      pageContexts: [{ urlOriginal: '/keystatic' }],
    } as any)

    const pageContexts = result.prerenderContext.pageContexts
    expect(pageContexts).toHaveLength(1)
    expect(pageContexts[0].urlOriginal).toBe('/keystatic')
    expect(pageContexts[0].isCompatibilityRedirect).toBe(false)
  })
})
