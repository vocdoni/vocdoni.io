import { quorumExampleFigures, quorumRequired, quorumStatus } from '@/lib/quorum'
import { describe, expect, it } from 'vitest'

const required = (input: Parameters<typeof quorumRequired>[0]) => quorumRequired(input).required

describe('quorumRequired', () => {
  it('requires more than half for the majority rule', () => {
    expect(required({ eligible: 1, rule: 'majority' })).toBe(1)
    expect(required({ eligible: 2, rule: 'majority' })).toBe(2)
    expect(required({ eligible: 119, rule: 'majority' })).toBe(60)
    expect(required({ eligible: 120, rule: 'majority' })).toBe(61)
  })

  it('rounds a percentage up to a whole member', () => {
    expect(required({ eligible: 120, rule: 'percent', percent: 50 })).toBe(60)
    expect(required({ eligible: 100, rule: 'percent', percent: 33.33 })).toBe(34)
    expect(required({ eligible: 10, rule: 'percent', percent: 33.33 })).toBe(4)
    expect(required({ eligible: 7, rule: 'percent', percent: 100 })).toBe(7)
    expect(required({ eligible: 1, rule: 'percent', percent: 1 })).toBe(1)
  })

  it('is not thrown off by floating point noise', () => {
    expect(required({ eligible: 100, rule: 'percent', percent: 7.1 })).toBe(8)
    expect(required({ eligible: 1000, rule: 'percent', percent: 7.1 })).toBe(71)
  })

  it('returns the fixed number, even above the eligible total', () => {
    expect(required({ eligible: 120, rule: 'fixed', fixed: 30 })).toBe(30)
    expect(required({ eligible: 20, rule: 'fixed', fixed: 30 })).toBe(30)
  })

  it('reports invalid input instead of throwing', () => {
    expect(quorumRequired({ eligible: 0, rule: 'majority' })).toEqual({
      valid: false,
      required: null,
      errors: ['eligible'],
    })
    expect(quorumRequired({ eligible: 12.5, rule: 'majority' }).errors).toEqual(['eligible'])
    expect(quorumRequired({ eligible: Number.NaN, rule: 'majority' }).valid).toBe(false)
    expect(quorumRequired({ eligible: 120, rule: 'percent', percent: 0 }).errors).toEqual(['percent'])
    expect(quorumRequired({ eligible: 120, rule: 'percent', percent: 100.5 }).errors).toEqual(['percent'])
    expect(quorumRequired({ eligible: 120, rule: 'percent' }).errors).toEqual(['percent'])
    expect(quorumRequired({ eligible: 120, rule: 'fixed', fixed: 2.5 }).errors).toEqual(['fixed'])
    expect(quorumRequired({ eligible: 120, rule: 'fixed', fixed: 0 }).errors).toEqual(['fixed'])
    expect(quorumRequired({ eligible: -3, rule: 'fixed', fixed: 0 }).errors).toEqual(['eligible', 'fixed'])
  })

  it('ignores the fields of the rules that are not selected', () => {
    expect(required({ eligible: 120, rule: 'majority', percent: 0, fixed: -1 })).toBe(61)
  })
})

describe('quorumStatus', () => {
  it('says whether quorum is met and how many are missing', () => {
    expect(quorumStatus(61, 58, 120)).toEqual({ valid: true, met: false, missing: 3, reachable: true })
    expect(quorumStatus(61, 61, 120)).toEqual({ valid: true, met: true, missing: 0, reachable: true })
    expect(quorumStatus(61, 120, 120)).toEqual({ valid: true, met: true, missing: 0, reachable: true })
    expect(quorumStatus(1, 0, 1)).toEqual({ valid: true, met: false, missing: 1, reachable: true })
  })

  it('flags a requirement above the eligible total as unreachable', () => {
    expect(quorumStatus(30, 20, 20)).toEqual({ valid: true, met: false, missing: 10, reachable: false })
  })

  it('rejects negative, fractional or above-eligible attendance', () => {
    expect(quorumStatus(61, -1, 120).valid).toBe(false)
    expect(quorumStatus(61, 1.5, 120).valid).toBe(false)
    expect(quorumStatus(61, 121, 120).valid).toBe(false)
    expect(quorumStatus(61, Number.NaN, 120).valid).toBe(false)
  })
})

describe('quorumExampleFigures', () => {
  it('derives the worked examples of the quorum guide from the rules', () => {
    expect(quorumExampleFigures(120)).toMatchObject({
      eligible: 120,
      half: 60,
      majority: 61,
      third: 40,
      quarter: 30,
      fifth: 24,
      two_thirds: 80,
    })
  })

  it('keeps the simple majority example a pass: more votes in favor than against', () => {
    const { votes_for, votes_against } = quorumExampleFigures()
    expect(votes_for).toBeGreaterThan(votes_against)
  })
})
