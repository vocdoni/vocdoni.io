import { afterEach, describe, expect, it, vi } from 'vitest'

import worker, { type Env } from '@/cloudflare/worker.ts'

type Route = { status: number; headers?: Record<string, string>; body?: string }

// A fake ASSETS binding: a path to a canned response, anything else is a 404. Like the binding, it follows a 307
// only for `redirect: 'follow'`. Each call gets a fresh Response.
const assetsFrom = (routes: Record<string, Route>) => {
  const serve = async (url: URL, redirect: RequestRedirect): Promise<Response> => {
    const route = routes[url.pathname] ?? { status: 404, body: 'not found' }
    const location = route.headers?.location
    if (route.status === 307 && redirect === 'follow' && location) return serve(new URL(location, url), redirect)
    return new Response(route.body ?? null, { status: route.status, headers: route.headers })
  }
  const fetch = vi.fn(async (input: Request | URL | string) => {
    const request = new Request(input)
    return serve(new URL(request.url), request.redirect)
  })
  return { fetch }
}

const context = () => ({ waitUntil: vi.fn() })

const stubFetch = () => {
  const spy = vi.fn(async (_input: URL | RequestInfo, _init?: RequestInit) => new Response(null, { status: 200 }))
  vi.stubGlobal('fetch', spy)
  return spy
}

// The Worker sees requests the way the binding does: a 307 comes back unfollowed.
const request = (url: string, init: RequestInit = {}) => new Request(url, { redirect: 'manual', ...init })

const run = (env: Partial<Env> & { ASSETS: Env['ASSETS'] }, req: Request, ctx = context()) =>
  worker.fetch(req, env as Env, ctx)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.doUnmock('@/lib/agent-category.ts')
})

describe('canonical host', () => {
  it('redirects www to the canonical host over https, keeping path and query', async () => {
    const response = await run(
      { ASSETS: assetsFrom({}), CANONICAL_HOST: 'vocdoni.io' },
      request('https://www.vocdoni.io/en/pricing?x=1')
    )

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://vocdoni.io/en/pricing?x=1')
    expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000')
  })

  it('redirects plain http on the canonical host to https', async () => {
    const response = await run(
      { ASSETS: assetsFrom({}), CANONICAL_HOST: 'vocdoni.io' },
      request('http://vocdoni.io/en/')
    )

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://vocdoni.io/en/')
  })

  it('leaves other hosts alone', async () => {
    const assets = assetsFrom({ '/en/': { status: 200, body: 'shell' } })

    const response = await run(
      { ASSETS: assets, CANONICAL_HOST: 'vocdoni.io' },
      request('https://vocdoni-io-dev.example.workers.dev/en/')
    )

    expect(response.status).toBe(200)
    expect(assets.fetch).toHaveBeenCalledTimes(1)
  })

  it('never redirects when CANONICAL_HOST is unset', async () => {
    const response = await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }) },
      request('https://www.vocdoni.io/en/')
    )

    expect(response.status).toBe(200)
  })
})

describe('crawler log', () => {
  const bot = { 'user-agent': 'GPTBot/1.2', 'cf-connecting-ip': '203.0.113.7', 'cf-ray': '8f00-CDG' }

  it('reports a crawler page fetch to PostHog with the Cloudflare properties', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }), POSTHOG_KEY: 'phc_test' },
      request('https://vocdoni.io/en/', { headers: bot }),
      ctx
    )

    expect(ctx.waitUntil).toHaveBeenCalledTimes(1)
    await ctx.waitUntil.mock.calls[0][0]
    expect(String(fetchSpy.mock.calls[0][0])).toBe('https://eu.i.posthog.com/i/v0/e/')
    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))
    expect(body.event).toBe('$http_log')
    expect(body.properties.$lib).toBe('cloudflare-worker')
    expect(body.properties.agent_category).toBe('crawler;ai')
    expect(body.properties.agent_category_source).toBe('user-agent')
    expect(body.properties.cf_ray).toBe('8f00-CDG')
    expect(body.properties.$ip).toBe('203.0.113.7')
  })

  it('uses POSTHOG_HOST when set', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      {
        ASSETS: assetsFrom({ '/en/': { status: 200 } }),
        POSTHOG_KEY: 'phc_test',
        POSTHOG_HOST: 'https://ph.example.com/',
      },
      request('https://vocdoni.io/en/', { headers: bot }),
      ctx
    )
    await ctx.waitUntil.mock.calls[0][0]

    expect(String(fetchSpy.mock.calls[0][0])).toBe('https://ph.example.com/i/v0/e/')
  })

  it('does nothing without a PostHog key', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }) },
      request('https://vocdoni.io/en/', { headers: bot }),
      ctx
    )

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(ctx.waitUntil).not.toHaveBeenCalled()
  })

  it('does nothing for a browser user agent', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }), POSTHOG_KEY: 'phc_test' },
      request('https://vocdoni.io/en/', { headers: { 'user-agent': 'Mozilla/5.0 Chrome/120.0' } }),
      ctx
    )

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(ctx.waitUntil).not.toHaveBeenCalled()
  })

  it('does nothing for an asset path', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      { ASSETS: assetsFrom({ '/assets/x.js': { status: 200 } }), POSTHOG_KEY: 'phc_test' },
      request('https://vocdoni.io/assets/x.js', { headers: bot }),
      ctx
    )

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(ctx.waitUntil).not.toHaveBeenCalled()
  })

  it('does nothing for a HEAD request', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }), POSTHOG_KEY: 'phc_test' },
      request('https://vocdoni.io/en/', { method: 'HEAD', headers: bot }),
      ctx
    )

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(ctx.waitUntil).not.toHaveBeenCalled()
  })

  it('bounds the PostHog request with a timeout signal', async () => {
    const fetchSpy = stubFetch()
    const ctx = context()

    await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }), POSTHOG_KEY: 'phc_test' },
      request('https://vocdoni.io/en/', { headers: bot }),
      ctx
    )
    await ctx.waitUntil.mock.calls[0][0]

    expect(fetchSpy.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
  })

  it('hands waitUntil a promise that never rejects, even when PostHog fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down')
      })
    )
    const ctx = context()

    const response = await run(
      { ASSETS: assetsFrom({ '/en/': { status: 200 } }), POSTHOG_KEY: 'phc_test' },
      request('https://vocdoni.io/en/', { headers: bot }),
      ctx
    )

    expect(response.status).toBe(200)
    await expect(ctx.waitUntil.mock.calls[0][0]).resolves.toBeUndefined()
  })

  it('does not change the response when classifying throws', async () => {
    vi.resetModules()
    vi.doMock('@/lib/agent-category.ts', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@/lib/agent-category.ts')>()),
      classifyAgent: () => {
        throw new Error('classifier broke')
      },
    }))
    const { default: throwingWorker } = await import('@/cloudflare/worker.ts')

    const response = await throwingWorker.fetch(
      request('https://vocdoni.io/', { headers: bot }),
      { ASSETS: assetsFrom({}), POSTHOG_KEY: 'phc_test' } as Env,
      context()
    )

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/en/')
  })
})

describe('root redirect', () => {
  it('redirects the bare root to the matched locale, keeping the query, with the cache headers and HSTS', async () => {
    const response = await run(
      { ASSETS: assetsFrom({}) },
      request('https://vocdoni.io/?utm=x', { headers: { 'accept-language': 'gl-ES,es-ES' } })
    )

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/es/?utm=x')
    expect(response.headers.get('vary')).toBe('Accept-Language, Cookie')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000')
  })

  it('lets the nf_lang cookie override Accept-Language', async () => {
    const response = await run(
      { ASSETS: assetsFrom({}) },
      request('https://vocdoni.io/', { headers: { 'accept-language': 'de', cookie: 'nf_lang=ca' } })
    )

    expect(response.headers.get('location')).toBe('/ca/')
  })

  it('answers HEAD as well', async () => {
    const response = await run({ ASSETS: assetsFrom({}) }, request('https://vocdoni.io/', { method: 'HEAD' }))

    expect(response.status).toBe(302)
  })

  it('serves the shell through ASSETS when the root branch throws', async () => {
    const req = request('https://vocdoni.io/')
    vi.spyOn(req.headers, 'get').mockImplementation(() => {
      throw new Error('broken headers')
    })
    const assets = assetsFrom({ '/': { status: 200, body: 'shell' } })

    const response = await run({ ASSETS: assets }, req)

    expect(response.status).toBe(200)
    expect(assets.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('markdown negotiation', () => {
  const markdownTwin = {
    '/en/developers/docs/intro.md': {
      status: 200,
      headers: {
        'content-type': 'text/plain',
        vary: 'Accept-Encoding',
        'content-encoding': 'gzip',
        'content-length': '999',
      },
      body: '# Intro',
    },
  }

  it('serves the markdown twin to a client that asks for it', async () => {
    const assets = assetsFrom({ ...markdownTwin, '/en/developers/docs/intro': { status: 200, body: '<html>' } })

    const response = await run(
      { ASSETS: assets },
      request('https://vocdoni.io/en/developers/docs/intro', { headers: { accept: 'text/markdown' } })
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(response.headers.get('vary')).toBe('Accept-Encoding, Accept')
    expect(response.headers.has('content-encoding')).toBe(false)
    expect(response.headers.has('content-length')).toBe(false)
    expect(await response.text()).toBe('# Intro')
  })

  it("keeps the twin's own link and x-robots-tag headers", async () => {
    const assets = assetsFrom({
      '/en/developers/docs/intro.md': {
        status: 200,
        headers: { 'content-type': 'text/plain', link: '</llms.txt>; rel="alternate"', 'x-robots-tag': 'noindex' },
        body: '# Intro',
      },
      '/en/developers/docs/intro': { status: 200, body: '<html>' },
    })

    const response = await run(
      { ASSETS: assets },
      request('https://vocdoni.io/en/developers/docs/intro', { headers: { accept: 'text/markdown' } })
    )

    expect(response.headers.get('link')).toBe('</llms.txt>; rel="alternate"')
    expect(response.headers.get('x-robots-tag')).toBe('noindex')
  })

  it('falls through to the HTML when the twin is missing', async () => {
    const assets = assetsFrom({ '/en/developers/docs/intro': { status: 200, body: '<html>' } })

    const response = await run(
      { ASSETS: assets },
      request('https://vocdoni.io/en/developers/docs/intro', { headers: { accept: 'text/markdown' } })
    )

    expect(await response.text()).toBe('<html>')
  })

  it('serves the HTML to a browser without fetching the twin', async () => {
    const assets = assetsFrom({ ...markdownTwin, '/en/developers/docs/intro': { status: 200, body: '<html>' } })
    const accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'

    const response = await run(
      { ASSETS: assets },
      request('https://vocdoni.io/en/developers/docs/intro', { headers: { accept } })
    )

    expect(await response.text()).toBe('<html>')
    expect(assets.fetch).toHaveBeenCalledTimes(1)
  })

  it('serves HTML to a HEAD request that asks for markdown', async () => {
    const assets = assetsFrom({ ...markdownTwin, '/en/developers/docs/intro': { status: 200, body: '<html>' } })

    const response = await run(
      { ASSETS: assets },
      request('https://vocdoni.io/en/developers/docs/intro', { method: 'HEAD', headers: { accept: 'text/markdown' } })
    )

    expect(response.headers.get('content-type')).not.toBe('text/markdown; charset=utf-8')
    expect(assets.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('assets', () => {
  it('turns a 307 into a 301 keeping the Location and the other headers', async () => {
    const assets = assetsFrom({
      '/en': {
        status: 307,
        headers: { location: '/en/', 'content-security-policy': "default-src 'self'", 'x-frame-options': 'DENY' },
      },
    })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/en?utm=1'))

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('/en/')
    expect(response.headers.get('content-security-policy')).toBe("default-src 'self'")
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000')
    expect(await response.text()).toBe('')
  })

  it('redirects an uppercase path to its lowercase form in one hop, keeping the trailing slash and the query', async () => {
    const assets = assetsFrom({ '/en/pricing/': { status: 200, body: 'ok' } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/EN/Pricing/?x=1'))

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://vocdoni.io/en/pricing/?x=1')
    expect(assets.fetch).toHaveBeenCalledTimes(2)
  })

  it('answers one 301 to the slash form when the lowercase path is a 307', async () => {
    const assets = assetsFrom({ '/en': { status: 307, headers: { location: '/en/' } } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/EN?utm=1'))

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://vocdoni.io/en/?utm=1')
  })

  it('reads the lowercase lookup without following its redirect', async () => {
    const assets = assetsFrom({ '/en': { status: 307, headers: { location: '/en/' } } })

    await run({ ASSETS: assets }, request('https://vocdoni.io/EN'))

    expect((assets.fetch.mock.calls[1][0] as Request).redirect).toBe('manual')
  })

  it('does not retry a missing path whose only capitals are percent escapes', async () => {
    const assets = assetsFrom({})

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/ca/participaci%C3%B3'))

    expect(response.status).toBe(404)
    expect(assets.fetch).toHaveBeenCalledTimes(1)
  })

  it('lowercases the letters around a percent escape but keeps the escape', async () => {
    const assets = assetsFrom({ '/ca/participaci%C3%B3': { status: 200, body: 'ok' } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/CA/participaci%C3%B3'))

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://vocdoni.io/ca/participaci%C3%B3')
  })

  it('does not follow a 307 from the lookup that would leave the site', async () => {
    const assets = assetsFrom({ '//evil.com/': { status: 307, headers: { location: '//evil.com/' } } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io//EVIL.com/'))

    expect(response.status).toBe(404)
    expect(response.headers.get('location')).toBeNull()
  })

  it('never redirects a path to the path that was requested', async () => {
    const assets = assetsFrom({ '/en/x': { status: 307, headers: { location: '/EN/X' } } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/EN/X'))

    expect(response.status).toBe(404)
  })

  it('redirects an uppercase path that resolves to a 307', async () => {
    const assets = assetsFrom({ '/en/': { status: 307, headers: { location: '/en/' } } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/EN/'))

    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://vocdoni.io/en/')
  })

  it('does not carry the 404 page ETag onto the redirect', async () => {
    const assets = assetsFrom({
      '/EN/Pricing/': { status: 404, headers: { etag: '"not-found"', 'content-type': 'text/html' } },
      '/en/pricing/': { status: 200, body: 'ok' },
    })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/EN/Pricing/'))

    expect(response.status).toBe(301)
    expect(response.headers.has('etag')).toBe(false)
    expect(response.headers.has('content-type')).toBe(false)
  })

  it('returns the 404 when the lowercase path does not exist either', async () => {
    const assets = assetsFrom({})

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/NOPE/'))

    expect(response.status).toBe(404)
  })

  it('never redirects an uppercase path off the site', async () => {
    const assets = assetsFrom({ '//evil.com/': { status: 200 } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io//EVIL.com/'))

    expect(response.status).toBe(301)
    expect(new URL(response.headers.get('location') ?? '', 'https://vocdoni.io/').host).toBe('vocdoni.io')
  })

  it('passes other responses through untouched', async () => {
    const assets = assetsFrom({ '/en/': { status: 200, body: 'page' } })

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/en/'))

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('page')
  })

  it('falls back to the shell when the main branch throws', async () => {
    const assets = {
      fetch: vi
        .fn()
        .mockRejectedValueOnce(new Error('asset binding down'))
        .mockResolvedValueOnce(new Response('shell', { status: 200 })),
    }

    const response = await run({ ASSETS: assets }, request('https://vocdoni.io/en/'))

    expect(await response.text()).toBe('shell')
    expect(assets.fetch).toHaveBeenCalledTimes(2)
  })
})
