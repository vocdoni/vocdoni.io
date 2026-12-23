import { describe, expect, it } from 'vitest'

import { changelogDoc } from '@/lib/docs/changelog.mjs'
import { loadDoc } from '@/lib/docs/pipeline'

const FILES = {
  'changelog/v4.9.0/index.md': '---\ndate: 2026-12-20\n---\n',
  'changelog/v4.9.0/a.md': '---\ntitle: Labels\n---\nText A',
  'changelog/v4.10.0/index.md': '---\ndate: 2026-12-20\n---\n',
  'changelog/v4.10.0/b.md': '---\ntitle: A new field\n---\nText B',
  'changelog/v4.10.0/c.md': '---\ntitle: No more abstentions\nbreaking: true\n---\nText C',
  'changelog/2026-12-01/d.md': '---\ntitle: Old\n---\nText D',
  'changelog/2026-12-01/index.md': '---\ndate: 2026-12-01\n---\n',
  'changelog/unreleased/e.md': '---\ntitle: Secret\n---\nText E',
  'changelog/README.md': '# no',
}

describe('changelogDoc', () => {
  const doc = changelogDoc(FILES)
  const headings = [...doc.matchAll(/^#{2,3} (.+)$/gm)].map((match) => match[1])

  it('lists the newest version first, by date and then by number, breaking changes first', () => {
    const v410 = ['v4.10.0', 'No more abstentions', 'A new field']
    expect(headings).toEqual([...v410, 'v4.9.0', 'Labels', '2026-12-01', 'Old'])
  })

  it('leaves out unreleased entries and marks breaking ones', () => {
    expect(doc).not.toContain('Secret')
    expect(doc).toContain('### No more abstentions\n\n**Breaking change.**\n\nText C')
  })

  it('is a page the docs pipeline can load, also without any version', () => {
    for (const source of [doc, changelogDoc({})]) {
      const loaded = loadDoc('changelog', 'es', { '/content/developers/docs/en/changelog.md': source })
      expect(loaded?.frontmatter).toMatchObject({ title: 'Changelog', group: 'integrator_platform', order: 90 })
    }
  })
})
