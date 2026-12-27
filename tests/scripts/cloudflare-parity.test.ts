import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkResponse, parseArgs, runParity } from '@/scripts/cloudflare/parity.ts'
import { buildParityCases, type ParityCase } from '@/scripts/cloudflare/parity-cases.ts'
import { LEGACY_REDIRECTS } from '@/lib/legacyRedirects.ts'

const cloudflare = buildParityCases({ target: 'cloudflare', noindex: false })
const netlify = buildParityCases({ target: 'netlify', noindex: false })
const base = 'https://vocdoni.io'

describe('buildParityCases', () => {
  it('covers every legacy redirect in both slash forms', () => {
    for (const { from, to } of LEGACY_REDIRECTS) {
      for (const path of [from, `${from}/`]) {
        expect(cloudflare).toContainEqual(expect.objectContaining({ path, status: 301, location: to }))
      }
    }
  })

  it('has unique names', () => {
    const names = cloudflare.map((c) => c.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('drops the Cloudflare-only cases for netlify', () => {
    expect(netlify.some((c) => c.cloudflareOnly)).toBe(false)
    expect(netlify.length).toBeLessThan(cloudflare.length)
    expect(cloudflare.filter((c) => !c.cloudflareOnly)).toEqual(netlify)
  })
})

describe('checkResponse', () => {
  const redirect: ParityCase = { name: 'r', path: '/product', status: 301, location: '/en/app/' }

  it('passes a response that matches the case', async () => {
    const response = new Response(null, { status: 301, headers: { location: 'https://vocdoni.io/en/app/' } })
    expect(await checkResponse(redirect, response, base)).toEqual([])
  })

  it('reports a wrong status and a wrong location', async () => {
    const response = new Response(null, { status: 302, headers: { location: '/en/' } })
    const problems = await checkResponse(redirect, response, base)
    expect(problems).toEqual(['status 301, got 302', 'location /en/app/, got /en/'])
  })

  it('accepts a relative Location on the base origin', async () => {
    const response = new Response(null, { status: 301, headers: { location: '/en/app/' } })
    expect(await checkResponse(redirect, response, base)).toEqual([])
  })

  it('reports a Location on another origin with both origins', async () => {
    const response = new Response(null, { status: 301, headers: { location: 'https://preview.example/en/app/' } })
    expect(await checkResponse(redirect, response, base)).toEqual([
      'origin https://vocdoni.io, got https://preview.example',
    ])
  })

  it('treats null as a header that must be absent', async () => {
    const parityCase: ParityCase = { name: 'h', path: '/en/', status: 200, headers: { 'x-robots-tag': null } }
    expect(await checkResponse(parityCase, new Response('', { status: 200 }), base)).toEqual([])
    const noisy = new Response('', { status: 200, headers: { 'x-robots-tag': 'noindex' } })
    expect(await checkResponse(parityCase, noisy, base)).toEqual(['x-robots-tag absent, got noindex'])
  })

  it('matches header patterns and body text', async () => {
    const parityCase: ParityCase = {
      name: 'b',
      path: '/nope',
      status: 404,
      headers: { vary: /(^|,\s*)Accept(\s*,|$)/ },
      bodyIncludes: 'lang="en"',
    }
    const ok = new Response('<html lang="en">', { status: 404, headers: { vary: 'Accept-Encoding, Accept' } })
    expect(await checkResponse(parityCase, ok, base)).toEqual([])
    const wrong = new Response('<html lang="ca">', { status: 404, headers: { vary: 'Accept-Encoding' } })
    expect(await checkResponse(parityCase, wrong, base)).toEqual([
      'vary /(^|,\\s*)Accept(\\s*,|$)/, got Accept-Encoding',
      'body without lang="en"',
    ])
  })
})

describe('runParity', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reports a request that fails to complete as request failed', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('boom'))
    vi.stubGlobal('fetch', fetchMock)
    const cases = buildParityCases({ target: 'netlify', noindex: false }).slice(0, 2)
    const results = await runParity(base, cases)
    expect(results.map((r) => r.problems)).toEqual([['request failed: boom'], ['request failed: boom']])
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})

describe('parseArgs', () => {
  it('defaults to the cloudflare target without noindex', () => {
    expect(parseArgs([base])).toEqual({ baseUrl: base, target: 'cloudflare', noindex: false })
  })

  it('accepts the flags in any order', () => {
    expect(parseArgs(['--noindex', '--target', 'netlify', base])).toEqual({
      baseUrl: base,
      target: 'netlify',
      noindex: true,
    })
  })

  it('rejects the --target=value form, extra positionals and unknown flags', () => {
    expect(() => parseArgs([base, '--target=netlify'])).toThrow(/unexpected argument --target=netlify/)
    expect(() => parseArgs([base, 'https://other.example'])).toThrow(/unexpected argument https:\/\/other.example/)
    expect(() => parseArgs([base, '--verbose'])).toThrow(/unexpected argument --verbose/)
  })

  it('rejects a missing or unknown target value, a missing base URL and an invalid one', () => {
    expect(() => parseArgs([base, '--target'])).toThrow(/--target takes cloudflare or netlify/)
    expect(() => parseArgs([base, '--target', 'lts'])).toThrow(/--target takes cloudflare or netlify/)
    expect(() => parseArgs(['--noindex'])).toThrow(/missing base URL/)
    expect(() => parseArgs(['vocdoni.io'])).toThrow(/invalid base URL vocdoni.io/)
  })
})

describe('x-robots-tag on the home page', () => {
  const robotsProblems = async (cases: ParityCase[], robots: string | null) => {
    const parityCase = cases.find((c) => c.name === 'locale home has the security headers')
    if (!parityCase) throw new Error('no home case')
    const headers: Record<string, string> = robots === null ? {} : { 'x-robots-tag': robots }
    const problems = await checkResponse(parityCase, new Response('', { status: 200, headers }), base)
    return problems.filter((problem) => problem.startsWith('x-robots-tag'))
  }

  it('expects Cloudflare noindex alone on a workers.dev host without --noindex', async () => {
    const cases = buildParityCases({ target: 'cloudflare', noindex: false, workersDev: true })
    expect(await robotsProblems(cases, 'noindex')).toEqual([])
    expect(await robotsProblems(cases, 'noindex, nofollow')).toHaveLength(1)
    expect(await robotsProblems(cases, null)).toHaveLength(1)
  })

  it('expects no robots header on another host without --noindex', async () => {
    const cases = buildParityCases({ target: 'cloudflare', noindex: false })
    expect(await robotsProblems(cases, null)).toEqual([])
    expect(await robotsProblems(cases, 'noindex')).toHaveLength(1)
  })

  it('expects noindex, nofollow with --noindex on any host', async () => {
    for (const workersDev of [false, true]) {
      const cases = buildParityCases({ target: 'cloudflare', noindex: true, workersDev })
      expect(await robotsProblems(cases, 'noindex, nofollow')).toEqual([])
      expect(await robotsProblems(cases, null)).toHaveLength(1)
    }
  })
})
