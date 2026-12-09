import { fetchPricing, type PricingQuote } from '@/lib/pricing/api'
import { estimateFromQuote } from '@/lib/pricing/compute'
import { PRICE_LIST_SIZES } from '@/lib/pricing/ladder'

export type PriceListRow = {
  voters: number
  voterPriceCents: number
  perPersonHundredthsOfCent: number
  isFree: boolean
  priceAvailable: boolean
}

/** Waits before each retry of a failed price request during the build. */
export const BUILD_RETRY_DELAYS_MS = [1_000, 3_000]

const rowFromQuote = (voters: number, quote: PricingQuote): PriceListRow => {
  const estimate = estimateFromQuote(voters, quote)
  return {
    voters,
    voterPriceCents: estimate.voterPriceCents,
    perPersonHundredthsOfCent: estimate.perPersonHundredthsOfCent,
    isFree: estimate.zone === 'free',
    priceAvailable: estimate.priceAvailable,
  }
}

/** One size, with one attempt plus one retry per delay. A caller's abort stops the retries. */
async function fetchRow(voters: number, signal: AbortSignal | undefined, retryDelaysMs: readonly number[]) {
  for (let attempt = 0; ; attempt++) {
    try {
      return rowFromQuote(voters, await fetchPricing(voters, {}, signal))
    } catch (error) {
      const delay = retryDelaysMs[attempt]
      if (signal?.aborted || delay === undefined) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`${voters} people: ${message}`)
      }
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

/** Prices every sample size of the published price list. Rejects as soon as one size cannot be priced. */
export function fetchPriceList({
  signal,
  retryDelaysMs = [],
}: { signal?: AbortSignal; retryDelaysMs?: readonly number[] } = {}): Promise<PriceListRow[]> {
  return Promise.all(PRICE_LIST_SIZES.map((voters) => fetchRow(voters, signal, retryDelaysMs)))
}
