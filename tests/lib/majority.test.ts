import { describe, expect, it } from 'vitest'

import {
  GENERIC_PARLIAMENT_SEATS,
  PARLIAMENT_SEATS,
  evaluateMajority,
  majorityExampleFigures,
  majorityQuickTable,
  type MajorityInput,
} from '@/lib/majority'

const evaluate = (input: MajorityInput) => evaluateMajority(input)
const required = (input: MajorityInput) => evaluateMajority(input).required

describe('evaluateMajority: simple majority', () => {
  it('passes with more votes in favor than against, ignoring abstentions and blank votes', () => {
    expect(evaluate({ rule: 'simple', yes: 55, no: 40, abstentions: 15 })).toEqual({
      valid: true,
      passes: true,
      required: 41,
      base: 40,
      margin: 14,
      errors: [],
    })
    expect(evaluate({ rule: 'simple', yes: 10, no: 9, abstentions: 500, blank: 30 }).passes).toBe(true)
  })

  it('fails on a tie and with no votes at all', () => {
    expect(evaluate({ rule: 'simple', yes: 50, no: 50 })).toMatchObject({ passes: false, required: 51, margin: -1 })
    expect(evaluate({ rule: 'simple', yes: 0, no: 0 })).toMatchObject({ passes: false, required: 1, margin: -1 })
  })
})

describe('evaluateMajority: absolute majority', () => {
  it('needs more than half of the votes cast, without abstentions', () => {
    expect(evaluate({ rule: 'absolute', base: 'votes_cast', yes: 55, no: 40, abstentions: 15 })).toMatchObject({
      passes: true,
      required: 48,
      base: 95,
      margin: 7,
    })
  })

  it('counts abstentions when the base is everyone present or voting', () => {
    expect(evaluate({ rule: 'absolute', base: 'present', yes: 55, no: 40, abstentions: 15 })).toMatchObject({
      passes: false,
      required: 56,
      base: 110,
      margin: -1,
    })
  })

  it('counts every member entitled to vote when the base is the membership', () => {
    expect(
      evaluate({ rule: 'absolute', base: 'members', yes: 55, no: 40, abstentions: 15, members: 120 })
    ).toMatchObject({ passes: false, required: 61, base: 120, margin: -6 })
    expect(required({ rule: 'absolute', base: 'members', yes: 0, no: 0, members: 350 })).toBe(176)
  })

  it('takes more than half on odd and even bases, so a tie fails', () => {
    expect(required({ rule: 'absolute', yes: 50, no: 50 })).toBe(51)
    expect(evaluate({ rule: 'absolute', yes: 50, no: 50 }).passes).toBe(false)
    expect(required({ rule: 'absolute', yes: 50, no: 49 })).toBe(50)
    expect(evaluate({ rule: 'absolute', yes: 50, no: 49 }).passes).toBe(true)
  })

  it('counts blank votes as cast', () => {
    expect(evaluate({ rule: 'absolute', yes: 50, no: 40, blank: 12 })).toMatchObject({
      passes: false,
      required: 52,
      base: 102,
    })
  })

  it('never passes with zero votes', () => {
    expect(evaluate({ rule: 'absolute', yes: 0, no: 0 })).toMatchObject({ passes: false, required: 1 })
  })
})

describe('evaluateMajority: qualified majority', () => {
  it('rounds the share up to a whole vote', () => {
    expect(required({ rule: 'qualified', fraction: 'two_thirds', yes: 0, no: 0, members: 100, base: 'members' })).toBe(
      67
    )
    expect(required({ rule: 'qualified', fraction: 'three_fifths', yes: 30, no: 20 })).toBe(30)
    expect(required({ rule: 'qualified', fraction: 'three_quarters', yes: 72, no: 23 })).toBe(72)
    expect(
      required({ rule: 'qualified', fraction: 'two_thirds', base: 'present', yes: 55, no: 40, abstentions: 15 })
    ).toBe(74)
  })

  it('is not thrown off by floating point noise', () => {
    expect(required({ rule: 'qualified', fraction: 'two_thirds', yes: 66, no: 33 })).toBe(66)
    expect(required({ rule: 'qualified', fraction: 'three_fifths', yes: 3, no: 2 })).toBe(3)
    expect(required({ rule: 'qualified', fraction: 'custom', percent: 70, yes: 7, no: 3 })).toBe(7)
  })

  it('passes at exactly the share and fails one vote short', () => {
    expect(evaluate({ rule: 'qualified', fraction: 'two_thirds', yes: 64, no: 31 })).toMatchObject({
      passes: true,
      margin: 0,
    })
    expect(evaluate({ rule: 'qualified', fraction: 'two_thirds', yes: 63, no: 32 })).toMatchObject({
      passes: false,
      margin: -1,
    })
  })

  it('applies a custom percentage and never requires zero votes', () => {
    expect(
      required({ rule: 'qualified', fraction: 'custom', percent: 55, yes: 0, no: 0, base: 'members', members: 20 })
    ).toBe(11)
    expect(required({ rule: 'qualified', fraction: 'two_thirds', yes: 0, no: 0 })).toBe(1)
  })
})

describe('evaluateMajority: invalid input', () => {
  it('reports invalid counts instead of throwing', () => {
    expect(evaluate({ rule: 'simple', yes: -1, no: 2.5 })).toEqual({
      valid: false,
      passes: false,
      required: null,
      base: null,
      margin: null,
      errors: ['yes', 'no'],
    })
    expect(evaluate({ rule: 'simple', yes: Number.NaN, no: 1, abstentions: -2 }).errors).toEqual(['yes', 'abstentions'])
    expect(evaluate({ rule: 'absolute', yes: 1, no: 1, blank: 0.5 }).errors).toEqual(['blank'])
  })

  it('needs the members entitled to vote for the membership base', () => {
    expect(evaluate({ rule: 'absolute', base: 'members', yes: 10, no: 5 }).errors).toEqual(['members'])
    expect(evaluate({ rule: 'qualified', base: 'members', yes: 10, no: 5, members: 0 }).errors).toEqual(['members'])
  })

  it('rejects more votes than members entitled to vote, for any rule that is given the members', () => {
    expect(
      evaluate({ rule: 'absolute', base: 'members', yes: 60, no: 50, abstentions: 11, members: 120 }).errors
    ).toEqual(['members'])
    expect(evaluate({ rule: 'simple', yes: 60, no: 61, members: 120 }).errors).toEqual(['members'])
    expect(evaluate({ rule: 'absolute', base: 'present', yes: 60, no: 60, members: 120 }).valid).toBe(true)
  })

  it('accepts a custom percentage above 50 and up to 100 only', () => {
    const custom = (percent?: number) =>
      evaluate({ rule: 'qualified', fraction: 'custom', percent, yes: 1, no: 0 }).errors
    expect(custom(50)).toEqual(['percent'])
    expect(custom(100.5)).toEqual(['percent'])
    expect(custom(undefined)).toEqual(['percent'])
    expect(custom(Number.NaN)).toEqual(['percent'])
    expect(custom(100)).toEqual([])
  })

  it('ignores the fields of the rules that are not selected', () => {
    expect(evaluate({ rule: 'simple', base: 'members', fraction: 'custom', percent: 0, yes: 2, no: 1 }).passes).toBe(
      true
    )
  })
})

describe('majorityExampleFigures', () => {
  it('derives every worked example of the majority guide from the rules', () => {
    expect(majorityExampleFigures()).toEqual({
      members: 120,
      yes: 55,
      no: 40,
      abstentions: 15,
      present: 110,
      votes_cast: 95,
      simple_required: 41,
      absolute_cast: 48,
      absolute_present: 56,
      absolute_members: 61,
      two_thirds_cast: 64,
      two_thirds_members: 80,
      three_fifths_cast: 57,
      three_quarters_cast: 72,
      three_quarters_members: 90,
      parliament_seats: 350,
      parliament_absolute: 176,
      hundred: 100,
      two_thirds_of_100: 67,
      two_thirds_of_100_decimal: 66.67,
      three_fifths_of_100: 60,
      three_quarters_of_100: 75,
      absolute_of_100: 51,
      plurality_first: 40,
      plurality_second: 35,
      plurality_third: 25,
      tie_votes: 50,
      tie_required: 51,
    })
  })

  it('keeps the example vote passing a simple majority and failing an absolute majority of those present', () => {
    const figures = majorityExampleFigures()
    expect(figures.yes).toBeGreaterThanOrEqual(figures.simple_required)
    expect(figures.yes).toBeGreaterThanOrEqual(figures.absolute_cast)
    expect(figures.yes).toBeLessThan(figures.absolute_present)
    expect(figures.yes).toBeLessThan(figures.two_thirds_cast)
  })

  it('keeps the plurality example a plurality without an absolute majority of its 100 votes', () => {
    const { plurality_first, plurality_second, plurality_third, hundred, absolute_of_100 } = majorityExampleFigures()
    expect(plurality_first + plurality_second + plurality_third).toBe(hundred)
    expect(plurality_first).toBeGreaterThan(plurality_second)
    expect(plurality_first).toBeLessThan(absolute_of_100)
  })
})

describe('majorityExampleFigures: parliament example per locale', () => {
  it('uses the chamber each locale names and the generic one elsewhere', () => {
    expect(majorityExampleFigures('es')).toMatchObject({ parliament_seats: 350, parliament_absolute: 176 })
    expect(majorityExampleFigures('de')).toMatchObject({ parliament_seats: 630, parliament_absolute: 316 })
    expect(majorityExampleFigures('en')).toMatchObject({ parliament_seats: 650, parliament_absolute: 326 })
    expect(majorityExampleFigures('fr')).toMatchObject({ parliament_seats: 577, parliament_absolute: 289 })
    expect(majorityExampleFigures('it')).toMatchObject({ parliament_seats: 400, parliament_absolute: 201 })
    expect(majorityExampleFigures('pt')).toMatchObject({ parliament_seats: 230, parliament_absolute: 116 })
    expect(majorityExampleFigures('ca')).toMatchObject({ parliament_seats: 135, parliament_absolute: 68 })
    expect(majorityExampleFigures('eu')).toMatchObject({ parliament_seats: 75, parliament_absolute: 38 })
    expect(majorityExampleFigures('hi')).toMatchObject({ parliament_seats: 543, parliament_absolute: 272 })
    for (const locale of ['pt-br', 'el', 'xx', undefined]) {
      expect(majorityExampleFigures(locale).parliament_seats).toBe(GENERIC_PARLIAMENT_SEATS)
    }
    expect(Object.keys(PARLIAMENT_SEATS)).not.toContain('pt-br')
  })
})

describe('majorityQuickTable', () => {
  it('gives the votes in favor each rule needs for every base, rounding fractions up', () => {
    expect(majorityQuickTable()).toEqual([
      { base: 10, absolute: 6, three_fifths: 6, two_thirds: 7, three_quarters: 8 },
      { base: 15, absolute: 8, three_fifths: 9, two_thirds: 10, three_quarters: 12 },
      { base: 20, absolute: 11, three_fifths: 12, two_thirds: 14, three_quarters: 15 },
      { base: 25, absolute: 13, three_fifths: 15, two_thirds: 17, three_quarters: 19 },
      { base: 30, absolute: 16, three_fifths: 18, two_thirds: 20, three_quarters: 23 },
      { base: 50, absolute: 26, three_fifths: 30, two_thirds: 34, three_quarters: 38 },
      { base: 75, absolute: 38, three_fifths: 45, two_thirds: 50, three_quarters: 57 },
      { base: 100, absolute: 51, three_fifths: 60, two_thirds: 67, three_quarters: 75 },
      { base: 150, absolute: 76, three_fifths: 90, two_thirds: 100, three_quarters: 113 },
      { base: 200, absolute: 101, three_fifths: 120, two_thirds: 134, three_quarters: 150 },
      { base: 500, absolute: 251, three_fifths: 300, two_thirds: 334, three_quarters: 375 },
    ])
  })

  it('agrees with evaluateMajority on every row', () => {
    for (const row of majorityQuickTable()) {
      const at = (fraction: 'three_fifths' | 'two_thirds' | 'three_quarters') =>
        evaluateMajority({ rule: 'qualified', fraction, base: 'members', members: row.base, yes: 0, no: 0 }).required
      expect(evaluateMajority({ rule: 'absolute', base: 'members', members: row.base, yes: 0, no: 0 }).required).toBe(
        row.absolute
      )
      expect([at('three_fifths'), at('two_thirds'), at('three_quarters')]).toEqual([
        row.three_fifths,
        row.two_thirds,
        row.three_quarters,
      ])
    }
  })
})
