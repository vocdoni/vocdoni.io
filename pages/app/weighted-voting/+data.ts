import { fetchPricing } from '@/lib/pricing/api'
import { BUILD_RETRY_DELAYS_MS } from '@/lib/pricing/price-list'
import { PRICE_EXAMPLE_VOTERS, priceExampleFromQuote, type PriceExample } from '@/lib/weighted-voting'

export type WeightedVotingPageData = { priceExample: PriceExample | null }

async function fetchPriceExample(): Promise<PriceExample | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const quote = await fetchPricing(PRICE_EXAMPLE_VOTERS, { certificate: true })
      return priceExampleFromQuote(PRICE_EXAMPLE_VOTERS, quote)
    } catch (error) {
      const delay = BUILD_RETRY_DELAYS_MS[attempt]
      if (delay === undefined) throw error
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

// Shared by the 11 locale prerenders of one build, so the price is asked for once. Without it the page
// still renders, only without the example figure.
let fetchOnce: Promise<PriceExample | null> | undefined

function loadPriceExample(): Promise<PriceExample | null> {
  if (!fetchOnce) {
    fetchOnce = fetchPriceExample().catch((error: unknown) => {
      console.warn(
        `weighted voting: price example from ${SAAS_URL} failed: ${error instanceof Error ? error.message : String(error)}`
      )
      if (import.meta.env.DEV) fetchOnce = undefined
      return null
    })
  }
  return fetchOnce
}

export default async function data(): Promise<WeightedVotingPageData> {
  return { priceExample: await loadPriceExample() }
}
