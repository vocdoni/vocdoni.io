import { useTranslation } from 'react-i18next'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { majorityQuickTable } from '@/lib/majority'

const ROWS = majorityQuickTable()

/** How many votes in favor each rule needs for common base sizes, rendered after the guide's absolute majority section. */
export function MajorityQuickTable() {
  const { t, i18n } = useTranslation()
  const format = (value: number) => new Intl.NumberFormat(i18n.language).format(value)

  return (
    <div className='space-y-4'>
      <h2 id='majority-quick-table' className='scroll-mt-24 text-2xl sm:text-3xl'>
        {t('learn.majority_quick_table.title', 'How many votes is a majority? Quick table')}
      </h2>
      <p className='text-muted-foreground text-base leading-8'>
        {t(
          'learn.majority_quick_table.intro',
          'Votes in favor needed out of each base: the votes cast, the members present or all the members, whichever your rules name. Fractions are rounded up to a whole vote.'
        )}
      </p>
      <Table className='text-base'>
        <TableHeader>
          <TableRow>
            <TableHead>{t('learn.majority_quick_table.base', 'Base')}</TableHead>
            <TableHead className='text-right'>
              {t('learn.majority_quick_table.absolute', 'Absolute majority')}
            </TableHead>
            <TableHead className='text-right'>{t('learn.majority_quick_table.three_fifths', 'Three fifths')}</TableHead>
            <TableHead className='text-right'>{t('learn.majority_quick_table.two_thirds', 'Two thirds')}</TableHead>
            <TableHead className='text-right'>
              {t('learn.majority_quick_table.three_quarters', 'Three quarters')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ROWS.map((row) => (
            <TableRow key={row.base}>
              <TableCell className='font-medium tabular-nums'>{format(row.base)}</TableCell>
              <TableCell className='text-right tabular-nums'>{format(row.absolute)}</TableCell>
              <TableCell className='text-right tabular-nums'>{format(row.three_fifths)}</TableCell>
              <TableCell className='text-right tabular-nums'>{format(row.two_thirds)}</TableCell>
              <TableCell className='text-right tabular-nums'>{format(row.three_quarters)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export default MajorityQuickTable
