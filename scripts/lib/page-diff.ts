/**
 * Pure helpers for computing which pages changed between a built dist/client directory
 * and the currently live site.  No I/O, no network - safe to use in Vitest tests.
 */
import { createHash } from 'node:crypto'

/**
 * Strip all non-visible HTML: the entire <head> block, <script> and <style> blocks,
 * HTML comments, and all remaining tags.  Decode the most common HTML entities and
 * collapse whitespace.
 *
 * The result is the visible text a crawler would index - stable across attribute
 * reorders, class changes, etc.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, '') // drop <head> entirely
    .replace(/<script[\s\S]*?<\/script>/gi, '') // drop <script> blocks
    .replace(/<style[\s\S]*?<\/style>/gi, '') // drop <style> blocks
    .replace(/<!--[\s\S]*?-->/g, '') // drop HTML comments
    .replace(/<[^>]+>/g, ' ') // strip remaining tags
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Hash visible page text.  Uses SHA-1 (fast; collision-resistance is not required here
 * - we only need a stable fingerprint to detect content changes).
 */
export function hashText(text: string): string {
  return createHash('sha1').update(text, 'utf8').digest('hex')
}

/**
 * Returns items present in `built` that are absent from `live` (newly added URLs).
 */
export function newUrls(built: string[], live: string[]): string[] {
  const liveSet = new Set(live)
  return built.filter((u) => !liveSet.has(u))
}

/**
 * Given hash maps for the built pages and the live pages, returns the built URLs whose live
 * hash differs or is missing. Callers pass only URLs both sitemaps list (new URLs come from
 * newUrls()), so a missing live hash means the live fetch failed: resubmitting is the safe
 * choice. A URL present in live but absent from built is ignored (removed pages are not resubmitted).
 */
export function changedUrls(builtHashes: Map<string, string>, liveHashes: Map<string, string>): string[] {
  const changed: string[] = []
  for (const [url, hash] of builtHashes) {
    const liveHash = liveHashes.get(url)
    if (liveHash !== hash) {
      changed.push(url)
    }
  }
  return changed
}

/**
 * Merge new and changed URL lists into a single deduplicated submit list.
 * Returns an empty array when there is nothing to submit.
 */
export function urlsToSubmit(added: string[], changed: string[]): string[] {
  return [...new Set([...added, ...changed])]
}
