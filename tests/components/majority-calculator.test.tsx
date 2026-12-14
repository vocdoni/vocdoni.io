import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { MajorityCalculator } from '@/components/learn/MajorityCalculator'
import enCommon from '@/locales/en/common.json'

function getByPath(source: unknown, path: string) {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in acc) return (acc as Record<string, unknown>)[key]
    return undefined
  }, source)
}

// Resolves plural keys and `{{name}}` placeholders like i18next, enough to read the rendered copy.
const translate = (key: string, fallback?: string | Record<string, unknown>, options?: Record<string, unknown>) => {
  const values = (typeof fallback === 'object' ? fallback : options) ?? {}
  const suffix = typeof values.count === 'number' ? (values.count === 1 ? '_one' : '_other') : ''
  const text = (getByPath(enCommon, `${key}${suffix}`) ?? getByPath(enCommon, key) ?? fallback ?? key) as string
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => String(values[name] ?? match))
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate, i18n: { language: 'en' } }),
}))

vi.mock('vike-react/usePageContext', () => ({
  usePageContext: () => ({ locale: 'en', urlLogical: '/learn/simple-absolute-and-qualified-majority' }),
}))

describe('MajorityCalculator', () => {
  it('server-renders the worked example: the quick answer table and a default result', () => {
    const html = renderToStaticMarkup(<MajorityCalculator />)

    expect(html).toContain('id="difference-between-simple-and-absolute-majority"')
    expect(html).toContain('id="majority-calculator"')
    expect(html).toContain('Absolute majority of the 110 present')
    expect(html).toContain('The motion does not pass.')
    expect(html).toContain('Votes in favor needed: 56. Votes in favor: 55.')
    expect(html).toContain('1 vote short.')
    expect(html).toContain('This motion needs 56 votes in favor.')
    expect(html).toMatch(/data-cta-id="majority_calculator_create_vote"|majority_calculator_create_vote/)
  })
})
