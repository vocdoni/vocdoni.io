import { useEffect, useState } from 'react'

import { fetchPriceList, type PriceListRow } from '@/lib/pricing/price-list'

/**
 * The prerendered rows, refreshed live after hydration so a price change shows without a rebuild.
 * A failed refresh keeps the prerendered rows.
 */
export function usePriceList(initial: PriceListRow[]): PriceListRow[] {
  const [rows, setRows] = useState(initial)

  useEffect(() => {
    const controller = new AbortController()
    fetchPriceList({ signal: controller.signal }).then(
      (fresh) => {
        if (!controller.signal.aborted) setRows(fresh)
      },
      () => {
        // Keep the prerendered rows; the table is still correct, only possibly older.
      }
    )
    return () => controller.abort()
  }, [])

  return rows
}
