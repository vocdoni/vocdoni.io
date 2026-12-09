import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PricingQuote } from '@/lib/pricing/api'

const freeQuote: PricingQuote = {
  lines: [{ kind: 'base', description: 'Base price', amountCents: 0 }],
  totalCents: 0,
  currency: 'eur',
  quoteRecommended: false,
  quoteRequired: false,
}

const pricedQuote = (amountCents: number): PricingQuote => ({
  lines: [{ kind: 'base', description: 'Base price', amountCents }],
  totalCents: amountCents,
  currency: 'eur',
  quoteRecommended: false,
  quoteRequired: false,
})

const quoteRequiredResponse: PricingQuote = {
  lines: [],
  totalCents: 0,
  currency: 'eur',
  quoteRecommended: true,
  quoteRequired: true,
}

const jsonOk = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

const quoteFor = (voters: number) => jsonOk(voters <= 25 ? freeQuote : pricedQuote(voters * 10))

/** Serves a quote for every size, except the sizes `fails` names, which get `failure` instead. */
const fetchWithFailures = (fails: (voters: number) => boolean, failure: () => Response) =>
  vi.fn(async (url: string) => {
    const voters = Number(new URL(url).searchParams.get('voters'))
    return fails(voters) ? failure() : quoteFor(voters)
  })

// Longest build-time wait: the 1 s and 3 s retry delays.
const RETRY_WAIT_MS = 4_000

// Reset module cache before each test so the module-level `fetchOnce` is cleared.
beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('PRICE_LIST_REQUIRED', '')
  vi.stubEnv('GITHUB_ACTIONS', '')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('+data: pricing page data hook', () => {
  it('returns priceList rows for all ladder edges on a successful fetch', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => quoteFor(Number(new URL(url).searchParams.get('voters'))))
    )

    const { default: data } = await import('@/pages/pricing/+data')
    const result = await data()

    expect(result).not.toBeNull()
    // 7 edges: 25, 100, 500, 1000, 5000, 15000, 50000
    expect(result!.priceList).toHaveLength(7)

    const row25 = result!.priceList.find((r) => r.voters === 25)
    expect(row25?.isFree).toBe(true)
    expect(row25?.voterPriceCents).toBe(0)
    expect(row25?.priceAvailable).toBe(true)

    const row100 = result!.priceList.find((r) => r.voters === 100)
    expect(row100?.isFree).toBe(false)
    expect(row100?.voterPriceCents).toBe(1000)
    expect(row100?.priceAvailable).toBe(true)
    expect(row100?.perPersonHundredthsOfCent).toBeGreaterThan(0)
  })

  it('marks a row as unavailable when the backend returns quoteRequired for that edge', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonOk(quoteRequiredResponse))
    )

    const { default: data } = await import('@/pages/pricing/+data')
    const result = await data()

    // quoteRequired is a valid backend response; the hook still returns rows
    expect(result).not.toBeNull()
    expect(result!.priceList).toHaveLength(7)
    result!.priceList.forEach((row) => {
      expect(row.priceAvailable).toBe(false)
      expect(row.isFree).toBe(false)
      expect(row.voterPriceCents).toBe(0)
    })
  })

  it('returns null and logs the real error when the backend is unreachable', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      })
    )
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const { default: data } = await import('@/pages/pricing/+data')
    const pending = data()
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)

    expect(await pending).toBeNull()
    expect(warnSpy).toHaveBeenCalledOnce()
    // The warning names the backend URL
    expect(warnSpy.mock.calls[0][0]).toContain('saas-api-dev.vocdoni.net')
    // And includes the error, not a guess at its cause
    expect(warnSpy.mock.calls[0][0]).toContain('Failed to fetch')
    expect(warnSpy.mock.calls[0][0]).not.toContain('unreachable')
  })

  it('shares one set of requests across multiple calls (memoisation)', async () => {
    const fetchMock = vi.fn(async (url: string) => quoteFor(Number(new URL(url).searchParams.get('voters'))))
    vi.stubGlobal('fetch', fetchMock)

    const { default: data } = await import('@/pages/pricing/+data')
    // Call data() three times, simulating three locale prerenders
    const [r1, r2, r3] = await Promise.all([data(), data(), data()])

    expect(r1).not.toBeNull()
    expect(r2).toStrictEqual(r1)
    expect(r3).toStrictEqual(r1)
    // Only 7 requests (one per edge), not 21
    expect(fetchMock).toHaveBeenCalledTimes(7)
  })

  it('retries a size that fails once, so the table still ships', async () => {
    vi.useFakeTimers()
    let failedOnce = false
    const fetchMock = fetchWithFailures(
      (voters) => voters === 100 && !failedOnce,
      () => {
        failedOnce = true
        return new Response('{}', { status: 500 })
      }
    )
    vi.stubGlobal('fetch', fetchMock)

    const { default: data } = await import('@/pages/pricing/+data')
    const pending = data()
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)
    const result = await pending

    expect(result?.priceList).toHaveLength(7)
    // 7 sizes, plus the one retry of 100
    expect(fetchMock).toHaveBeenCalledTimes(8)
  })

  it.each([
    ['an HTTP 500', () => new Response('{}', { status: 500 }), 'pricing API answered 500'],
    ['a body that is not a quote', () => jsonOk({ nope: true }), 'pricing API sent an unexpected response'],
  ])('returns null and names the size when one size fails with %s', async (_, failure, errorText) => {
    vi.useFakeTimers()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      fetchWithFailures((voters) => voters === 100, failure)
    )

    const { default: data } = await import('@/pages/pricing/+data')
    const pending = data()
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)

    expect(await pending).toBeNull()
    expect(warnSpy).toHaveBeenCalledOnce()
    expect(warnSpy.mock.calls[0][0]).toContain(errorText)
    expect(warnSpy.mock.calls[0][0]).toContain('100 people')
  })

  it('asks again on the next page after a failure outside production', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failing = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    vi.stubGlobal('fetch', failing)

    const { default: data } = await import('@/pages/pricing/+data')
    const first = data()
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)
    expect(await first).toBeNull()

    const working = vi.fn(async (url: string) => quoteFor(Number(new URL(url).searchParams.get('voters'))))
    vi.stubGlobal('fetch', working)
    const second = data()
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)

    expect((await second)?.priceList).toHaveLength(7)
    expect(working).toHaveBeenCalled()
  })

  it('rejects the build when PRICE_LIST_REQUIRED is set and a size cannot be priced', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PRICE_LIST_REQUIRED', 'true')
    vi.stubGlobal(
      'fetch',
      fetchWithFailures(
        (voters) => voters === 100,
        () => new Response('{}', { status: 500 })
      )
    )

    const { default: data } = await import('@/pages/pricing/+data')
    const pending = data()
    const outcome = expect(pending).rejects.toThrow('pricing API answered 500')
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)
    await outcome
  })

  it('prints a GitHub warning annotation on other CI builds', async () => {
    vi.useFakeTimers()
    vi.stubEnv('GITHUB_ACTIONS', 'true')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      fetchWithFailures(
        (voters) => voters === 100,
        () => new Response('{}', { status: 500 })
      )
    )

    const { default: data } = await import('@/pages/pricing/+data')
    const pending = data()
    await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS)

    expect(await pending).toBeNull()
    expect(logSpy).toHaveBeenCalledOnce()
    expect(String(logSpy.mock.calls[0][0])).toMatch(/^::warning /)
    expect(String(logSpy.mock.calls[0][0])).toContain('pricing API answered 500')
  })
})
