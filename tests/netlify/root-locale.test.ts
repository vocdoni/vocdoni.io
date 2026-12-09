import { describe, expect, it } from 'vitest'

import rootLocale, { config } from '@/netlify/edge-functions/root-locale.ts'

const request = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers })

describe('root-locale edge function', () => {
  it('redirects the bare root to the matched locale, keeping the query string', () => {
    const response = rootLocale(request('https://vocdoni.io/?utm=x', { 'accept-language': 'gl-ES,es-ES' }))

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/es/?utm=x')
    expect(response.headers.get('vary')).toBe('Accept-Language, Cookie')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('lets the nf_lang cookie override Accept-Language', () => {
    const response = rootLocale(request('https://vocdoni.io/', { 'accept-language': 'de', cookie: 'nf_lang=ca' }))

    expect(response.headers.get('location')).toBe('/ca/')
  })

  it('is declared for the bare root with onError bypass', () => {
    expect(config).toEqual({ path: '/', onError: 'bypass' })
  })
})
