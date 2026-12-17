/** The weighted voting product page, linked from the solution pages and the app landing. */
export const WEIGHTED_VOTING_HREF = '/app/weighted-voting'

/** One cast ballot: the answer chosen and the voting power of the member who cast it. */
export type WeightedBallot = { weight: number; choice: string }

export type TallyRow = { choice: string; votes: number; share: number }

export interface Tally {
  rows: TallyRow[]
  total: number
  /** The answer with the most votes, or undefined on a tie or an empty count. */
  winner?: string
}

/**
 * Counts ballots the way the app does for a single-choice question: one per ballot in a
 * one person, one vote count, or the voter's voting power in a weighted one. Shares are
 * fractions of the votes cast (0-1), so the caller formats them for its locale.
 */
export function tallyBallots(ballots: WeightedBallot[], choices: string[], weighted: boolean): Tally {
  const counts = new Map(choices.map((choice) => [choice, 0]))
  for (const ballot of ballots) {
    if (!counts.has(ballot.choice)) continue
    counts.set(ballot.choice, (counts.get(ballot.choice) ?? 0) + (weighted ? ballot.weight : 1))
  }

  const total = [...counts.values()].reduce((sum, votes) => sum + votes, 0)
  const rows = choices.map((choice) => {
    const votes = counts.get(choice) ?? 0
    return { choice, votes, share: total > 0 ? votes / total : 0 }
  })

  const top = Math.max(0, ...rows.map((row) => row.votes))
  const leaders = rows.filter((row) => row.votes === top)
  return { rows, total, winner: top > 0 && leaders.length === 1 ? leaders[0].choice : undefined }
}
