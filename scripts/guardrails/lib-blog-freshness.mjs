/**
 * Pure helpers for the check-blog-updated-date guardrail.
 * No side effects, no I/O - safe to use in Vitest tests.
 */

/**
 * Strip markdown link targets ([text](url) -> text), image targets (![alt](src) -> alt),
 * emphasis and heading markers, and collapse all whitespace to single spaces.
 *
 * This ensures that edits limited to link URLs, image URLs, or heading levels are not
 * counted as word-level content changes.
 */
export function normalizeBody(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images: keep alt text, drop src
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links: keep anchor text, drop href
    .replace(/^#{1,6}\s+/gm, '') // drop heading markers (## etc.)
    .replace(/[*_~`]+/g, '') // drop emphasis / code-span markers
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Count word tokens in a normalized string (Unicode letters only, lowercased).
 */
export function countWords(text) {
  return (text.toLowerCase().match(/\p{L}+/gu) ?? []).length
}

/**
 * Returns the number of word-level additions plus deletions between textA and textB.
 *
 * Uses a multiset symmetric difference: the sum of absolute differences in word
 * frequency across both texts.  Calling this with the two normalized bodies gives a
 * lower bound on the number of word tokens that were added or removed.
 */
export function countChangedWords(textA, textB) {
  const freqA = buildFreq(tokenize(normalizeBody(textA)))
  const freqB = buildFreq(tokenize(normalizeBody(textB)))

  let diff = 0
  for (const word of new Set([...freqA.keys(), ...freqB.keys()])) {
    diff += Math.abs((freqA.get(word) ?? 0) - (freqB.get(word) ?? 0))
  }
  return diff
}

/**
 * Parse the YAML frontmatter and body from a .mdoc file.
 * Returns { updatedDate: string | undefined, body: string }.
 * If no frontmatter block is found, updatedDate is undefined and body is the full content.
 */
export function parseBlogFile(content) {
  const fmMatch = content.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)/)
  if (!fmMatch) return { updatedDate: undefined, body: content }

  const frontmatter = fmMatch[1]
  const body = fmMatch[2]

  // Handle both quoted ('YYYY-MM-DD') and unquoted (YYYY-MM-DD) values.
  const dateMatch = frontmatter.match(/^updatedDate:\s*(?:'([^']*)'|"([^"]*)"|(\S+))\s*$/m)
  const updatedDate = dateMatch ? (dateMatch[1] ?? dateMatch[2] ?? dateMatch[3]) : undefined

  return { updatedDate, body }
}

// --- internal helpers ---

function tokenize(text) {
  return text.toLowerCase().match(/\p{L}+/gu) ?? []
}

function buildFreq(tokens) {
  const freq = new Map()
  for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1)
  return freq
}
