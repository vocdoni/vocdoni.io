export type MajorityRule = 'simple' | 'absolute' | 'qualified'
/**
 * What an absolute or qualified majority is measured against:
 * - votes_cast: votes in favor, against and blank, without abstentions.
 * - present: everyone present or voting, abstentions included.
 * - members: every member entitled to vote, whether they voted or not.
 */
export type MajorityBase = 'votes_cast' | 'present' | 'members'
export type QualifiedFraction = 'two_thirds' | 'three_fifths' | 'three_quarters' | 'custom'
export type MajorityField = 'yes' | 'no' | 'abstentions' | 'blank' | 'members' | 'percent'

export interface MajorityInput {
  rule: MajorityRule
  /** Read for the absolute and qualified rules. Defaults to `votes_cast`. */
  base?: MajorityBase
  /** Read for the qualified rule. Defaults to `two_thirds`. */
  fraction?: QualifiedFraction
  /** Share required by a custom qualified majority, above 50 and up to 100. */
  percent?: number
  yes: number
  no: number
  abstentions?: number
  /** Blank votes that the rules count as cast. Blank votes treated as abstentions belong in `abstentions`. */
  blank?: number
  /** Members entitled to vote. Required for the `members` base, optional otherwise. */
  members?: number
}

export type MajorityResult =
  | {
      valid: true
      passes: boolean
      /** Votes in favor needed to pass. */
      required: number
      /** The count the rule is measured against; for a simple majority, the votes against. */
      base: number
      /** Votes in favor above (positive) or below (negative) the number required. */
      margin: number
      errors: []
    }
  | { valid: false; passes: false; required: null; base: null; margin: null; errors: MajorityField[] }

export const QUALIFIED_FRACTIONS: Record<Exclude<QualifiedFraction, 'custom'>, number> = {
  two_thirds: 2 / 3,
  three_fifths: 3 / 5,
  three_quarters: 3 / 4,
}

const MAX_VOTES = 1_000_000_000

const isCount = (value: unknown, min = 0): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= MAX_VOTES

/** Votes in favor an absolute majority needs: more than half of the base. */
export const absoluteRequired = (base: number) => Math.floor(base / 2) + 1

/**
 * Votes in favor a qualified majority needs: at least that share of the base, rounded up, and never zero.
 * The tolerance absorbs binary floating point noise, as in lib/quorum.ts: 2/3 of 99 is 66, not 67.
 */
export const qualifiedRequired = (base: number, share: number) => Math.max(1, Math.ceil(base * share - 1e-9))

/**
 * Whether a motion passes under a majority rule. Invalid input is reported in `errors`, never thrown,
 * so it is safe to call while rendering. A tie never passes.
 *
 * - simple: more votes in favor than against (`no + 1`); abstentions and blank votes do not count.
 * - absolute: more than half of the base, `floor(base / 2) + 1`.
 * - qualified: at least the share of the base, `ceil(base * share)`.
 */
export function evaluateMajority(input: MajorityInput): MajorityResult {
  const { rule, base = 'votes_cast', fraction = 'two_thirds', percent, yes, no } = input
  const abstentions = input.abstentions ?? 0
  const blank = input.blank ?? 0
  const errors: MajorityField[] = []

  if (!isCount(yes)) errors.push('yes')
  if (!isCount(no)) errors.push('no')
  if (!isCount(abstentions)) errors.push('abstentions')
  if (!isCount(blank)) errors.push('blank')

  const usesBase = rule !== 'simple'
  const needsMembers = usesBase && base === 'members'
  if (input.members !== undefined || needsMembers) {
    const present = yes + no + abstentions + blank
    // Nobody outside the members entitled to vote can have voted, so more votes than members is an error.
    if (!isCount(input.members, 1) || (errors.length === 0 && present > input.members)) errors.push('members')
  }

  let share = 0
  if (rule === 'qualified') {
    if (fraction === 'custom') {
      if (typeof percent !== 'number' || !Number.isFinite(percent) || percent <= 50 || percent > 100) {
        errors.push('percent')
      } else {
        share = percent / 100
      }
    } else {
      share = QUALIFIED_FRACTIONS[fraction]
    }
  }

  if (errors.length > 0) return { valid: false, passes: false, required: null, base: null, margin: null, errors }

  const castCount = yes + no + blank
  const baseCount =
    rule === 'simple'
      ? no
      : base === 'votes_cast'
        ? castCount
        : base === 'present'
          ? castCount + abstentions
          : (input.members as number)
  const required =
    rule === 'simple' ? no + 1 : rule === 'absolute' ? absoluteRequired(baseCount) : qualifiedRequired(baseCount, share)

  return { valid: true, passes: yes >= required, required, base: baseCount, margin: yes - required, errors: [] }
}

/** The vote the majority guide uses for every worked example, and the calculator opens with. */
export const MAJORITY_EXAMPLE = { members: 120, yes: 55, no: 40, abstentions: 15 } as const

const requiredFor = (input: Omit<MajorityInput, 'yes' | 'no'> & { yes?: number; no?: number }) =>
  evaluateMajority({ ...MAJORITY_EXAMPLE, ...input }).required ?? 0

/**
 * Seats in the chamber each locale's guide names as its parliament example, checked against an official source on
 * 2026-12-14: UK House of Commons (Parliamentary Constituencies Act 1986, sch. 2), Congreso de los Diputados (LOREG
 * art. 162), Parlament de Catalunya (parlament.cat), Bundestag (BWahlG § 1), Assemblée nationale
 * (assemblee-nationale.fr), Camera dei deputati (Costituzione art. 56), Assembleia da República (parlamento.pt),
 * Eusko Legebiltzarra (euskadi.eus) and Lok Sabha (ECI). A locale without an entry keeps a generic chamber.
 */
export const PARLIAMENT_SEATS: Readonly<Record<string, number>> = {
  en: 650,
  es: 350,
  ca: 135,
  de: 630,
  fr: 577,
  it: 400,
  pt: 230,
  eu: 75,
  hi: 543,
}

/** The unnamed chamber of the locales whose seat count could not be checked against an official source. */
export const GENERIC_PARLIAMENT_SEATS = 350

/** The bases of the guide's quick table: how many votes in favor each rule needs out of this many. */
export const QUICK_TABLE_BASES = [10, 15, 20, 25, 30, 50, 75, 100, 150, 200, 500] as const

export interface MajorityQuickTableRow {
  base: number
  absolute: number
  three_fifths: number
  two_thirds: number
  three_quarters: number
}

/** Votes in favor an absolute majority and each common qualified majority need, for every quick table base. */
export function majorityQuickTable(): MajorityQuickTableRow[] {
  return QUICK_TABLE_BASES.map((base) => ({
    base,
    absolute: absoluteRequired(base),
    three_fifths: qualifiedRequired(base, QUALIFIED_FRACTIONS.three_fifths),
    two_thirds: qualifiedRequired(base, QUALIFIED_FRACTIONS.two_thirds),
    three_quarters: qualifiedRequired(base, QUALIFIED_FRACTIONS.three_quarters),
  }))
}

/**
 * Every figure the majority guide quotes, so its copy interpolates numbers instead of hardcoding them.
 * The `*_cast`, `*_present` and `*_members` figures apply each rule to the example vote; the parliament figures
 * follow the locale's own chamber (`PARLIAMENT_SEATS`).
 */
export function majorityExampleFigures(locale?: string) {
  const { members, yes, no, abstentions } = MAJORITY_EXAMPLE
  const parliamentSeats = (locale && PARLIAMENT_SEATS[locale]) || GENERIC_PARLIAMENT_SEATS
  return {
    members,
    yes,
    no,
    abstentions,
    present: yes + no + abstentions,
    votes_cast: yes + no,
    simple_required: requiredFor({ rule: 'simple' }),
    absolute_cast: requiredFor({ rule: 'absolute', base: 'votes_cast' }),
    absolute_present: requiredFor({ rule: 'absolute', base: 'present' }),
    absolute_members: requiredFor({ rule: 'absolute', base: 'members' }),
    two_thirds_cast: requiredFor({ rule: 'qualified', base: 'votes_cast', fraction: 'two_thirds' }),
    two_thirds_members: requiredFor({ rule: 'qualified', base: 'members', fraction: 'two_thirds' }),
    three_fifths_cast: requiredFor({ rule: 'qualified', base: 'votes_cast', fraction: 'three_fifths' }),
    three_quarters_cast: requiredFor({ rule: 'qualified', base: 'votes_cast', fraction: 'three_quarters' }),
    three_quarters_members: requiredFor({ rule: 'qualified', base: 'members', fraction: 'three_quarters' }),
    // Standalone examples the guide and FAQ answer with.
    parliament_seats: parliamentSeats,
    parliament_absolute: absoluteRequired(parliamentSeats),
    hundred: 100,
    two_thirds_of_100: qualifiedRequired(100, QUALIFIED_FRACTIONS.two_thirds),
    // Two thirds of 100 to two decimals (66.67), the fraction the rounding up starts from.
    two_thirds_of_100_decimal: Math.round(100 * QUALIFIED_FRACTIONS.two_thirds * 100) / 100,
    three_fifths_of_100: qualifiedRequired(100, QUALIFIED_FRACTIONS.three_fifths),
    three_quarters_of_100: qualifiedRequired(100, QUALIFIED_FRACTIONS.three_quarters),
    absolute_of_100: absoluteRequired(100),
    // Three candidates sharing the same 100 votes: the first wins by plurality without an absolute majority.
    plurality_first: 40,
    plurality_second: 35,
    plurality_third: 25,
    tie_votes: 50,
    tie_required: evaluateMajority({ rule: 'simple', yes: 50, no: 50 }).required ?? 0,
  }
}

export type MajorityExampleFigures = ReturnType<typeof majorityExampleFigures>
