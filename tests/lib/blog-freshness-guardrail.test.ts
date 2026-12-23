import { describe, expect, it } from 'vitest'

import {
  countChangedWords,
  countWords,
  normalizeBody,
  parseBlogFile,
} from '../../scripts/guardrails/lib-blog-freshness.mjs'

describe('normalizeBody', () => {
  it('removes link hrefs but keeps anchor text', () => {
    expect(normalizeBody('[read more](https://vocdoni.io/blog/post)')).toBe('read more')
  })

  it('removes image src but keeps alt text', () => {
    expect(normalizeBody('![dashboard screenshot](/images/dash.webp)')).toBe('dashboard screenshot')
  })

  it('removes heading markers', () => {
    expect(normalizeBody('## Introduction')).toBe('Introduction')
    expect(normalizeBody('### Section three')).toBe('Section three')
  })

  it('removes emphasis markers', () => {
    expect(normalizeBody('**bold** and _italic_ text')).toBe('bold and italic text')
  })

  it('collapses multiple whitespace characters', () => {
    expect(normalizeBody('one   two\n\nthree')).toBe('one two three')
  })

  it('is a no-op on plain prose', () => {
    const prose = 'This is a simple sentence about voting.'
    expect(normalizeBody(prose)).toBe(prose)
  })
})

describe('countWords', () => {
  it('counts Unicode letter sequences as words', () => {
    expect(countWords('hello world')).toBe(2)
    expect(countWords('cafe au lait')).toBe(3)
  })

  it('returns 0 for an empty string', () => {
    expect(countWords('')).toBe(0)
  })
})

describe('countChangedWords', () => {
  it('returns 0 for identical bodies', () => {
    const text = 'The quick brown fox jumps over the lazy dog.'
    expect(countChangedWords(text, text)).toBe(0)
  })

  it('counts added words', () => {
    const before = 'Hello world'
    const after = 'Hello world and beyond today'
    // 'and', 'beyond', 'today' added = 3
    expect(countChangedWords(before, after)).toBe(3)
  })

  it('counts removed words', () => {
    const before = 'Hello world and beyond today'
    const after = 'Hello world'
    // 'and', 'beyond', 'today' removed = 3
    expect(countChangedWords(before, after)).toBe(3)
  })

  it('counts replacements as additions plus deletions', () => {
    // Replace 'quick' with 'fast': 1 removal + 1 addition = 2
    const before = 'The quick brown fox'
    const after = 'The fast brown fox'
    expect(countChangedWords(before, after)).toBe(2)
  })

  it('does not count a link href change as a word change', () => {
    const before = '[read more](https://old.example.com)'
    const after = '[read more](https://new.example.com)'
    // After normalizing both become "read more" - no diff
    expect(countChangedWords(before, after)).toBe(0)
  })

  it('does not count a heading-level change as a word change', () => {
    const before = '## Section title'
    const after = '### Section title'
    expect(countChangedWords(before, after)).toBe(0)
  })

  it('reports a large diff when substantial prose is added', () => {
    const before = 'Introduction.'
    const after =
      'Introduction. ' +
      'We are delighted to announce a major milestone in the development of our platform. ' +
      'This release includes a new census import feature, improved ballot rendering, ' +
      'and a redesigned dashboard that our users have been asking for.'
    expect(countChangedWords(before, after)).toBeGreaterThan(20)
  })
})

describe('parseBlogFile', () => {
  it('extracts updatedDate from single-quoted frontmatter', () => {
    const content = `---\ntitle: 'My post'\npublishedDate: '2025-01-01'\nupdatedDate: '2026-03-15'\n---\nBody text here.`
    const result = parseBlogFile(content)
    expect(result.updatedDate).toBe('2026-03-15')
    expect(result.body).toBe('Body text here.')
  })

  it('extracts updatedDate from double-quoted frontmatter', () => {
    const content = `---\nupdatedDate: "2026-04-01"\n---\nBody.`
    expect(parseBlogFile(content).updatedDate).toBe('2026-04-01')
  })

  it('extracts updatedDate from unquoted frontmatter', () => {
    const content = `---\nupdatedDate: 2026-05-20\n---\nBody.`
    expect(parseBlogFile(content).updatedDate).toBe('2026-05-20')
  })

  it('returns undefined updatedDate when the field is absent', () => {
    const content = `---\ntitle: 'No date'\npublishedDate: '2025-06-01'\n---\nBody.`
    expect(parseBlogFile(content).updatedDate).toBeUndefined()
  })

  it('returns full content as body when there is no frontmatter', () => {
    const content = 'Plain content without frontmatter.'
    const result = parseBlogFile(content)
    expect(result.updatedDate).toBeUndefined()
    expect(result.body).toBe(content)
  })

  it('handles CRLF line endings', () => {
    const content = `---\r\nupdatedDate: '2026-01-01'\r\n---\r\nBody text.`
    const result = parseBlogFile(content)
    expect(result.updatedDate).toBe('2026-01-01')
    expect(result.body).toBe('Body text.')
  })
})
