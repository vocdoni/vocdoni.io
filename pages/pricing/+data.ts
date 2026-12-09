import { BUILD_RETRY_DELAYS_MS, fetchPriceList, type PriceListRow } from '@/lib/pricing/price-list'

export type PricingPageData = { priceList: PriceListRow[] } | null

function warnPriceList(message: string) {
  console.warn(message)
  // GitHub Actions turns this line into a warning annotation on the run.
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::warning title=Pricing price list::${message}`)
}

// Module-level promise: shared by all 11 locale prerenders in a single build run,
// so only one set of HTTP requests goes out per build.
let fetchOnce: Promise<PriceListRow[] | null> | undefined

function loadPriceList(): Promise<PriceListRow[] | null> {
  if (!fetchOnce) {
    fetchOnce = fetchPriceList({ retryDelaysMs: BUILD_RETRY_DELAYS_MS }).catch((error: unknown) => {
      const message = `pricing: price list from ${SAAS_URL} failed: ${error instanceof Error ? error.message : String(error)}`
      if (process.env.PRICE_LIST_REQUIRED === 'true') throw new Error(message)
      warnPriceList(message)
      // Prerender keeps the failure for the other locales, so the warning is logged once; dev retries on the next page.
      if (import.meta.env.DEV) fetchOnce = undefined
      return null
    })
  }
  return fetchOnce
}

export default async function data(): Promise<PricingPageData> {
  const priceList = await loadPriceList()
  return priceList ? { priceList } : null
}
