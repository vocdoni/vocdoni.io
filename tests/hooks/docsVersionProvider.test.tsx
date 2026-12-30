// @vitest-environment jsdom

import { DocsVersionNotice } from '@/components/developers/DocsVersionNotice'
import { DocsDataProvider } from '@/hooks/useDocsData'
import { DocsVersionProvider, useDocsVersion } from '@/hooks/useDocsVersion'
import { fetchDocsDeployment } from '@/lib/docs/remote'
import type { DocsDeployment } from '@/lib/docs/versions'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/docs/versions', async (orig) => ({ ...(await orig<object>()), DOCS_SELECTOR_ENABLED: true }))
vi.mock('@/lib/docs/remote', () => ({ fetchDocsDeployment: vi.fn() }))
vi.mock('@/lib/docs/remote-load', () => ({ loadRemoteDocsData: vi.fn(async () => ({ doc: null, nav: [] })) }))
const page = vi.hoisted(() => ({ urlPathname: '/developers/docs' }))
vi.mock('vike-react/usePageContext', () => ({ usePageContext: () => ({ urlPathname: page.urlPathname }) }))
vi.mock('vike-react/useData', () => ({ useData: () => ({ doc: { slug: 'overview', locale: 'en' }, nav: [] }) }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string, values: Record<string, string> = {}) =>
      fallback.replace('{{version}}', values.version ?? ''),
  }),
}))

const SHA = 'a'.repeat(40)
const Version = () => <output>{useDocsVersion().version.id}</output>

/** Opens the docs at `?version=try` while TRY's record answers with `record`. */
function open(record: Promise<DocsDeployment | null>) {
  window.history.replaceState(null, '', '/developers/docs?version=try')
  vi.mocked(fetchDocsDeployment).mockReturnValue(record)
  const tree = () => (
    <DocsVersionProvider>
      <DocsDataProvider>
        <Version />
        <DocsVersionNotice />
      </DocsDataProvider>
    </DocsVersionProvider>
  )
  const { rerender } = render(tree())
  return (urlPathname: string) => {
    page.urlPathname = urlPathname
    window.history.pushState(null, '', urlPathname)
    rerender(tree())
  }
}
const shown = () => screen.getByRole('status').textContent
const notice = () => screen.queryByRole('alert')?.textContent
const stored = () => window.localStorage.getItem('docs-version')

describe('DocsVersionProvider opened at ?version=try', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    cleanup()
    page.urlPathname = '/developers/docs'
    vi.restoreAllMocks()
  })

  it('keeps TRY and the address while the record loads', () => {
    open(new Promise(() => {}))
    expect(shown()).toBe('try')
    expect(window.location.search).toBe('?version=try')
  })

  it('stays on TRY once the record is read', async () => {
    let answer: (deployment: DocsDeployment) => void = () => {}
    open(new Promise((resolve) => (answer = resolve)))
    answer({ sha: SHA, apiVersion: null })
    const { loadRemoteDocsData } = await import('@/lib/docs/remote-load')
    await waitFor(() =>
      expect(loadRemoteDocsData).toHaveBeenCalledWith(SHA, 'overview', 'en', 'try', { apiVersion: null })
    )
    expect(shown()).toBe('try')
    expect(window.location.search).toBe('?version=try')
    expect(notice()).toBeUndefined()
    expect(stored()).toBe('try')
  })

  it('keeps the choice of another tab when it moves to another page', async () => {
    const navigate = open(Promise.resolve({ sha: SHA, apiVersion: null }))
    await waitFor(() => expect(stored()).toBe('try'))
    window.localStorage.setItem('docs-version', 'production')
    navigate('/developers/docs/census')
    await waitFor(() => expect(window.location.search).toBe('?version=try'))
    expect(stored()).toBe('production')
  })

  it('shows production, a clean address and the notice when the record cannot be read', async () => {
    window.localStorage.setItem('docs-version', 'try')
    open(Promise.reject(new Error('403')))
    await waitFor(() => expect(notice()).toContain('Could not load the TRY content'))
    expect(shown()).toBe('production')
    expect(window.location.search).toBe('')
    expect(stored()).toBe('production')
  })

  it('shows production without a notice when TRY has no record', async () => {
    open(Promise.resolve(null))
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(shown()).toBe('production')
    expect(notice()).toBeUndefined()
    expect(stored()).toBe('production')
  })
})
