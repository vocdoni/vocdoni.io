import { describe, expect, it } from 'vitest'

import {
  checkRedirectsShadowNoFile,
  HSTS_VALUE,
  toCloudflareHeaders,
  toCloudflareRedirects,
} from '@/lib/cloudflare-assets'
import { buildNetlifyRedirects, LEGACY_REDIRECTS } from '@/lib/legacyRedirects'
import { buildNetlifyHeaders } from '@/plugins/well-known'

const WORKERS_DEV = 'https://:worker.:subdomain.workers.dev/*'
const count = (text: string, needle: string) => text.split(needle).length - 1

describe('toCloudflareHeaders', () => {
  it('rewrites two-splat paths from the Netlify output with named placeholders', () => {
    const out = toCloudflareHeaders(buildNetlifyHeaders())
    expect(out).toContain('/:seg1/developers/docs/*.md\n')
    expect(out).toContain('/:seg1/blog/*.md\n')
    // One splat stays as it is.
    expect(out).toContain('/*/developers/docs.md\n')
    const pathLines = out.split('\n').filter((line) => /^\S/.test(line))
    expect(pathLines.filter((line) => count(line, '*') > 1)).toEqual([])
  })

  it('numbers every splat but the last', () => {
    const out = toCloudflareHeaders('/*\n  X-A: 1\n\n/*/a/*/b/*.md\n  X-B: 2\n')
    expect(out).toContain('/:seg1/a/:seg2/b/*.md\n')
  })

  it('adds HSTS once, to the /* block', () => {
    const out = toCloudflareHeaders(buildNetlifyHeaders())
    expect(count(out, 'Strict-Transport-Security')).toBe(1)
    const root = out.slice(0, out.indexOf('\n\n'))
    expect(root).toContain(`  Strict-Transport-Security: ${HSTS_VALUE}`)
  })

  it('appends the workers.dev noindex block once', () => {
    const out = toCloudflareHeaders(buildNetlifyHeaders())
    expect(out).toContain(`${WORKERS_DEV}\n  X-Robots-Tag: noindex\n`)
    expect(count(out, WORKERS_DEV)).toBe(1)
  })

  it('is idempotent for both the production and the noindex build', () => {
    for (const text of [buildNetlifyHeaders(), buildNetlifyHeaders(true)]) {
      const once = toCloudflareHeaders(text)
      expect(toCloudflareHeaders(once)).toBe(once)
    }
  })

  it('throws without a /* block', () => {
    expect(() => toCloudflareHeaders('/a\n  X-A: 1\n')).toThrow(/no "\/\*" block/)
  })

  it('throws on a header line outside any path', () => {
    expect(() => toCloudflareHeaders('  X-A: 1\n/*\n  X-B: 2\n')).toThrow(/"  X-A: 1"/)
  })

  it('throws on a header line over 2,000 characters', () => {
    const long = `  X-Long: ${'a'.repeat(2000)}`
    expect(() => toCloudflareHeaders(`/*\n${long}\n`)).toThrow(/over 2,000 characters/)
  })

  it('throws past 100 rules', () => {
    const blocks = Array.from({ length: 100 }, (_, i) => `/p${i}\n  X-A: 1`).join('\n')
    expect(() => toCloudflareHeaders(`/*\n  X-A: 1\n\n${blocks}\n`)).toThrow(/rules, Cloudflare allows 100/)
  })

  it('throws when the /* block already sets a different HSTS', () => {
    expect(() => toCloudflareHeaders('/*\n  Strict-Transport-Security: max-age=1\n')).toThrow(/different/)
  })

  it.each(['  X-Foo:https://x.test/', '  X-Foo:bar', '  X-Foo', '  ! X-Foo'])(
    'throws on the header line "%s"',
    (line) => {
      expect(() => toCloudflareHeaders(`/*\n${line}\n`)).toThrow(`"${line}"`)
    }
  )

  it.each([
    '/*foo/*',
    '/*/foo*bar/*',
    '/**',
    '/:lang/:language/*',
    '/:seg/*/x/*',
    '/:splat/*',
    '/:seg1/*/*',
    '/:seg10/x',
    `/${Array(11).fill('*').join('/')}`,
    'https://a.test:8080/*',
    'https://a.test/*',
    'a/b',
    '/a b',
    '/a?x',
    '/a//b',
    '/a/../b',
  ])('throws on the path "%s", quoting it', (path) => {
    expect(() => toCloudflareHeaders(`/*\n  X-A: 1\n\n${path}\n  X-B: 2\n`)).toThrow(`"${path}"`)
  })

  it('throws on a path with no header lines, which Cloudflare drops', () => {
    expect(() => toCloudflareHeaders('/*\n  X-A: 1\n\n/empty\n')).toThrow(/"\/empty"/)
  })

  it('accepts nine placeholders and a partial last star, and stays idempotent', () => {
    const once = toCloudflareHeaders(`/*\n  X-A: 1\n\n/${Array(9).fill('*').join('/')}/*.md\n  X-B: 2\n`)
    expect(once).toContain('/:seg9/*.md\n')
    expect(toCloudflareHeaders(once)).toBe(once)
  })
})

describe('toCloudflareRedirects', () => {
  it('doubles every legacy rule', () => {
    const legacy = buildNetlifyRedirects()
    const out = toCloudflareRedirects(legacy)
    const rules = out.split('\n').filter((line) => line.startsWith('/'))
    expect(rules).toHaveLength(LEGACY_REDIRECTS.length * 2)
  })

  it('emits the trailing-slash twin next to the original, with the same target', () => {
    const out = toCloudflareRedirects('/product  /app/  301\n')
    expect(out).toBe('/product  /app/  301\n/product/  /app/  301\n')
  })

  it('does not double the root', () => {
    expect(toCloudflareRedirects('/  /en/  301\n')).toBe('/  /en/  301\n')
  })

  it('keeps comments and dynamic sources', () => {
    const out = toCloudflareRedirects('# note\n\n/*  /new/:splat  301\n')
    expect(out).toBe('# note\n\n/*  /new/:splat  301\n')
  })

  it('is idempotent', () => {
    const once = toCloudflareRedirects(buildNetlifyRedirects())
    expect(toCloudflareRedirects(once)).toBe(once)
  })

  it('throws on a Language= condition, quoting the line', () => {
    expect(() => toCloudflareRedirects('/product  /en/app/  301  Language=en\n')).toThrow(/Language=en/)
  })

  it('throws on a 307', () => {
    expect(() => toCloudflareRedirects('/a  /b  307\n')).toThrow(/307/)
  })

  it('throws on a rewrite status such as 200', () => {
    expect(() => toCloudflareRedirects('/a  /b  200\n')).toThrow(/status must be one of/)
  })

  it('throws on a conflicting duplicate source', () => {
    expect(() => toCloudflareRedirects('/a  /b  301\n/a  /c  301\n')).toThrow(/conflicts with an earlier rule/)
  })

  it('throws past 2,000 static redirects', () => {
    const lines = Array.from({ length: 1001 }, (_, i) => `/p${i}  /q${i}  301`).join('\n')
    expect(() => toCloudflareRedirects(lines)).toThrow(/2002 static redirects/)
  })

  it('throws on a static rule after a dynamic one, quoting the static line', () => {
    expect(() => toCloudflareRedirects('/*  /new/:splat  301\n/a  /b  301\n')).toThrow(/"\/a  \/b  301"/)
  })

  it('accepts static rules before dynamic ones', () => {
    const out = toCloudflareRedirects('/old  /new  301\n/old/*  /new/:splat  301\n')
    expect(out).toBe('/old  /new  301\n/old/  /new  301\n/old/*  /new/:splat  301\n')
  })

  it.each([
    '/a/*/*',
    '/a/*/b',
    '/a*',
    '/:lang/:language',
    '/a:1',
    '/a?x=1',
    '/a#top',
    '/a//b',
    '/a/../b',
    'https://x.test/a',
    'a',
  ])('throws on the source "%s", quoting the line', (from) => {
    expect(() => toCloudflareRedirects(`${from}  /b  301\n`)).toThrow(`"${from}  /b  301"`)
  })

  it.each(['/b?x=1', '/b#top', '//x.test/b', 'http://x.test/b', 'https://x.test:8080/b', 'b', '/:id', '/b/:splatter'])(
    'throws on the target "%s"',
    (to) => {
      expect(() => toCloudflareRedirects(`/old/*  ${to}  301\n`)).toThrow(/target must be/)
    }
  )

  it('throws on ":splat" without a splat source', () => {
    expect(() => toCloudflareRedirects('/a  /b/:splat  301\n')).toThrow(/":splat" needs/)
  })

  it.each([
    '/a  /b/index  301',
    '/  /en/index.html  301',
    '/old/*  /new/index  301',
    '/old/*  /index.html  301',
    '/a  https://x.test/index.html  301',
  ])('throws on the index target in "%s"', (line) => {
    expect(() => toCloudflareRedirects(`${line}\n`)).toThrow(/loop/)
  })

  it('accepts splat and https targets', () => {
    const text = '/old  /n  301\n/old/  /n  301\n/old/*  https://x.test/new/:splat  302\n/*  /en/  308\n'
    expect(toCloudflareRedirects(text)).toBe(text)
  })

  it('treats a repeated dynamic source like a static one', () => {
    expect(toCloudflareRedirects('/*  /n  301\n/*  /n  301\n')).toBe('/*  /n  301\n')
    expect(() => toCloudflareRedirects('/*  /n  301\n/*  /m  301\n')).toThrow(/conflicts with an earlier rule/)
  })

  it('throws on a splat source without a static rule for its bare path, quoting it', () => {
    expect(() => toCloudflareRedirects('/old/*  /new/:splat  301\n')).toThrow(
      /does not match "\/old", add a static rule.*"\/old\/\*  \/new\/:splat  301"/
    )
    expect(() => toCloudflareRedirects('/a/old  /n  301\n/old/*  /n  301\n')).toThrow(/static rule for "\/old"/)
  })
})

describe('checkRedirectsShadowNoFile', () => {
  const files = ['index.html', 'en/about.html', 'en/app/index.html', 'docs/a.pdf']

  it.each([
    ['/en/about', 'en/about.html'],
    ['/en/about/', 'en/about.html'],
    ['/en/app', 'en/app/index.html'],
    ['/en/app/', 'en/app/index.html'],
    ['/docs/a.pdf', 'docs/a.pdf'],
    ['/docs/a.pdf/', 'docs/a.pdf'],
    ['/', 'index.html'],
    ['/docs/*', 'docs/a.pdf'],
    ['/*', 'index.html'],
  ])('throws on the source "%s", naming the rule and the file', (from, file) => {
    const rule = `${from}  /x  301`
    expect(() => checkRedirectsShadowNoFile(`${rule}\n`, files)).toThrow(`hide the file "${file}": "${rule}"`)
  })

  it('accepts sources that no file answers, and skips comments', () => {
    const text = '# /en/about\n\n/en  /x  301\n/en/abou  /x  301\n/doc/*  /x  301\n'
    expect(() => checkRedirectsShadowNoFile(text, files)).not.toThrow()
  })
})
