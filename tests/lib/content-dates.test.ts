import { describe, expect, it } from 'vitest'

import { caseStudyDates, getContentDates, learnDates } from '@/lib/content-dates'

describe('getContentDates', () => {
  it('returns dates for a known learn guide', () => {
    const dates = getContentDates('/learn/anonymous-voting-explained')
    expect(dates).toEqual({ published: '2026-06-09', modified: '2026-08-26' })
  })

  it('returns dates for a learn guide added after the initial batch', () => {
    const dates = getContentDates('/learn/quorum-meaning-for-online-voting')
    expect(dates).toEqual({ published: '2026-08-26', modified: '2026-12-23' })
  })

  it('returns dates for a known case study', () => {
    const dates = getContentDates('/case-studies/coib')
    expect(dates).toEqual({ published: '2026-06-09', modified: '2026-09-10' })
  })

  it('returns undefined for a page missing from the map', () => {
    expect(getContentDates('/learn/unknown-guide')).toBeUndefined()
    expect(getContentDates('/case-studies/unknown-org')).toBeUndefined()
  })

  it('returns undefined for the learn hub', () => {
    expect(getContentDates('/learn')).toBeUndefined()
  })

  it('returns undefined for the case-studies hub', () => {
    expect(getContentDates('/case-studies')).toBeUndefined()
  })

  it('returns undefined for unrelated routes', () => {
    expect(getContentDates('/blog/some-post')).toBeUndefined()
    expect(getContentDates('/pricing')).toBeUndefined()
    expect(getContentDates('/')).toBeUndefined()
  })

  it('dates use YYYY-MM-DD format', () => {
    const isoDate = /^\d{4}-\d{2}-\d{2}$/
    for (const [, dates] of Object.entries(learnDates)) {
      expect(dates.published).toMatch(isoDate)
      expect(dates.modified).toMatch(isoDate)
    }
    for (const [, dates] of Object.entries(caseStudyDates)) {
      expect(dates.published).toMatch(isoDate)
      expect(dates.modified).toMatch(isoDate)
    }
  })

  it('modified is never earlier than published', () => {
    for (const [, dates] of Object.entries(learnDates)) {
      expect(dates.modified >= dates.published).toBe(true)
    }
    for (const [, dates] of Object.entries(caseStudyDates)) {
      expect(dates.modified >= dates.published).toBe(true)
    }
  })
})
