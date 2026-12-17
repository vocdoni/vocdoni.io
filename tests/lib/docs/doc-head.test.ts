import { describe, expect, it } from 'vitest'

import { docDescription, docTitle } from '@/lib/docs/doc-head'

const ctx = (slug: string, common: Record<string, unknown> = {}, frontmatter = {}) =>
  ({
    routeParams: { slug },
    locale: 'en',
    initialLocale: 'en',
    initialI18nStore: { en: { common } },
    data: { doc: { frontmatter }, nav: {} },
  }) as unknown as Vike.PageContextServer

describe('docs head', () => {
  it('uses the frontmatter title and lead when there is no curated meta key', () => {
    const pageContext = ctx('voting-types', {}, { title: 'Voting types', lead: 'Pick a voting type.' })
    expect(docTitle(pageContext)).toBe('Voting types | Vocdoni')
    expect(docDescription(pageContext)).toBe('Pick a voting type.')
  })

  it('prefers an explicit frontmatter description over the lead', () => {
    const pageContext = ctx('x', {}, { title: 'X', lead: 'Lead', description: 'Description' })
    expect(docDescription(pageContext)).toBe('Description')
  })

  it('keeps the curated meta copy when it exists', () => {
    const common = {
      meta: { developers: { quickstart: { title: 'Curated title', description: 'Curated description' } } },
    }
    const pageContext = ctx('quickstart', common, { title: 'Quickstart', lead: 'Lead' })
    expect(docTitle(pageContext)).toBe('Curated title')
    expect(docDescription(pageContext)).toBe('Curated description')
  })
})
