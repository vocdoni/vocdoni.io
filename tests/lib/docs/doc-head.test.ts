import { describe, expect, it } from 'vitest'

import { docDescription, docTitle } from '@/lib/docs/doc-head'
import { allDocSlugs, loadDoc, OVERVIEW_SLUG } from '@/lib/docs/markdown'
import type { Locale } from '@/locales'

const EN = [
  '---\ntitle: Jobs\nlead: Poll them.\nseo:\n  en:\n    title: Jobs | V\n    description: About jobs.',
  '  es:\n    title: Trabajos | V\n    description: Sobre los trabajos.\n---\nBody',
].join('\n')
const FILES = {
  '/content/developers/docs/en/jobs.md': EN,
  '/content/developers/docs/ca/jobs.md': '---\ntitle: Feines\nlead: Consulta-les.\n---\nCos',
  '/content/developers/docs/en/plain.md': '---\ntitle: Plain\nlead: No copy.\n---\nBody',
}
const head = (slug: string, locale: Locale) => {
  const context = { data: { doc: loadDoc(slug, locale, FILES) } } as unknown as Vike.PageContextServer
  return [docTitle(context), docDescription(context)]
}

describe('docs page head', () => {
  it('uses the seo copy of the locale', () => {
    expect(head('jobs', 'es')).toEqual(['Trabajos | V', 'Sobre los trabajos.'])
  })

  it('falls back to English copy, also for a translated page', () => {
    expect(head('jobs', 'fr')).toEqual(['Jobs | V', 'About jobs.'])
    expect(head('jobs', 'ca')).toEqual(['Jobs | V', 'About jobs.'])
  })

  it('builds the head from the title and lead when the page has no copy', () => {
    expect(head('plain', 'en')).toEqual(['Plain | Vocdoni', 'No copy.'])
  })

  it('finds copy in every page it ships', () => {
    for (const slug of [OVERVIEW_SLUG, ...allDocSlugs()])
      expect(loadDoc(slug, 'en')?.frontmatter.seo, slug).toBeDefined()
  })
})
