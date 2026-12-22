export type QuorumRule = 'majority' | 'percent' | 'fixed'
export type QuorumField = 'eligible' | 'percent' | 'fixed' | 'present'

export interface QuorumInput {
  eligible: number
  rule: QuorumRule
  /** Share of the eligible members, 1 to 100. Read only for the `percent` rule. */
  percent?: number
  /** Absolute number of members. Read only for the `fixed` rule. */
  fixed?: number
}

export type QuorumRequirement =
  | { valid: true; required: number; errors: [] }
  | { valid: false; required: null; errors: QuorumField[] }

export interface QuorumStatus {
  /** False when the inputs cannot be evaluated; the other fields are then neutral. */
  valid: boolean
  met: boolean
  /** How many more members are needed to reach the required number. */
  missing: number
  /** False when the rule asks for more members than are eligible. */
  reachable: boolean
}

const MAX_MEMBERS = 1_000_000_000

const isCount = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= MAX_MEMBERS

/**
 * The number of members that must take part for the rule to be satisfied.
 * Invalid input is reported in `errors`, never thrown, so it is safe to call while rendering.
 *
 * - majority: more than half of the eligible members, `floor(eligible / 2) + 1`.
 * - percent: at least that share, rounded up to a whole member (`ceil(eligible * percent / 100)`).
 * - fixed: the stated number, even when it is above the eligible total (see `quorumStatus`).
 */
export function quorumRequired({ eligible, rule, percent, fixed }: QuorumInput): QuorumRequirement {
  const errors: QuorumField[] = []
  if (!isCount(eligible, 1)) errors.push('eligible')

  if (rule === 'percent') {
    if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 1 || percent > 100) {
      errors.push('percent')
    }
  } else if (rule === 'fixed') {
    if (!isCount(fixed, 1)) errors.push('fixed')
  }

  if (errors.length > 0) return { valid: false, required: null, errors }

  if (rule === 'majority') return { valid: true, required: Math.floor(eligible / 2) + 1, errors: [] }
  if (rule === 'percent') {
    // The tolerance absorbs binary floating point noise, e.g. 7.1 * 100 / 100 = 7.1000000000000005.
    return { valid: true, required: Math.ceil((eligible * (percent as number)) / 100 - 1e-9), errors: [] }
  }
  return { valid: true, required: fixed as number, errors: [] }
}

/** The membership size the quorum guide uses for every worked example. */
export const QUORUM_EXAMPLE_ELIGIBLE = 120

const requiredFor = (eligible: number, input: { rule: QuorumRule; percent?: number; fixed?: number }) =>
  quorumRequired({ eligible, ...input }).required ?? 0

/**
 * Every figure the quorum guide quotes, so its copy interpolates numbers instead of hardcoding them.
 * The vote counts illustrate a simple majority; everything else is derived from `eligible`.
 */
export function quorumExampleFigures(eligible: number = QUORUM_EXAMPLE_ELIGIBLE) {
  return {
    eligible,
    half: requiredFor(eligible, { rule: 'percent', percent: 50 }),
    majority: requiredFor(eligible, { rule: 'majority' }),
    third: requiredFor(eligible, { rule: 'percent', percent: 100 / 3 }),
    quarter: requiredFor(eligible, { rule: 'percent', percent: 25 }),
    fifth: requiredFor(eligible, { rule: 'percent', percent: 20 }),
    two_thirds: requiredFor(eligible, { rule: 'percent', percent: 200 / 3 }),
    fixed: requiredFor(eligible, { rule: 'fixed', fixed: 30 }),
    votes_for: 40,
    votes_against: 35,
    abstentions: 15,
  }
}

export type QuorumExampleFigures = ReturnType<typeof quorumExampleFigures>

/**
 * Compares the members present or represented with the required number. `present` above `eligible`
 * is reported as invalid: nobody outside the eligible total can count.
 */
export function quorumStatus(required: number, present: number, eligible: number): QuorumStatus {
  const valid = isCount(required, 1) && isCount(eligible, 1) && isCount(present, 0) && present <= eligible
  if (!valid) return { valid: false, met: false, missing: 0, reachable: true }

  return {
    valid: true,
    met: present >= required,
    missing: Math.max(0, required - present),
    reachable: required <= eligible,
  }
}
