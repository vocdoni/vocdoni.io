import { ArrowRight } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Link } from '@/components/Link'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAppAuthUrl } from '@/hooks/useAppAuthUrl'
import { AnalyticsEvents, trackAnalyticsEvent } from '@/lib/analytics'
import {
  MAJORITY_EXAMPLE,
  evaluateMajority,
  majorityExampleFigures,
  type MajorityBase,
  type MajorityField,
  type MajorityInput,
  type MajorityRule,
  type QualifiedFraction,
} from '@/lib/majority'

// The worked example of the quick answer: the same vote the calculator opens with.
const FIGURES = majorityExampleFigures()

const WHOLE_NUMBER = /^\d{1,10}$/
const DECIMAL_NUMBER = /^\d{1,3}([.,]\d{1,4})?$/

// Malformed text becomes NaN, which the pure helper reports as invalid. Optional counts read empty as 0
// and the optional membership as not given.
const parseWhole = (text: string) => (WHOLE_NUMBER.test(text.trim()) ? Number(text.trim()) : Number.NaN)
const parseOptionalCount = (text: string) => (text.trim() === '' ? 0 : parseWhole(text))
const parseMembers = (text: string) => (text.trim() === '' ? undefined : parseWhole(text))
const parseDecimal = (text: string) =>
  DECIMAL_NUMBER.test(text.trim()) ? Number(text.trim().replace(',', '.')) : Number.NaN

const fieldClass = 'h-11 text-base aria-[invalid=true]:border-destructive md:text-base'

type CountField = Exclude<MajorityField, 'percent'>

export function MajorityCalculator() {
  const { t, i18n } = useTranslation()
  const appSignupUrl = useAppAuthUrl()
  const [rule, setRule] = useState<MajorityRule>('absolute')
  const [base, setBase] = useState<MajorityBase>('present')
  const [fraction, setFraction] = useState<QualifiedFraction>('two_thirds')
  const [percent, setPercent] = useState('70')
  const [counts, setCounts] = useState<Record<CountField, string>>({
    yes: String(MAJORITY_EXAMPLE.yes),
    no: String(MAJORITY_EXAMPLE.no),
    abstentions: String(MAJORITY_EXAMPLE.abstentions),
    blank: '0',
    members: String(MAJORITY_EXAMPLE.members),
  })
  const reported = useRef(false)

  const format = (value: number) => new Intl.NumberFormat(i18n.language).format(value)
  const figures = Object.fromEntries(Object.entries(FIGURES).map(([key, value]) => [key, format(value)]))

  // One event per page view, on the first edit: the defaults a visitor lands with are not usage.
  const edit = () => {
    if (reported.current) return
    reported.current = true
    trackAnalyticsEvent({ name: AnalyticsEvents.ToolUsed, props: { tool: 'majority_calculator' } })
  }
  const setCount = (key: CountField) => (value: string) => {
    edit()
    setCounts((current) => ({ ...current, [key]: value }))
  }

  const yesCount = parseWhole(counts.yes)
  const result = evaluateMajority({
    rule,
    base,
    fraction,
    percent: parseDecimal(percent),
    yes: yesCount,
    no: parseWhole(counts.no),
    abstentions: parseOptionalCount(counts.abstentions),
    blank: parseOptionalCount(counts.blank),
    members: parseMembers(counts.members),
  })

  const countError = t('learn.majority_calculator.error_count', 'Enter a whole number of votes, 0 or more.')
  const messages: Record<MajorityField, string> = {
    yes: countError,
    no: countError,
    abstentions: countError,
    blank: countError,
    members: t(
      'learn.majority_calculator.error_members',
      'Enter the members entitled to vote: a whole number, at least the total of votes and abstentions.'
    ),
    percent: t('learn.majority_calculator.error_percent', 'Enter a percentage above 50 and up to 100.'),
  }
  const errors = new Set(result.errors)

  const ruleLabels: Record<MajorityRule, string> = {
    simple: t('learn.majority_calculator.rule_simple', 'Simple majority (more for than against)'),
    absolute: t('learn.majority_calculator.rule_absolute', 'Absolute majority (more than half)'),
    qualified: t('learn.majority_calculator.rule_qualified', 'Qualified majority (two thirds and others)'),
  }
  const baseLabels: Record<MajorityBase, string> = {
    votes_cast: t('learn.majority_calculator.base_votes_cast', 'Votes cast, without abstentions'),
    present: t('learn.majority_calculator.base_present', 'Members present or voting, with abstentions'),
    members: t('learn.majority_calculator.base_members', 'All members entitled to vote'),
  }
  const fractionLabels: Record<QualifiedFraction, string> = {
    two_thirds: t('learn.majority_calculator.fraction_two_thirds', 'Two thirds (2/3)'),
    three_fifths: t('learn.majority_calculator.fraction_three_fifths', 'Three fifths (3/5)'),
    three_quarters: t('learn.majority_calculator.fraction_three_quarters', 'Three quarters (3/4)'),
    custom: t('learn.majority_calculator.fraction_custom', 'Another percentage'),
  }

  const exampleRow = (label: string, input: Pick<MajorityInput, 'rule' | 'base' | 'fraction'>) => ({
    label,
    outcome: evaluateMajority({ ...MAJORITY_EXAMPLE, ...input }),
  })
  const quickRows = [
    exampleRow(t('learn.majority_calculator.quick_row_simple', 'Simple majority'), { rule: 'simple' }),
    exampleRow(
      t(
        'learn.majority_calculator.quick_row_absolute_cast',
        'Absolute majority of the {{votes_cast}} votes cast',
        figures
      ),
      { rule: 'absolute', base: 'votes_cast' }
    ),
    exampleRow(
      t(
        'learn.majority_calculator.quick_row_absolute_present',
        'Absolute majority of the {{present}} present',
        figures
      ),
      { rule: 'absolute', base: 'present' }
    ),
    exampleRow(
      t(
        'learn.majority_calculator.quick_row_absolute_members',
        'Absolute majority of all {{members}} members',
        figures
      ),
      { rule: 'absolute', base: 'members' }
    ),
    exampleRow(
      t('learn.majority_calculator.quick_row_two_thirds_cast', 'Two thirds of the {{votes_cast}} votes cast', figures),
      { rule: 'qualified', base: 'votes_cast', fraction: 'two_thirds' }
    ),
  ]
  const passLabel = t('learn.majority_calculator.quick_passes', 'Passes')
  const failLabel = t('learn.majority_calculator.quick_fails', 'Fails')

  const definitions = [
    {
      term: t('learn.majority_calculator.quick_simple_term', 'Simple majority'),
      text: t(
        'learn.majority_calculator.quick_simple_text',
        'more votes in favor than against. Abstentions and blank votes do not count.'
      ),
    },
    {
      term: t('learn.majority_calculator.quick_absolute_term', 'Absolute majority'),
      text: t(
        'learn.majority_calculator.quick_absolute_text',
        'more than half of a stated base: the votes cast, the members present or all the members entitled to vote.'
      ),
    },
    {
      term: t('learn.majority_calculator.quick_qualified_term', 'Qualified majority or supermajority'),
      text: t(
        'learn.majority_calculator.quick_qualified_text',
        'a higher share of a base, usually two thirds, three fifths or three quarters.'
      ),
    },
  ]

  const field = (id: string, key: MajorityField, hasHint = false) => ({
    id,
    'aria-invalid': errors.has(key) ? true : undefined,
    'aria-describedby': errors.has(key) ? `${id}-error` : hasHint ? `${id}-hint` : undefined,
  })

  const fieldError = (id: string, key: MajorityField) =>
    errors.has(key) ? (
      <p id={`${id}-error`} className='text-destructive text-sm'>
        {messages[key]}
      </p>
    ) : null

  const countInput = (key: CountField, label: string, hint?: string) => {
    const id = `majority-${key}`
    return (
      <div className='space-y-2'>
        <Label htmlFor={id}>{label}</Label>
        <Input
          {...field(id, key, Boolean(hint))}
          className={fieldClass}
          type='text'
          inputMode='numeric'
          autoComplete='off'
          value={counts[key]}
          onChange={(event) => setCount(key)(event.target.value)}
        />
        {fieldError(id, key)}
        {hint && !errors.has(key) && (
          <p id={`${id}-hint`} className='text-muted-foreground text-sm'>
            {hint}
          </p>
        )}
      </div>
    )
  }

  const select = <T extends string>(
    id: string,
    label: string,
    value: T,
    labels: Record<T, string>,
    onChange: (value: T) => void
  ) => (
    <div className='space-y-2'>
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value}
        onValueChange={(next) => {
          edit()
          onChange(next as T)
        }}
      >
        <SelectTrigger id={id} className='h-11 w-full text-base'>
          <SelectValue>{labels[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(labels) as T[]).map((key) => (
            <SelectItem key={key} value={key} className='min-h-11 text-base'>
              {labels[key]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  const tied = result.valid && !result.passes && yesCount === parseWhole(counts.no)

  return (
    <div className='space-y-8'>
      <div className='space-y-4'>
        <h2 id='difference-between-simple-and-absolute-majority' className='scroll-mt-24 text-2xl sm:text-3xl'>
          {t(
            'learn.majority_calculator.quick_title',
            'What is the difference between a simple and an absolute majority?'
          )}
        </h2>
        <ul className='text-muted-foreground space-y-2 text-base leading-7'>
          {definitions.map((item) => (
            <li key={item.term}>
              <strong className='text-foreground font-semibold'>{item.term}</strong>
              {t('learn.majority_calculator.quick_separator', ': ')}
              {item.text}
            </li>
          ))}
        </ul>
        <p className='text-muted-foreground text-base leading-7'>
          {t(
            'learn.majority_calculator.quick_example',
            'Example: {{members}} members, {{present}} present, {{yes}} votes in favor, {{no}} against and {{abstentions}} abstentions. The same vote passes or fails depending on the rule.',
            figures
          )}
        </p>
        <Table className='text-base'>
          <TableHeader>
            <TableRow>
              <TableHead>{t('learn.majority_calculator.quick_table_rule', 'Rule')}</TableHead>
              <TableHead className='text-right'>
                {t('learn.majority_calculator.quick_table_required', 'Votes in favor needed')}
              </TableHead>
              <TableHead className='text-right'>
                {t('learn.majority_calculator.quick_table_result', 'With {{yes}} in favor', figures)}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quickRows.map((row) => (
              <TableRow key={row.label}>
                <TableCell className='font-medium whitespace-normal'>{row.label}</TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>
                  {format(row.outcome.required ?? 0)}
                </TableCell>
                <TableCell className={row.outcome.passes ? 'text-success text-right' : 'text-right'}>
                  {row.outcome.passes ? passLabel : failLabel}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className='text-muted-foreground text-sm'>
          {t(
            'learn.majority_calculator.quick_note',
            'A simple majority and an absolute majority of the votes cast always agree unless blank votes count as cast: {{simple_required}} is one more than the {{no}} against, and {{absolute_cast}} is more than half of {{votes_cast}}.',
            figures
          )}
        </p>
      </div>

      <Card className='bg-muted/40'>
        <CardContent className='space-y-6 p-6 sm:p-8'>
          <div className='space-y-1'>
            <h2 id='majority-calculator' className='scroll-mt-24 text-xl font-semibold sm:text-2xl'>
              {t('learn.majority_calculator.title', 'Majority and two-thirds vote calculator: does the motion pass?')}
            </h2>
            <p className='text-muted-foreground text-sm'>
              {t(
                'learn.majority_calculator.subtitle',
                'Choose the rule your bylaws use, enter the votes and see whether the motion passes.'
              )}
            </p>
          </div>

          <div className='grid gap-5 sm:grid-cols-2'>
            {select(
              'majority-rule',
              t('learn.majority_calculator.rule_label', 'Majority rule'),
              rule,
              ruleLabels,
              setRule
            )}
            {rule !== 'simple' &&
              select(
                'majority-base',
                t('learn.majority_calculator.base_label', 'Counted against'),
                base,
                baseLabels,
                setBase
              )}
            {rule === 'qualified' &&
              select(
                'majority-fraction',
                t('learn.majority_calculator.fraction_label', 'Share required'),
                fraction,
                fractionLabels,
                setFraction
              )}
            {rule === 'qualified' && fraction === 'custom' && (
              <div className='space-y-2'>
                <Label htmlFor='majority-percent'>
                  {t('learn.majority_calculator.percent_label', 'Percentage required')}
                </Label>
                <Input
                  {...field('majority-percent', 'percent')}
                  className={fieldClass}
                  type='text'
                  inputMode='decimal'
                  autoComplete='off'
                  value={percent}
                  onChange={(event) => {
                    edit()
                    setPercent(event.target.value)
                  }}
                />
                {fieldError('majority-percent', 'percent')}
              </div>
            )}
            {countInput('yes', t('learn.majority_calculator.yes_label', 'Votes in favor'))}
            {countInput('no', t('learn.majority_calculator.no_label', 'Votes against'))}
            {countInput('abstentions', t('learn.majority_calculator.abstentions_label', 'Abstentions'))}
            {countInput(
              'blank',
              t('learn.majority_calculator.blank_label', 'Blank votes'),
              t(
                'learn.majority_calculator.blank_hint',
                'Only if your rules count them as cast. Otherwise add them to abstentions.'
              )
            )}
            {countInput(
              'members',
              t('learn.majority_calculator.members_label', 'Members entitled to vote'),
              t('learn.majority_calculator.members_hint', 'Needed only to count against all members.')
            )}
          </div>

          <div
            className='border-border bg-background space-y-1 rounded-md border p-4'
            role='status'
            aria-live='polite'
            aria-atomic='true'
          >
            {result.valid ? (
              <>
                <p className={result.passes ? 'text-success text-lg font-semibold' : 'text-lg font-semibold'}>
                  {result.passes
                    ? t('learn.majority_calculator.result_passes', 'The motion passes.')
                    : t('learn.majority_calculator.result_fails', 'The motion does not pass.')}
                </p>
                <p className='text-sm'>
                  {t(
                    'learn.majority_calculator.result_detail',
                    'Votes in favor needed: {{required}}. Votes in favor: {{yes}}.',
                    { required: format(result.required), yes: format(yesCount) }
                  )}{' '}
                  {result.margin > 0
                    ? t('learn.majority_calculator.result_spare', '{{margin}} votes above the minimum.', {
                        count: result.margin === 1 ? 1 : 2,
                        margin: format(result.margin),
                      })
                    : result.margin === 0
                      ? t('learn.majority_calculator.result_exact', 'Exactly the votes needed.')
                      : t('learn.majority_calculator.result_short', '{{short}} votes short.', {
                          count: result.margin === -1 ? 1 : 2,
                          short: format(-result.margin),
                        })}
                </p>
                {tied && (
                  <p className='text-muted-foreground text-sm'>
                    {t(
                      'learn.majority_calculator.result_tie',
                      'A tie is not a majority: the motion fails unless your rules give someone a casting vote.'
                    )}
                  </p>
                )}
              </>
            ) : (
              <p className='text-destructive text-sm'>
                {t('learn.majority_calculator.result_invalid', 'Check the highlighted fields to see the result.')}
              </p>
            )}
          </div>

          <div className='border-border space-y-4 border-t pt-6'>
            <p className='text-base font-medium'>
              {result.valid
                ? t(
                    'learn.majority_calculator.cta_text',
                    'This motion needs {{required}} votes in favor. Create the vote with Vocdoni and the result is counted for you.',
                    { count: result.required === 1 ? 1 : 2, required: format(result.required) }
                  )
                : t(
                    'learn.majority_calculator.cta_fallback',
                    'Create the vote with Vocdoni and the result is counted for you.'
                  )}
            </p>
            <Button variant='dark' size='lg' className='group text-base has-[>svg]:px-6' asChild>
              <Link href={appSignupUrl} variant='inlineIcon' ctaId='majority_calculator_create_vote'>
                {t('learn.majority_calculator.cta_button', 'Create your secure vote now')}
                <ArrowRight
                  className='h-5 w-5 transition-transform duration-200 group-hover:translate-x-0.5'
                  aria-hidden='true'
                />
              </Link>
            </Button>
            <p className='text-muted-foreground text-sm'>
              {t(
                'learn.majority_calculator.disclaimer',
                'This tool applies the rule you choose. Your bylaws and local law decide the majority and what counts as a vote, and this is not legal advice.'
              )}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default MajorityCalculator
