import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Link } from '@/components/Link'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AnalyticsEvents, trackAnalyticsEvent } from '@/lib/analytics'
import { quorumRequired, quorumStatus, type QuorumField, type QuorumRule } from '@/lib/quorum'

// The worked example of the quick answer: the same numbers the calculator opens with.
const EXAMPLE_ELIGIBLE = 120

const WHOLE_NUMBER = /^\d{1,10}$/
const DECIMAL_NUMBER = /^\d{1,3}([.,]\d{1,4})?$/

// Empty or malformed text becomes NaN, which the pure helpers report as invalid.
const parseWhole = (text: string) => (WHOLE_NUMBER.test(text.trim()) ? Number(text.trim()) : Number.NaN)
const parseDecimal = (text: string) =>
  DECIMAL_NUMBER.test(text.trim()) ? Number(text.trim().replace(',', '.')) : Number.NaN

const fieldClass = 'h-11 text-base aria-[invalid=true]:border-destructive md:text-base'

export function QuorumCalculator() {
  const { t, i18n } = useTranslation()
  const [eligible, setEligible] = useState('120')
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

  const example = (value: number) => format(value)
  const exampleRequired = (input: { rule: QuorumRule; percent?: number; fixed?: number }) =>
    quorumRequired({ eligible: EXAMPLE_ELIGIBLE, ...input }).required ?? 0

  const quickRules = [
    t(
      'learn.quorum_calculator.quick_majority',
      'More than half of the eligible members. With {{eligible}} eligible members, quorum is {{required}}.',
      { eligible: example(EXAMPLE_ELIGIBLE), required: example(exampleRequired({ rule: 'majority' })) }
    ),
    t(
      'learn.quorum_calculator.quick_share',
      'A share of the eligible members, such as one third or one quarter. With {{eligible}} eligible members, that is {{third}} or {{quarter}}.',
      {
        eligible: example(EXAMPLE_ELIGIBLE),
        third: example(exampleRequired({ rule: 'percent', percent: 100 / 3 })),
        quarter: example(exampleRequired({ rule: 'percent', percent: 25 })),
      }
    ),
    t(
      'learn.quorum_calculator.quick_fixed',
      'A fixed number written into the bylaws, such as {{required}} members, whatever the size of the membership.',
      { required: example(exampleRequired({ rule: 'fixed', fixed: 30 })) }
    ),
    t(
      'learn.quorum_calculator.quick_second_call',
      'A lower threshold on a second call, when the rules allow it. One fifth of {{eligible}} eligible members is {{required}}.',
      { eligible: example(EXAMPLE_ELIGIBLE), required: example(exampleRequired({ rule: 'percent', percent: 20 })) }
    ),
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
        <h2 className='text-2xl sm:text-3xl'>{t('learn.quorum_calculator.quick_title', 'Common quorum rules')}</h2>
        <ul className='text-muted-foreground list-disc space-y-2 pl-6 text-base leading-7'>
          {quickRules.map((rule, index) => (
            <li key={index}>{rule}</li>
          ))}
        </ul>
      </div>

      <Card className='bg-muted/40'>
        <CardContent className='space-y-6 p-6 sm:p-8'>
          <div className='space-y-1'>
            <h2 className='text-xl font-semibold sm:text-2xl'>
              {t('learn.quorum_calculator.title', 'Quorum calculator')}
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

          <div className='space-y-1 text-sm'>
            <p className='text-muted-foreground'>
              {t(
                'learn.quorum_calculator.disclaimer',
                'This tool applies the rule you enter. Your bylaws and local law decide the rule and who counts, and this is not legal advice.'
              )}
            </p>
            <Link
              href='/solutions/associations'
              className='text-primary inline-flex min-h-11 items-center font-medium underline'
            >
              {t('learn.quorum_calculator.cta', 'Vocdoni checks quorum automatically')}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default QuorumCalculator
