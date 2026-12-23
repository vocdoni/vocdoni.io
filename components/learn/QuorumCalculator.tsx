import { ArrowRight } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Link } from '@/components/Link'
import { TextWithLinks } from '@/components/TextWithLinks'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAppAuthUrl } from '@/hooks/useAppAuthUrl'
import { AnalyticsEvents, trackAnalyticsEvent } from '@/lib/analytics'
import { quorumExampleFigures, quorumRequired, quorumStatus, type QuorumField, type QuorumRule } from '@/lib/quorum'

// The worked example of the quick answer: the same numbers the calculator opens with.
const EXAMPLE = quorumExampleFigures()

const WHOLE_NUMBER = /^\d{1,10}$/
const DECIMAL_NUMBER = /^\d{1,3}([.,]\d{1,4})?$/

// Empty or malformed text becomes NaN, which the pure helpers report as invalid.
const parseWhole = (text: string) => (WHOLE_NUMBER.test(text.trim()) ? Number(text.trim()) : Number.NaN)
const parseDecimal = (text: string) =>
  DECIMAL_NUMBER.test(text.trim()) ? Number(text.trim().replace(',', '.')) : Number.NaN

const fieldClass = 'h-11 text-base aria-[invalid=true]:border-destructive md:text-base'

export function QuorumCalculator() {
  const { t, i18n } = useTranslation()
  const appSignupUrl = useAppAuthUrl()
  const [eligible, setEligible] = useState(String(EXAMPLE.eligible))
  const [rule, setRule] = useState<QuorumRule>('majority')
  const [percent, setPercent] = useState('50')
  const [fixed, setFixed] = useState('30')
  const [present, setPresent] = useState('58')
  const reported = useRef(false)

  const format = (value: number) => new Intl.NumberFormat(i18n.language).format(value)

  // One event per page view, on the first edit: the defaults a visitor lands with are not usage.
  const edit = (setter: (value: string) => void) => (value: string) => {
    if (!reported.current) {
      reported.current = true
      trackAnalyticsEvent({ name: AnalyticsEvents.ToolUsed, props: { tool: 'quorum_calculator' } })
    }
    setter(value)
  }

  const eligibleCount = parseWhole(eligible)
  const presentCount = parseWhole(present)
  const requirement = quorumRequired({
    eligible: eligibleCount,
    rule,
    percent: parseDecimal(percent),
    fixed: parseWhole(fixed),
  })
  const status = requirement.valid ? quorumStatus(requirement.required, presentCount, eligibleCount) : null

  const errors: Partial<Record<QuorumField, string>> = {}
  const messages: Record<QuorumField, string> = {
    eligible: t('learn.quorum_calculator.error_eligible', 'Enter a whole number of eligible members, 1 or more.'),
    percent: t('learn.quorum_calculator.error_percent', 'Enter a percentage between 1 and 100.'),
    fixed: t('learn.quorum_calculator.error_fixed', 'Enter a whole number of members, 1 or more.'),
    present: t(
      'learn.quorum_calculator.error_present',
      'Enter a whole number from 0 up to the number of eligible members.'
    ),
  }
  for (const field of requirement.errors) errors[field] = messages[field]
  if (requirement.valid && status && !status.valid) errors.present = messages.present

  const ruleLabels: Record<QuorumRule, string> = {
    majority: t('learn.quorum_calculator.rule_majority', 'More than half (50% + 1)'),
    percent: t('learn.quorum_calculator.rule_percent', 'A percentage'),
    fixed: t('learn.quorum_calculator.rule_fixed', 'A fixed number'),
  }

  const quickRows = [
    {
      rule: t('learn.quorum_calculator.quick_row_majority', 'More than half'),
      formula: t(
        'learn.quorum_calculator.quick_row_majority_formula',
        'Half of the eligible members, rounded down, plus one'
      ),
      result: EXAMPLE.majority,
    },
    {
      rule: t('learn.quorum_calculator.quick_row_half', 'At least half'),
      formula: t('learn.quorum_calculator.quick_row_half_formula', 'Eligible members divided by 2, rounded up'),
      result: EXAMPLE.half,
    },
    {
      rule: t('learn.quorum_calculator.quick_row_third', 'One third'),
      formula: t('learn.quorum_calculator.quick_row_third_formula', 'Eligible members divided by 3, rounded up'),
      result: EXAMPLE.third,
    },
    {
      rule: t('learn.quorum_calculator.quick_row_quarter', 'One quarter'),
      formula: t('learn.quorum_calculator.quick_row_quarter_formula', 'Eligible members divided by 4, rounded up'),
      result: EXAMPLE.quarter,
    },
    {
      rule: t('learn.quorum_calculator.quick_row_fifth', 'One fifth'),
      formula: t('learn.quorum_calculator.quick_row_fifth_formula', 'Eligible members divided by 5, rounded up'),
      result: EXAMPLE.fifth,
    },
  ]

  const field = (id: string, key: QuorumField) => ({
    id,
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `${id}-error` : undefined,
  })

  const fieldError = (id: string, key: QuorumField) =>
    errors[key] ? (
      <p id={`${id}-error`} className='text-destructive text-sm'>
        {errors[key]}
      </p>
    ) : null

  return (
    <div className='space-y-8'>
      <div className='space-y-4'>
        <h2 id='what-percentage-is-a-quorum' className='scroll-mt-24 text-2xl sm:text-3xl'>
          {t('learn.quorum_calculator.quick_title', 'What percentage is a quorum?')}
        </h2>
        <p className='text-muted-foreground text-base leading-7'>
          <TextWithLinks
            text={t(
              'learn.quorum_calculator.quick_answer',
              'There is no single percentage: your bylaws set it. It is often half or more than half of the eligible members, and a third, a quarter or 10% in large memberships. Where the bylaws say nothing, the law may set a default. In the UK, a company with more than one member needs two people at a general meeting ([Companies Act 2006, section 318](https://www.legislation.gov.uk/ukpga/2006/46/section/318)). In the US it depends on the state: in Vermont, a nonprofit needs members holding 10% of the votes to be present or represented ([11B V.S.A. § 7.22](https://legislature.vermont.gov/statutes/section/11B/007/00007.22)).'
            )}
          />
        </p>
        <Table className='text-base'>
          <TableHeader>
            <TableRow>
              <TableHead>{t('learn.quorum_calculator.quick_table_rule', 'Rule')}</TableHead>
              <TableHead>{t('learn.quorum_calculator.quick_table_formula', 'Formula')}</TableHead>
              <TableHead className='text-right'>
                {t('learn.quorum_calculator.quick_table_result', 'With {{eligible}} eligible members', {
                  eligible: format(EXAMPLE.eligible),
                })}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quickRows.map((row) => (
              <TableRow key={row.rule}>
                <TableCell className='font-medium'>{row.rule}</TableCell>
                <TableCell className='text-muted-foreground'>{row.formula}</TableCell>
                <TableCell className='text-right font-semibold tabular-nums'>{format(row.result)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className='text-muted-foreground text-base leading-7'>
          {t(
            'learn.quorum_calculator.quick_fixed',
            'Some bylaws use a fixed number instead, for example {{required}} members, whatever the size of the membership.',
            { required: format(EXAMPLE.fixed) }
          )}
        </p>
      </div>

      <Card className='bg-muted/40'>
        <CardContent className='space-y-6 p-6 sm:p-8'>
          <div className='space-y-1'>
            <h2 id='quorum-calculator' className='scroll-mt-24 text-xl font-semibold sm:text-2xl'>
              {t('learn.quorum_calculator.title', 'Quorum calculator: how many members do you need?')}
            </h2>
            <p className='text-muted-foreground text-sm'>
              {t('learn.quorum_calculator.subtitle', 'Enter your numbers to see how many members you need.')}
            </p>
          </div>

          <div className='grid gap-5 sm:grid-cols-2'>
            <div className='space-y-2'>
              <Label htmlFor='quorum-eligible'>{t('learn.quorum_calculator.eligible_label', 'Eligible members')}</Label>
              <Input
                {...field('quorum-eligible', 'eligible')}
                className={fieldClass}
                type='text'
                inputMode='numeric'
                autoComplete='off'
                value={eligible}
                onChange={(event) => edit(setEligible)(event.target.value)}
              />
              {fieldError('quorum-eligible', 'eligible')}
            </div>

            <div className='space-y-2'>
              <Label htmlFor='quorum-rule'>{t('learn.quorum_calculator.rule_label', 'Quorum rule')}</Label>
              <Select value={rule} onValueChange={(value) => edit((v) => setRule(v as QuorumRule))(value)}>
                <SelectTrigger id='quorum-rule' className='h-11 text-base'>
                  <SelectValue>{ruleLabels[rule]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ruleLabels) as QuorumRule[]).map((key) => (
                    <SelectItem key={key} value={key} className='min-h-11 text-base'>
                      {ruleLabels[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {rule === 'percent' && (
              <div className='space-y-2'>
                <Label htmlFor='quorum-percent'>
                  {t('learn.quorum_calculator.percent_label', 'Percentage required')}
                </Label>
                <Input
                  {...field('quorum-percent', 'percent')}
                  className={fieldClass}
                  type='text'
                  inputMode='decimal'
                  autoComplete='off'
                  value={percent}
                  onChange={(event) => edit(setPercent)(event.target.value)}
                />
                {fieldError('quorum-percent', 'percent')}
              </div>
            )}

            {rule === 'fixed' && (
              <div className='space-y-2'>
                <Label htmlFor='quorum-fixed'>
                  {t('learn.quorum_calculator.fixed_label', 'Number of members required')}
                </Label>
                <Input
                  {...field('quorum-fixed', 'fixed')}
                  className={fieldClass}
                  type='text'
                  inputMode='numeric'
                  autoComplete='off'
                  value={fixed}
                  onChange={(event) => edit(setFixed)(event.target.value)}
                />
                {fieldError('quorum-fixed', 'fixed')}
              </div>
            )}

            <div className='space-y-2'>
              <Label htmlFor='quorum-present'>
                {t('learn.quorum_calculator.present_label', 'Members present or represented')}
              </Label>
              <Input
                {...field('quorum-present', 'present')}
                className={fieldClass}
                type='text'
                inputMode='numeric'
                autoComplete='off'
                value={present}
                onChange={(event) => edit(setPresent)(event.target.value)}
              />
              {fieldError('quorum-present', 'present')}
            </div>
          </div>

          <div
            className='border-border bg-background space-y-1 rounded-md border p-4'
            role='status'
            aria-live='polite'
            aria-atomic='true'
          >
            {requirement.valid ? (
              <>
                <p className='text-lg font-semibold'>
                  {t('learn.quorum_calculator.result_required', 'Quorum required: {{required}}', {
                    required: format(requirement.required),
                  })}
                </p>
                {status?.valid && !status.reachable && (
                  <p className='text-destructive text-sm'>
                    {t(
                      'learn.quorum_calculator.result_unreachable',
                      'This rule asks for more members than the eligible total of {{eligible}}, so quorum cannot be reached.',
                      { eligible: format(eligibleCount) }
                    )}
                  </p>
                )}
                {status?.valid && status.reachable && (
                  <p className='text-sm'>
                    {status.met ? (
                      <span className='text-success font-medium'>
                        {t(
                          'learn.quorum_calculator.result_met',
                          'Quorum reached. Present or represented: {{present}}.',
                          {
                            present: format(presentCount),
                          }
                        )}
                      </span>
                    ) : (
                      <span className='font-medium'>
                        {t(
                          'learn.quorum_calculator.result_missing',
                          'Quorum not reached. Members still needed: {{missing}}.',
                          { missing: format(status.missing) }
                        )}
                      </span>
                    )}
                  </p>
                )}
                {status && !status.valid && <p className='text-destructive text-sm'>{messages.present}</p>}
              </>
            ) : (
              <p className='text-destructive text-sm'>
                {t('learn.quorum_calculator.result_invalid', 'Check the highlighted fields to see the result.')}
              </p>
            )}
          </div>

          <div className='border-border space-y-4 border-t pt-6'>
            <p className='text-base font-medium'>
              {requirement.valid
                ? t(
                    'learn.quorum_calculator.cta_text',
                    'You need {{required}} members for quorum. Create the vote with Vocdoni and it is checked automatically.',
                    { count: requirement.required === 1 ? 1 : 2, required: format(requirement.required) }
                  )
                : t(
                    'learn.quorum_calculator.cta_fallback',
                    'Create the vote with Vocdoni and quorum is checked automatically.'
                  )}
            </p>
            <Button variant='dark' size='lg' className='group text-base has-[>svg]:px-6' asChild>
              <Link href={appSignupUrl} variant='inlineIcon' ctaId='quorum_calculator_create_vote'>
                {t('learn.quorum_calculator.cta_button', 'Create your vote for free')}
                <ArrowRight
                  className='h-5 w-5 transition-transform duration-200 group-hover:translate-x-0.5'
                  aria-hidden='true'
                />
              </Link>
            </Button>
            <p className='text-muted-foreground text-sm'>
              {t(
                'learn.quorum_calculator.disclaimer',
                'This tool applies the rule you enter. Your bylaws and local law decide the rule and who counts, and this is not legal advice.'
              )}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default QuorumCalculator
