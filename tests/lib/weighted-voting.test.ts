import { describe, expect, it } from 'vitest'

import { priceExampleFromQuote, tallyBallots, type WeightedBallot } from '@/lib/weighted-voting'

import { QUOTE_ONLY, makeQuote } from './pricing-fixtures'

const ballots: WeightedBallot[] = [
  { weight: 60, choice: 'yes' },
  { weight: 25, choice: 'no' },
  { weight: 15, choice: 'no' },
]

describe('tallyBallots', () => {
  it('counts one per ballot when the vote is not weighted', () => {
    const tally = tallyBallots(ballots, ['yes', 'no'], false)

    expect(tally.total).toBe(3)
    expect(tally.rows).toEqual([
      { choice: 'yes', votes: 1, share: 1 / 3 },
      { choice: 'no', votes: 2, share: 2 / 3 },
    ])
    expect(tally.winner).toBe('no')
  })

  it('sums voting power when the vote is weighted, which can change the outcome', () => {
    const tally = tallyBallots(ballots, ['yes', 'no'], true)

    expect(tally.total).toBe(100)
    expect(tally.rows).toEqual([
      { choice: 'yes', votes: 60, share: 0.6 },
      { choice: 'no', votes: 40, share: 0.4 },
    ])
    expect(tally.winner).toBe('yes')
  })

  it('names no winner on a tie or an empty count, and ignores unknown answers', () => {
    expect(
      tallyBallots(
        [
          { weight: 50, choice: 'yes' },
          { weight: 50, choice: 'no' },
        ],
        ['yes', 'no'],
        true
      ).winner
    ).toBeUndefined()

    const empty = tallyBallots([{ weight: 5, choice: 'maybe' }], ['yes', 'no'], true)
    expect(empty.total).toBe(0)
    expect(empty.winner).toBeUndefined()
    expect(empty.rows.every((row) => row.share === 0)).toBe(true)
  })
})

describe('priceExampleFromQuote', () => {
  it('reads the vote and the signed results report from a priced answer', () => {
    expect(priceExampleFromQuote(200, makeQuote({ base: 10900, signedCertificate: 3900 }))).toEqual({
      voters: 200,
      voteCents: 10900,
      reportCents: 3900,
    })
  })

  it('gives no example for a free vote, a vote priced on request or an answer without the report', () => {
    expect(priceExampleFromQuote(20, makeQuote({ base: 0, signedCertificate: 3900 }))).toBeNull()
    expect(priceExampleFromQuote(60000, QUOTE_ONLY)).toBeNull()
    expect(priceExampleFromQuote(200, makeQuote({ base: 10900 }))).toBeNull()
  })
})
