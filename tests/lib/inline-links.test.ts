import { describe, expect, it } from 'vitest'

import { parseInlineLinks, stripInlineLinks } from '@/lib/inline-links'

describe('parseInlineLinks', () => {
  it('splits text and markdown links in order', () => {
    expect(parseInlineLinks('Use our [quorum calculator](/learn/quorum#calc) before the notice.')).toEqual([
      { type: 'text', text: 'Use our ' },
      { type: 'link', text: 'quorum calculator', href: '/learn/quorum#calc' },
      { type: 'text', text: ' before the notice.' },
    ])
  })

  it('handles a link at either end and plain text', () => {
    expect(parseInlineLinks('[a](https://x.test/a)')).toEqual([{ type: 'link', text: 'a', href: 'https://x.test/a' }])
    expect(parseInlineLinks('no links (here)')).toEqual([{ type: 'text', text: 'no links (here)' }])
  })
})

describe('stripInlineLinks', () => {
  it('keeps only the label', () => {
    expect(stripInlineLinks('See [§ 32 BGB](https://example.test/bgb) and [this](/x).')).toBe('See § 32 BGB and this.')
  })
})
