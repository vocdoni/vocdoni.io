// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import enCommon from '@/locales/en/common.json'

const items = enCommon.pricing.faq.items

vi.mock('vike-react/usePageContext', () => ({
  usePageContext: () => ({ locale: 'en', urlLogical: '/pricing' }),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultOrOptions?: string | { returnObjects?: boolean }) =>
      typeof defaultOrOptions === 'object' && defaultOrOptions?.returnObjects
        ? items
        : typeof defaultOrOptions === 'string'
          ? defaultOrOptions
          : _key,
    i18n: { language: 'en' },
  }),
}))

import PricingFaq from '@/components/app/pricing/PricingFaq'

describe('PricingFaq', () => {
  it('renders the pricing questions as an h2 followed by all eight questions', () => {
    render(<PricingFaq />)
    expect(screen.getByRole('heading', { level: 2, name: 'Pricing questions' })).toBeInTheDocument()
    expect(items).toHaveLength(8)
    expect(screen.getAllByRole('button')).toHaveLength(8)
    expect(screen.getByRole('button', { name: 'Do prices include VAT?' })).toBeInTheDocument()
  })

  it('renders every closed answer into the server markup', () => {
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(<PricingFaq />)
    for (const item of items) {
      expect(container.textContent).toContain(item.answer)
    }
  })

  it('links the weighted voting question to the weighted voting page', () => {
    render(<PricingFaq />)
    const item = items.find((entry) => 'link_label' in entry) as { link_label: string }
    expect(screen.getByRole('link', { name: item.link_label })).toHaveAttribute(
      'href',
      expect.stringContaining('/app/weighted-voting')
    )
  })

  it('toggles an answer panel between closed and open', async () => {
    render(<PricingFaq />)
    const trigger = screen.getByRole('button', { name: items[0].question })
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!
    expect(panel).toHaveAttribute('data-state', 'closed')
    expect(panel).toHaveTextContent(items[0].answer)

    const user = userEvent.setup()
    await user.click(trigger)
    expect(panel).toHaveAttribute('data-state', 'open')

    await user.click(trigger)
    expect(panel).toHaveAttribute('data-state', 'closed')
  })
})
