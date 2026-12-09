// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { usePriceList } from '@/components/app/pricing/usePriceList'
import { PRICE_LIST_SIZES } from '@/lib/pricing/ladder'
import type { PriceListRow } from '@/lib/pricing/price-list'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** The rows as the page prerendered them: every price is stale. */
const prerendered: PriceListRow[] = PRICE_LIST_SIZES.map((voters) => ({
  voters,
  voterPriceCents: 1,
  perPersonHundredthsOfCent: 1,
  isFree: false,
  priceAvailable: true,
}))

const jsonOk = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

/** Every size costs 10 cents per person: 100 people come to 1000 cents. */
const liveFetch = vi.fn(async (url: string) => {
  const voters = Number(new URL(url).searchParams.get('voters'))
  return jsonOk({
    lines: [{ kind: 'base', description: 'Base price', amountCents: voters * 10 }],
    totalCents: voters * 10,
    currency: 'eur',
    quoteRecommended: false,
    quoteRequired: false,
  })
})

describe('usePriceList', () => {
  it('shows the prerendered rows first, then the live prices', async () => {
    vi.stubGlobal('fetch', liveFetch)
    const { result } = renderHook(() => usePriceList(prerendered))

    expect(result.current).toBe(prerendered)
    await waitFor(() => expect(result.current.find((row) => row.voters === 100)?.voterPriceCents).toBe(1000))
    expect(result.current).toHaveLength(PRICE_LIST_SIZES.length)
  })

  it('keeps the prerendered rows when the live refresh fails', async () => {
    const failing = vi.fn(async () => new Response('{}', { status: 503 }))
    vi.stubGlobal('fetch', failing)
    const { result } = renderHook(() => usePriceList(prerendered))

    await waitFor(() => expect(failing).toHaveBeenCalledTimes(PRICE_LIST_SIZES.length))
    await act(async () => {})
    expect(result.current).toBe(prerendered)
  })

  it('aborts the live refresh when the table unmounts', async () => {
    const signals: AbortSignal[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            signals.push(init.signal as AbortSignal)
            init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
          })
      )
    )
    const { unmount } = renderHook(() => usePriceList(prerendered))

    await waitFor(() => expect(signals).toHaveLength(PRICE_LIST_SIZES.length))
    unmount()
    expect(signals.every((signal) => signal.aborted)).toBe(true)
  })
})
