import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { HeadTags } from '@/lib/seo-head'

type PartialPageContext = {
  locale?: string
  urlLogical?: string
  config?: { title?: string; description?: string; image?: string }
  data?: { post: Record<string, unknown> }
}

const renderHead = (ctx: PartialPageContext) => renderToStaticMarkup(<HeadTags {...(ctx as any)} />)

function jsonLd(html: string): Record<string, unknown>[] {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
  return blocks.flatMap((m) => {
    const parsed = JSON.parse(m[1].replace(/\\u003c/g, '<'))
    return Array.isArray(parsed) ? parsed : [parsed]
  })
}

const node = (html: string, type: string) =>
  jsonLd(html).find((n) => n['@type'] === type) as Record<string, any> | undefined

describe('Article schema: learn guides', () => {
  beforeEach(() => {
    ;(globalThis as any).SITE_URL = 'https://vocdoni.io'
    ;(globalThis as any).PLAUSIBLE_DOMAIN = ''
  })

  it('emits Article JSON-LD with datePublished and dateModified for a learn guide with dates', () => {
    const html = renderHead({
      locale: 'en',
      urlLogical: '/learn/anonymous-voting-explained',
      config: { title: 'Anonymous voting explained | Vocdoni' },
    })

    const article = node(html, 'Article')
    expect(article).toBeDefined()
    expect(article!.datePublished).toBe('2026-06-09T00:00:00.000Z')
    expect(article!.dateModified).toBe('2026-08-26T00:00:00.000Z')
  })

  it('emits og:type=article and article:published_time / article:modified_time for a learn guide', () => {
    const html = renderHead({
      locale: 'en',
      urlLogical: '/learn/anonymous-voting-explained',
      config: { title: 'Anonymous voting explained | Vocdoni' },
    })

    expect(html).toContain('property="og:type" content="article"')
    expect(html).toContain('property="article:published_time" content="2026-06-09T00:00:00.000Z"')
    expect(html).toContain('property="article:modified_time" content="2026-08-26T00:00:00.000Z"')
  })

  it('emits no dates in Article JSON-LD for a learn page missing from the map', () => {
    const html = renderHead({
      locale: 'en',
      urlLogical: '/learn/not-in-map',
      config: { title: 'Unknown guide | Vocdoni' },
    })

    const article = node(html, 'Article')
    expect(article).toBeDefined()
    expect(article!.datePublished).toBeUndefined()
    expect(article!.dateModified).toBeUndefined()
  })

  it('emits no article:published_time for a learn page missing from the map', () => {
    const html = renderHead({ locale: 'en', urlLogical: '/learn/not-in-map', config: { title: 'Unknown | Vocdoni' } })
    expect(html).not.toContain('property="article:published_time"')
    expect(html).not.toContain('property="article:modified_time"')
  })
})

describe('Article schema: case studies', () => {
  beforeEach(() => {
    ;(globalThis as any).SITE_URL = 'https://vocdoni.io'
    ;(globalThis as any).PLAUSIBLE_DOMAIN = ''
  })

  it('emits Article JSON-LD with dates for a case study page', () => {
    const html = renderHead({
      locale: 'en',
      urlLogical: '/case-studies/coib',
      config: { title: 'COIB case study | Vocdoni' },
    })

    const article = node(html, 'Article')
    expect(article).toBeDefined()
    expect(article!.datePublished).toBe('2026-06-09T00:00:00.000Z')
    expect(article!.dateModified).toBe('2026-09-10T00:00:00.000Z')
  })

  it('emits og:type=article and article time meta for a case study', () => {
    const html = renderHead({
      locale: 'en',
      urlLogical: '/case-studies/coib',
      config: { title: 'COIB case study | Vocdoni' },
    })

    expect(html).toContain('property="og:type" content="article"')
    expect(html).toContain('property="article:published_time" content="2026-06-09T00:00:00.000Z"')
    expect(html).toContain('property="article:modified_time" content="2026-09-10T00:00:00.000Z"')
  })

  it('does not emit Article JSON-LD for the case-studies hub', () => {
    const html = renderHead({ locale: 'en', urlLogical: '/case-studies', config: { title: 'Case studies | Vocdoni' } })
    expect(node(html, 'Article')).toBeUndefined()
    expect(html).toContain('property="og:type" content="website"')
  })
})

describe('Blog post schema is unchanged by this feature', () => {
  beforeEach(() => {
    ;(globalThis as any).SITE_URL = 'https://vocdoni.io'
    ;(globalThis as any).PLAUSIBLE_DOMAIN = ''
  })

  it('still emits BlogPosting (not Article) for a blog post', () => {
    const html = renderHead({
      locale: 'en',
      urlLogical: '/blog/some-post',
      data: {
        post: {
          frontmatter: { title: 'Some post', publishedDate: '2026-01-15', updatedDate: '2026-02-01' },
          authors: [{ name: 'Alice' }],
          usedLocale: 'en',
          availableLocales: ['en'],
        },
      },
    })

    expect(node(html, 'BlogPosting')).toBeDefined()
    expect(node(html, 'Article')).toBeUndefined()
    expect(html).toContain('property="article:published_time"')
    expect(html).not.toContain('property="article:modified_time" content="2026-08-26')
  })
})

describe('Organization schema', () => {
  beforeEach(() => {
    ;(globalThis as any).SITE_URL = 'https://vocdoni.io'
    ;(globalThis as any).PLAUSIBLE_DOMAIN = ''
  })

  it('includes address (PostalAddress) and contactPoint', () => {
    const html = renderHead({ locale: 'en', urlLogical: '/', config: { title: 'Vocdoni' } })
    const org = node(html, 'Organization')!

    expect(org.address).toMatchObject({
      '@type': 'PostalAddress',
      streetAddress: 'Jaume I, 65 (Local Esquerra)',
      postalCode: '08470',
      addressLocality: 'Sant Celoni',
      addressRegion: 'Barcelona',
      addressCountry: 'ES',
    })

    expect(Array.isArray(org.contactPoint)).toBe(true)
    const cp = (org.contactPoint as any[])[0]
    expect(cp['@type']).toBe('ContactPoint')
    expect(cp.contactType).toBe('customer support')
    expect(cp.email).toBe('contact@vocdoni.org')
    expect(Array.isArray(cp.availableLanguage)).toBe(true)
    expect(cp.availableLanguage).toContain('en')
    expect(cp.availableLanguage).toContain('es')
    expect(cp.availableLanguage).toContain('ca')
  })
})
