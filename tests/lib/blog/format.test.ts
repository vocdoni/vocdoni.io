import { authorInitials, formatDate } from '@/lib/blog/format'
import { describe, expect, it } from 'vitest'

describe('blog format helpers', () => {
  it('formats an ISO date for a locale', () => {
    expect(formatDate('2026-03-03', 'en')).toBe('March 3, 2026')
  })

  it('writes Basque dates without Intl, matching what Node prerenders', () => {
    const intl = new Intl.DateTimeFormat('eu', { dateStyle: 'long', timeZone: 'UTC' })
    for (let month = 1; month <= 12; month++) {
      const iso = `2026-${String(month).padStart(2, '0')}-14`
      expect(formatDate(iso, 'eu')).toBe(intl.format(new Date(iso)))
    }
  })

  it('returns the raw value for an invalid date', () => {
    expect(formatDate('not-a-date', 'en')).toBe('not-a-date')
  })

  it('derives up to two uppercase initials', () => {
    expect(authorInitials('Jordi Pinyana')).toBe('JP')
    expect(authorInitials('Lucas')).toBe('L')
    expect(authorInitials('Pau Escrich Garcia')).toBe('PE')
  })
})
