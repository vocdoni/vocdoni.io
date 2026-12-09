import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { usePriceList } from '@/components/app/pricing/usePriceList'
import { Container } from '@/components/Container'
import { Section } from '@/components/Section'
import { SectionHeader } from '@/components/SectionHeader'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { QUOTE_REQUIRED_ABOVE } from '@/lib/pricing/constants'
import { formatCurrency, formatPeople, formatRate } from '@/lib/pricing/format'
import type { PriceListRow } from '@/lib/pricing/price-list'

interface PriceListProps {
  priceList: PriceListRow[]
  locale: string
}

/** Server-rendered price table: one row per sample size, plus a final on-request row. */
export default function PriceList({ priceList, locale }: PriceListProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const rows = usePriceList(priceList)

  return (
    <Section className='bg-background'>
      <Container>
        <SectionHeader
          size='section'
          align='left'
          headingLevel='h2'
          titleId={headingId}
          eyebrow={t('pricing.eyebrow', 'Pricing')}
          title={t('pricing.price_list.heading', 'Published prices')}
          lede={t(
            'pricing.price_list.lede',
            'Prices at a few example sizes. For any other number, use the calculator above.'
          )}
        />

        <div className='mt-8 overflow-hidden rounded-lg border border-border'>
          <Table aria-labelledby={headingId}>
            <TableHeader>
              <TableRow>
                <TableHead scope='col'>{t('pricing.price_list.col_people', 'People who can vote')}</TableHead>
                <TableHead scope='col' className='text-right'>
                  {t('pricing.price_list.col_total', 'Price per vote')}
                </TableHead>
                <TableHead scope='col' className='text-right'>
                  {t('pricing.price_list.col_per_person', 'Per person')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const people = formatPeople(row.voters, locale)
                return (
                  <TableRow key={row.voters}>
                    <TableCell className='tabular-nums'>
                      {row.isFree
                        ? t('pricing.price_list.row_free', 'Up to {{people}} people', { people })
                        : t('pricing.price_list.row_people', '{{people}} people', { people })}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {row.isFree
                        ? t('pricing.panel.free', 'Free')
                        : !row.priceAvailable
                          ? t('pricing.panel.on_request', 'On request')
                          : formatCurrency(row.voterPriceCents, locale)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums text-muted-foreground'>
                      {row.isFree
                        ? t('pricing.panel.free', 'Free')
                        : !row.priceAvailable
                          ? t('pricing.panel.on_request', 'On request')
                          : formatRate(row.perPersonHundredthsOfCent, locale)}
                    </TableCell>
                  </TableRow>
                )
              })}
              {/* Static on-request row for counts above the quote threshold */}
              <TableRow>
                <TableCell className='text-muted-foreground'>
                  {t('pricing.price_list.row_above', 'More than {{limit}} people', {
                    limit: formatPeople(QUOTE_REQUIRED_ABOVE, locale),
                  })}
                </TableCell>
                <TableCell className='text-right text-muted-foreground'>
                  {t('pricing.panel.on_request', 'On request')}
                </TableCell>
                <TableCell className='text-right text-muted-foreground'>
                  {t('pricing.panel.on_request', 'On request')}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Container>
    </Section>
  )
}
