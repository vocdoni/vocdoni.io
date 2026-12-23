import { describe, expect, it } from 'vitest'

import { changedUrls, hashText, newUrls, stripHtml, urlsToSubmit } from '../../scripts/lib/page-diff.ts'

describe('stripHtml', () => {
  it('removes the entire <head> block', () => {
    const html =
      '<html><head><title>My page</title><meta name="description" content="Foo"></head><body>Visible</body></html>'
    expect(stripHtml(html)).toBe('Visible')
  })

  it('removes <script> blocks', () => {
    const html = '<body><p>Hello</p><script>console.log("secret")</script><p>world</p></body>'
    expect(stripHtml(html)).toBe('Hello world')
  })

  it('removes <style> blocks', () => {
    const html = '<body><style>.foo { color: red }</style><p>Text</p></body>'
    expect(stripHtml(html)).toBe('Text')
  })

  it('removes HTML comments', () => {
    const html = '<p>Hello <!-- comment --> world</p>'
    expect(stripHtml(html)).toBe('Hello world')
  })

  it('strips all remaining tags', () => {
    const html = '<p class="foo"><strong>Bold</strong> and <em>italic</em></p>'
    expect(stripHtml(html)).toBe('Bold and italic')
  })

  it('decodes common HTML entities', () => {
    const html = '<p>Tom &amp; Jerry &lt;3 &quot;quotes&quot; &#39;apos&#39;&nbsp;end</p>'
    expect(stripHtml(html)).toBe('Tom & Jerry <3 "quotes" \'apos\' end')
  })

  it('collapses whitespace', () => {
    const html = '<p>  lots   of   space  </p>'
    expect(stripHtml(html)).toBe('lots of space')
  })

  it('returns empty string for an empty input', () => {
    expect(stripHtml('')).toBe('')
  })
})

describe('hashText', () => {
  it('returns a hex string', () => {
    expect(hashText('hello')).toMatch(/^[0-9a-f]{40}$/)
  })

  it('is deterministic', () => {
    expect(hashText('hello')).toBe(hashText('hello'))
  })

  it('differs for different inputs', () => {
    expect(hashText('hello')).not.toBe(hashText('world'))
  })
})

describe('newUrls', () => {
  it('returns URLs in built that are absent from live', () => {
    const built = ['https://vocdoni.io/en/blog/new-post', 'https://vocdoni.io/en/']
    const live = ['https://vocdoni.io/en/']
    expect(newUrls(built, live)).toEqual(['https://vocdoni.io/en/blog/new-post'])
  })

  it('returns empty array when all built URLs are already live', () => {
    const urls = ['https://vocdoni.io/en/', 'https://vocdoni.io/en/about']
    expect(newUrls(urls, urls)).toEqual([])
  })

  it('returns all built URLs when live list is empty', () => {
    const built = ['https://vocdoni.io/en/']
    expect(newUrls(built, [])).toEqual(built)
  })
})

describe('changedUrls', () => {
  const hash = (s: string) => hashText(s)

  it('returns URLs where the hash differs between built and live', () => {
    const builtHashes = new Map([
      ['https://vocdoni.io/en/blog/post-a', hash('new content')],
      ['https://vocdoni.io/en/blog/post-b', hash('same content')],
    ])
    const liveHashes = new Map([
      ['https://vocdoni.io/en/blog/post-a', hash('old content')],
      ['https://vocdoni.io/en/blog/post-b', hash('same content')],
    ])
    expect(changedUrls(builtHashes, liveHashes)).toEqual(['https://vocdoni.io/en/blog/post-a'])
  })

  it('returns empty array when all hashes match', () => {
    const h = hash('unchanged')
    const builtHashes = new Map([['https://vocdoni.io/en/', h]])
    const liveHashes = new Map([['https://vocdoni.io/en/', h]])
    expect(changedUrls(builtHashes, liveHashes)).toEqual([])
  })

  it('counts a page whose live copy could not be fetched as changed', () => {
    const builtHashes = new Map([['https://vocdoni.io/en/pricing/', hash('content')]])
    const liveHashes = new Map<string, string>()
    expect(changedUrls(builtHashes, liveHashes)).toEqual(['https://vocdoni.io/en/pricing/'])
  })

  it('ignores URLs present in live but absent from built (removed pages)', () => {
    const builtHashes = new Map<string, string>()
    const liveHashes = new Map([['https://vocdoni.io/en/removed', hash('old')]])
    expect(changedUrls(builtHashes, liveHashes)).toEqual([])
  })
})

describe('urlsToSubmit', () => {
  it('merges new and changed URLs with deduplication', () => {
    const added = ['https://vocdoni.io/en/new']
    const changed = ['https://vocdoni.io/en/changed']
    expect(urlsToSubmit(added, changed)).toEqual(['https://vocdoni.io/en/new', 'https://vocdoni.io/en/changed'])
  })

  it('deduplicates when a URL appears in both lists', () => {
    const url = 'https://vocdoni.io/en/blog/post'
    expect(urlsToSubmit([url], [url])).toEqual([url])
  })

  it('returns empty array when both inputs are empty (nothing to submit)', () => {
    expect(urlsToSubmit([], [])).toEqual([])
  })
})
