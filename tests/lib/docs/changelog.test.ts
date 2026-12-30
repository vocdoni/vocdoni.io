import { describe, expect, it } from 'vitest'

import { changelogDoc } from '@/lib/docs/changelog.mjs'
import { loadDoc } from '@/lib/docs/pipeline'

const FILES = {
  'changelog/labels.md': '---\ntitle: Labels\n---\nText A',
  'changelog/field.md': '---\ntitle: A new field\n---\nText B',
  'changelog/abstentions.md': '---\ntitle: No more abstentions\nbreaking: true\n---\nText C',
  'changelog/later.md': '---\ntitle: Later\n---\nText D',
  'changelog/README.md': '# no',
}
const TAGS = [
  { date: '2026-12-29', message: `API ${'a'.repeat(40)}`, files: ['changelog/labels.md', 'changelog/gone.md'] },
  {
    date: '2027-01-12',
    message: 'API v4.1.0',
    files: ['changelog/abstentions.md', 'changelog/field.md', 'changelog/labels.md'],
  },
  { date: '2027-01-13', message: 'API v4.1.1', files: Object.keys(FILES).slice(0, 3) },
]
const headings = (doc: string) => [...doc.matchAll(/^#{2,3} (.+)$/gm)].map((match) => match[1])

describe('changelogDoc', () => {
  const doc = changelogDoc(FILES, TAGS)

  it('puts each entry under the first tag that has it, newest first, breaking changes first', () => {
    const next = ['Next version', 'Later']
    const v410 = ['January 12, 2027 · API v4.1.0', 'No more abstentions', 'A new field']
    expect(headings(doc)).toEqual([...next, ...v410, 'December 29, 2026', 'Labels'])
    expect(doc).toContain('### No more abstentions\n\n**Breaking change.**\n\nText C')
  })

  it('names the API version entries without a tag run with', () => {
    expect(headings(changelogDoc(FILES, TAGS, 'v4.2.0'))[0]).toBe('API v4.2.0')
  })

  it('is a page the docs pipeline can load, also without any version', () => {
    for (const source of [doc, changelogDoc({})]) {
      const loaded = loadDoc('changelog', 'es', { '/content/developers/docs/en/changelog.md': source })
      expect(loaded?.frontmatter).toMatchObject({ title: 'Changelog', group: 'integrator_platform', order: 90 })
    }
  })
})
