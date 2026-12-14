import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { ArticlePage, type ArticleContent } from '@/components/learn/ArticlePage'
import { LearnHub } from '@/components/learn/LearnHub'
import { majorityExampleFigures } from '@/lib/majority'
import { quorumExampleFigures } from '@/lib/quorum'
import caCommon from '@/locales/ca/common.json'
import deCommon from '@/locales/de/common.json'
import elCommon from '@/locales/el/common.json'
import enCommon from '@/locales/en/common.json'
import esCommon from '@/locales/es/common.json'
import euCommon from '@/locales/eu/common.json'
import frCommon from '@/locales/fr/common.json'
import hiCommon from '@/locales/hi/common.json'
import itCommon from '@/locales/it/common.json'
import ptBrCommon from '@/locales/pt-br/common.json'
import ptCommon from '@/locales/pt/common.json'

function getByPath(source: unknown, path: string) {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in acc) {
      return (acc as Record<string, unknown>)[key]
    }
    return undefined
  }, source)
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => getByPath(enCommon, key) ?? fallback ?? key,
    i18n: { language: 'en' },
  }),
}))

vi.mock('vike-react/usePageContext', () => ({
  usePageContext: () => ({ locale: 'en', urlLogical: '/learn/how-secure-online-voting-works' }),
}))

vi.mock('@/components/ui/motion-preset', () => ({
  MotionPreset: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

const content: ArticleContent = {
  eyebrow: 'Guide',
  title: 'How secure online voting works',
  intro: 'A concise introduction.',
  sections: [{ heading: 'Core protections', paragraphs: ['A clear explanation.'] }],
  takeaways_title: 'Key takeaways',
  takeaways: ['One takeaway.'],
  faq_title: 'Questions',
  faq: [],
  cta_title: 'Run a vote',
  cta_text: 'Start with Vocdoni.',
  cta_label: 'Start free',
}

describe('Learn article related guides', () => {
  it('lists the quorum guide on the Learn hub', () => {
    const html = renderToStaticMarkup(<LearnHub />)

    expect(html).toContain('/learn/quorum-meaning-for-online-voting')
    expect(html).toContain('Quorum meaning for online voting')
  })

  it('lists the majority guide on the Learn hub', () => {
    const html = renderToStaticMarkup(<LearnHub />)

    expect(html).toContain('/learn/simple-absolute-and-qualified-majority')
    expect(html).toContain('Simple, absolute and qualified majority')
  })

  it('has complete majority guide content and metadata in every supported locale', () => {
    const locales = [
      caCommon,
      deCommon,
      elCommon,
      enCommon,
      esCommon,
      euCommon,
      frCommon,
      hiCommon,
      itCommon,
      ptCommon,
      ptBrCommon,
    ]
    const known = new Set(Object.keys(majorityExampleFigures()))

    for (const locale of locales) {
      const guide = locale.learn.simple_absolute_and_qualified_majority
      const meta = locale.meta.learn.simple_absolute_and_qualified_majority

      expect(guide.title).toBe(meta.title.replace(' | Vocdoni', ''))
      expect(guide.sections).toHaveLength(9)
      expect(guide.takeaways).toHaveLength(5)
      expect(guide.faq).toHaveLength(8)
      // The association law section and its FAQ item, in the same place in every locale.
      expect(guide.sections[4].heading).toBe(guide.faq[7].question)
      expect(locale.learn_index.cards.simple_absolute_and_qualified_majority.title).toBeTruthy()
      expect(meta.description).toBeTruthy()

      // Every figure in the copy is interpolated from lib/majority.ts.
      const text = JSON.stringify([guide, locale.learn.majority_calculator, meta.description])
      const names = [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1])
      const calculatorOnly = new Set(['required', 'margin', 'short'])
      expect(names.filter((name) => !known.has(name) && !calculatorOnly.has(name))).toEqual([])
    }
  })

  it('links the quorum and AGM guides and the associations page to the majority guide in every locale', () => {
    const locales = [caCommon, deCommon, elCommon, enCommon, esCommon, euCommon, frCommon, hiCommon, itCommon]
    for (const locale of [...locales, ptCommon, ptBrCommon]) {
      const guide = '(/learn/simple-absolute-and-qualified-majority)'
      const calculator = '(/learn/simple-absolute-and-qualified-majority#majority-calculator)'
      expect(JSON.stringify(locale.learn.quorum_meaning_for_online_voting.sections[2])).toContain(guide)
      expect(JSON.stringify(locale.learn.how_to_run_a_legally_valid_agm_online.sections[1])).toContain(calculator)
      // Matched to the associations page's resource links by index: the majority guide follows the quorum guide.
      expect(locale.solutions.associations.resources.items).toHaveLength(7)
      expect(locale.learn.simple_absolute_and_qualified_majority.intro).toContain('(#majority-calculator)')
    }
  })

  it('has complete quorum guide content and metadata in every supported locale', () => {
    const locales = [
      caCommon,
      deCommon,
      elCommon,
      enCommon,
      esCommon,
      euCommon,
      frCommon,
      hiCommon,
      itCommon,
      ptCommon,
      ptBrCommon,
    ]

    for (const locale of locales) {
      const guide = locale.learn.quorum_meaning_for_online_voting
      const card = locale.learn_index.cards.quorum_meaning_for_online_voting
      const meta = locale.meta.learn.quorum_meaning_for_online_voting

      expect(guide.title).toBeTruthy()
      expect(guide.sections).toHaveLength(7)
      expect(guide.takeaways).toHaveLength(5)
      expect(guide.faq).toHaveLength(7)
      expect(guide.cta_label).toBeTruthy()
      expect(card.title).toBeTruthy()
      expect(meta.title).toBeTruthy()
      expect(meta.description).toBeTruthy()
    }
  })

  it('links to three contextual guides without linking to the current guide', () => {
    const html = renderToStaticMarkup(<ArticlePage content={content} currentGuide='how_secure_online_voting_works' />)

    expect(html).toContain('Related guides')
    expect(html).toContain('/en/learn/verifiable-voting-explained')
    expect(html).toContain('/en/learn/anonymous-voting-explained')
    expect(html).toContain('/en/learn/how-to-prevent-election-fraud-online')
    expect(html).not.toContain('href="/en/learn/how-secure-online-voting-works"')
  })

  it('renders translated guide titles rather than raw i18n keys', () => {
    const html = renderToStaticMarkup(<ArticlePage content={content} currentGuide='how_secure_online_voting_works' />)

    expect(html).toContain('Verifiable voting explained')
    expect(html).toContain('Anonymous voting explained')
    expect(html).toContain('How to prevent election fraud in online voting')
    expect(html).not.toContain('learn_index.cards.')
  })

  it('connects the AGM guide to the quorum guide without growing the related-links group', () => {
    const html = renderToStaticMarkup(
      <ArticlePage content={content} currentGuide='how_to_run_a_legally_valid_agm_online' />
    )

    expect(html).toContain('/en/learn/quorum-meaning-for-online-voting')
    expect(html).not.toContain('/en/learn/how-to-prevent-election-fraud-online')
    const relatedGuides = html.match(/<aside[\s\S]*?<\/aside>/)?.[0] ?? ''
    expect(relatedGuides.match(/<a /g) ?? []).toHaveLength(3)
  })

  it('only interpolates figures that lib/quorum.ts provides, in every locale', () => {
    const known = new Set(Object.keys(quorumExampleFigures()))
    const locales = [caCommon, deCommon, elCommon, enCommon, esCommon, euCommon, frCommon, hiCommon, itCommon]
    for (const locale of [...locales, ptCommon, ptBrCommon]) {
      const text = JSON.stringify(locale.learn.quorum_meaning_for_online_voting)
      const names = [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1])
      expect(names.length).toBeGreaterThan(0)
      expect(names.filter((name) => !known.has(name))).toEqual([])
    }
  })

  it('shows the update date of a dated guide', () => {
    const html = renderToStaticMarkup(<ArticlePage content={content} currentGuide='quorum_meaning_for_online_voting' />)

    expect(html).toContain('<time dateTime="2026-12-14">')
  })

  it('renders markdown links in section paragraphs as localized links', () => {
    const linked = { ...content, sections: [{ heading: 'Notice', paragraphs: ['Use our [calculator](/learn/x).'] }] }
    const html = renderToStaticMarkup(<ArticlePage content={linked} currentGuide='how_secure_online_voting_works' />)

    expect(html).toMatch(/<a [^>]*href="\/en\/learn\/x\/"[^>]*>calculator<\/a>/)
    expect(html).not.toContain('[calculator]')
  })

  it('links the quorum guide to the closest practical guides', () => {
    const html = renderToStaticMarkup(<ArticlePage content={content} currentGuide='quorum_meaning_for_online_voting' />)

    expect(html).toContain('/en/learn/simple-absolute-and-qualified-majority')
    expect(html).toContain('/en/learn/how-to-run-a-legally-valid-agm-online')
    expect(html).toContain('/en/learn/gdpr-requirements-for-digital-voting')
    expect(html).not.toContain('href="/en/learn/quorum-meaning-for-online-voting"')
  })

  it('links the majority guide back to the quorum and AGM guides', () => {
    const html = renderToStaticMarkup(
      <ArticlePage content={content} currentGuide='simple_absolute_and_qualified_majority' />
    )

    expect(html).toContain('/en/learn/quorum-meaning-for-online-voting')
    expect(html).toContain('/en/learn/how-to-run-a-legally-valid-agm-online')
    expect(html).toContain('Quorum meaning for online voting')
    expect(html).not.toContain('href="/en/learn/simple-absolute-and-qualified-majority"')
    expect(html).toContain('<time dateTime="2026-12-14">')
  })
})
