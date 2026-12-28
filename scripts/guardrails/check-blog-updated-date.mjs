/**
 * Guardrail: require updatedDate when a blog post's body changes significantly.
 *
 * For every content/blog/<locale>/<slug>.mdoc changed between HEAD and the merge base with
 * origin/main (overridable via GUARDRAIL_BASE env var), fail when:
 *   - the body text changed by more than 20 words (links, image URLs, heading levels excluded)
 *   - AND the frontmatter updatedDate field did not change
 *
 * New files (not present in the base) always pass.
 * Deleted files are skipped.
 * When the base ref cannot be found (shallow clone), print a notice and pass.
 */

import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { countChangedWords, parseBlogFile } from './lib-blog-freshness.mjs'

const WORD_DIFF_THRESHOLD = 20
// Matches content/blog/<locale>/<slug>.mdoc - exactly two path segments after content/blog/
const BLOG_FILE_RE = /^content\/blog\/[^/]+\/[^/]+\.mdoc$/

const base = (process.env.GUARDRAIL_BASE ?? 'origin/main').trim()

// Resolve merge base; exit cleanly when the ref is not reachable (e.g. shallow clone).
let mergeBase
try {
  mergeBase = execSync(`git merge-base HEAD "${base}"`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
} catch {
  console.log(
    `[blog-updated-date] Cannot resolve base ref "${base}" (shallow clone or missing remote branch). Skipping.`
  )
  process.exit(0)
}

// Collect changed .mdoc files in the blog tree.
const changed = execSync(`git diff --name-only --diff-filter=ACMR "${mergeBase}" HEAD`, {
  encoding: 'utf8',
})
  .split('\n')
  .map((f) => f.trim())
  .filter((f) => BLOG_FILE_RE.test(f))

if (!changed.length) {
  console.log('[blog-updated-date] No blog post files changed. Check passed.')
  process.exit(0)
}

const failures = []

for (const relPath of changed) {
  // Skip files that no longer exist on disk (edge case: renamed into the blog tree).
  const absPath = path.resolve(relPath)
  if (!fs.existsSync(absPath)) continue

  // Try to get the base version; if the file did not exist in base it is new - pass.
  let oldContent
  try {
    oldContent = execSync(`git show "${mergeBase}:${relPath}"`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  } catch {
    // New file - no previous version to compare against.
    continue
  }

  const newContent = fs.readFileSync(absPath, 'utf8')
  const { updatedDate: oldDate, body: oldBody } = parseBlogFile(oldContent)
  const { updatedDate: newDate, body: newBody } = parseBlogFile(newContent)

  const wordDiff = countChangedWords(oldBody, newBody)
  const dateChanged = oldDate !== newDate

  if (wordDiff > WORD_DIFF_THRESHOLD && !dateChanged) {
    failures.push({ file: relPath, wordDiff })
  }
}

if (failures.length > 0) {
  console.error(
    '[blog-updated-date] The following blog posts have significant body changes but no updatedDate update:\n'
  )
  for (const { file, wordDiff } of failures) {
    console.error(`  ${file}  (~${wordDiff} words changed)`)
  }
  console.error("\nSet updatedDate in each post's frontmatter to today's date (YYYY-MM-DD), then commit again.")
  process.exit(1)
}

console.log(`[blog-updated-date] Check passed for ${changed.length} changed blog file(s).`)
