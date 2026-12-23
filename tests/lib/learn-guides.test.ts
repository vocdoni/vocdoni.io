import { describe, expect, it } from 'vitest'

import { getLearnGuideDates, getLearnGuideSlug, getLearnGuideValues, interpolate } from '@/lib/learn-guides'

describe('learn guides', () => {
  it('reads the slug of a guide path only', () => {
    expect(getLearnGuideSlug('/learn/quorum-meaning-for-online-voting')).toBe('quorum-meaning-for-online-voting')
    expect(getLearnGuideSlug('/learn')).toBeUndefined()
    expect(getLearnGuideSlug('/solutions/cooperatives')).toBeUndefined()
  })

  it('dates the quorum guide and no unknown guide', () => {
    expect(getLearnGuideDates('quorum-meaning-for-online-voting')).toEqual({
      published: '2026-08-26',
      modified: '2026-12-23',
    })
    expect(getLearnGuideDates('unknown')).toBeUndefined()
  })

  it('gives the quorum guide its figures and other guides none', () => {
    expect(getLearnGuideValues('quorum-meaning-for-online-voting', 'en')).toMatchObject({
      eligible: '120',
      majority: '61',
    })
    expect(getLearnGuideValues('anonymous-voting-explained', 'en')).toEqual({})
  })

  it('interpolates known placeholders and leaves unknown ones', () => {
    expect(interpolate('{{half}} of {{ eligible }} and {{other}}', { half: '60', eligible: '120' })).toBe(
      '60 of 120 and {{other}}'
    )
  })
})
