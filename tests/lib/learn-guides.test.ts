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
      modified: '2026-12-14',
    })
    expect(getLearnGuideDates('unknown')).toBeUndefined()
  })

  it('gives the quorum and majority guides their figures and other guides none', () => {
    expect(getLearnGuideValues('quorum-meaning-for-online-voting', 'en')).toMatchObject({
      eligible: '120',
      majority: '61',
    })
    expect(getLearnGuideValues('simple-absolute-and-qualified-majority', 'en')).toMatchObject({
      absolute_present: '56',
      two_thirds_of_100: '67',
    })
    expect(getLearnGuideDates('simple-absolute-and-qualified-majority')).toEqual({
      published: '2026-12-14',
      modified: '2026-12-14',
    })
    expect(getLearnGuideValues('anonymous-voting-explained', 'en')).toEqual({})
  })

  it('gives the majority guide each locale parliament and number format', () => {
    expect(getLearnGuideValues('simple-absolute-and-qualified-majority', 'de')).toMatchObject({
      parliament_seats: '630',
      parliament_absolute: '316',
    })
    expect(getLearnGuideValues('simple-absolute-and-qualified-majority', 'es')).toMatchObject({
      two_thirds_of_100_decimal: '66,67',
    })
    expect(getLearnGuideValues('quorum-meaning-for-online-voting', 'de')).toMatchObject({ eligible: '120' })
  })

  it('interpolates known placeholders and leaves unknown ones', () => {
    expect(interpolate('{{half}} of {{ eligible }} and {{other}}', { half: '60', eligible: '120' })).toBe(
      '60 of 120 and {{other}}'
    )
  })
})
