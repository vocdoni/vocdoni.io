/**
 * Notifies IndexNow-participating search engines (Bing, Yandex, Naver, Seznam, Yep) that
 * vocdoni.io URLs have changed. A single POST to api.indexnow.org fans out to all of them.
 *
 * Usage:
 *   pnpm indexnow                                  # submit every URL in the live sitemap
 *   pnpm indexnow https://vocdoni.io/en/blog/foo   # submit only the URLs passed as args
 *   pnpm indexnow --sitemap dist/client/sitemap.xml  # read a local/alternate sitemap file
 *   pnpm indexnow --dry-run                         # print what would be sent, submit nothing
 *   pnpm indexnow --compute-changes dist/client <live-url> [--output changes.json]
 *                                                  # compute new/changed URLs vs the live site and
 *                                                  # write them to a file (or print them)
 *   pnpm indexnow --from-file changes.json         # submit the URL list saved by --compute-changes
 *
 * The IndexNow key is the PUBLIC key file served at the domain root (public/<key>.txt). It is
 * auto-detected from that file, or overridden with INDEXNOW_KEY. It is not a secret - it is
 * literally hosted at ${SITE_URL}/<key>.txt so engines can verify ownership.
 *
 * The site host and key location are derived from SITE_URL (defaults to https://vocdoni.io).
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { changedUrls, hashText, newUrls, stripHtml, urlsToSubmit } from './lib/page-diff.ts'

const ENDPOINT = 'https://api.indexnow.org/indexnow'
const MAX_URLS_PER_REQUEST = 10_000 // IndexNow hard limit per POST.
const COMPUTE_CHANGES_CONCURRENCY = 8 // parallel live-page fetches
const COMPUTE_CHANGES_FETCH_TIMEOUT = 10_000 // ms per live-page fetch

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const siteUrl = (process.env.SITE_URL ?? 'https://vocdoni.io').replace(/\/+$/, '')
const host = new URL(siteUrl).host

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')

// Flag-value index bookkeeping to avoid treating flag arguments as explicit URLs.
const sitemapFlagIdx = args.indexOf('--sitemap')
const computeChangesFlagIdx = args.indexOf('--compute-changes')
const fromFileFlagIdx = args.indexOf('--from-file')
const outputFlagIdx = args.indexOf('--output')

const sitemapValueIdx = sitemapFlagIdx === -1 ? -1 : sitemapFlagIdx + 1
if (sitemapFlagIdx !== -1 && (!args[sitemapValueIdx] || args[sitemapValueIdx].startsWith('--'))) {
  console.error('--sitemap requires a following path or URL.')
  process.exit(1)
}

// Indices that belong to flag arguments (not explicit URLs).
const flagValueIndices = new Set<number>()
if (sitemapValueIdx !== -1) flagValueIndices.add(sitemapValueIdx)
if (fromFileFlagIdx !== -1) flagValueIndices.add(fromFileFlagIdx + 1)
if (computeChangesFlagIdx !== -1) {
  flagValueIndices.add(computeChangesFlagIdx + 1)
  flagValueIndices.add(computeChangesFlagIdx + 2)
}
if (outputFlagIdx !== -1) flagValueIndices.add(outputFlagIdx + 1)

const sitemapSource = sitemapFlagIdx !== -1 ? args[sitemapValueIdx] : undefined
// Anything that isn't a flag or a flag value is treated as an explicit URL.
const explicitUrls = args.filter((a, i) => !a.startsWith('--') && !flagValueIndices.has(i))

// --- helper functions ---

/** Read the IndexNow key from INDEXNOW_KEY, else from the public/<key>.txt ownership file. */
async function resolveKey(): Promise<string> {
  const fromEnv = process.env.INDEXNOW_KEY?.trim()
  if (fromEnv) return fromEnv

  const publicDir = path.join(root, 'public')
  const entries = await fs.readdir(publicDir).catch(() => [] as string[])
  for (const name of entries) {
    if (!/^[A-Za-z0-9-]{8,128}\.txt$/.test(name)) continue
    const content = (await fs.readFile(path.join(publicDir, name), 'utf8')).trim()
    if (content === name.replace(/\.txt$/, '')) return content
  }
  throw new Error(
    'No IndexNow key found. Set INDEXNOW_KEY or add public/<key>.txt (filename === contents === the key).'
  )
}

/** Extract <loc> URLs from a sitemap, either a local file path or a URL (defaults to the live one). */
async function collectSitemapUrls(source: string | undefined): Promise<string[]> {
  let xml: string
  if (source && !/^https?:\/\//.test(source)) {
    xml = await fs.readFile(path.resolve(source), 'utf8')
  } else {
    // Cache-bust so a CDN (Cloudflare) can't serve a stale sitemap right after a deploy.
    const target = new URL(source ?? `${siteUrl}/sitemap.xml`)
    target.searchParams.set('cb', String(Date.now()))
    const url = target.toString()
    const res = await fetch(url, { cache: 'no-store', headers: { 'cache-control': 'no-cache' } })
    if (!res.ok) throw new Error(`Failed to fetch sitemap (${res.status}) from ${url}`)
    xml = await res.text()
  }
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1])
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * Run `fn` over every item with at most `limit` concurrent executions.
 * Order of execution is not guaranteed; order of results mirrors input order.
 */
async function runConcurrent<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  if (!items.length) return
  const queue = [...items]
  async function worker() {
    while (queue.length) {
      const item = queue.shift()!
      await fn(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

/**
 * Attempt to read the prerendered HTML for `url` from the built dist directory.
 * Tries <path>/index.html then <path>.html. Returns null when neither exists.
 */
async function readBuiltHtml(distDir: string, url: string): Promise<string | null> {
  let urlPath: string
  try {
    urlPath = new URL(url).pathname.replace(/\/+$/, '') || '/'
  } catch {
    return null
  }
  const candidates = [
    path.join(distDir, urlPath, 'index.html'),
    path.join(distDir, urlPath.replace(/^\//, ''), 'index.html'),
    ...(urlPath !== '/' ? [path.join(distDir, urlPath + '.html')] : []),
  ]
  for (const candidate of candidates) {
    try {
      return await fs.readFile(candidate, 'utf8')
    } catch {
      // try next candidate
    }
  }
  return null
}

// --- --compute-changes mode ---

if (computeChangesFlagIdx !== -1) {
  const distDir = args[computeChangesFlagIdx + 1]
  const liveBaseUrl = (args[computeChangesFlagIdx + 2] ?? siteUrl).replace(/\/+$/, '')
  const outputFile = outputFlagIdx !== -1 ? args[outputFlagIdx + 1] : undefined

  if (!distDir || distDir.startsWith('--')) {
    console.error('--compute-changes requires a dist directory path as its first argument.')
    process.exit(1)
  }

  const absDistDir = path.resolve(distDir)
  const builtSitemapPath = path.join(absDistDir, 'sitemap.xml')

  let builtXml: string
  try {
    builtXml = await fs.readFile(builtSitemapPath, 'utf8')
  } catch {
    console.error(`--compute-changes: cannot read built sitemap at ${builtSitemapPath}`)
    process.exit(1)
  }
  const builtUrls = [...builtXml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1])

  // Fetch the live sitemap; fall back to treating all built URLs as new when unavailable.
  let liveUrls: string[]
  const liveSitemapUrl = new URL(`${liveBaseUrl}/sitemap.xml`)
  liveSitemapUrl.searchParams.set('cb', String(Date.now()))
  try {
    const res = await fetch(liveSitemapUrl.toString(), {
      cache: 'no-store',
      headers: { 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const liveXml = await res.text()
    liveUrls = [...liveXml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1])
  } catch (err) {
    console.warn(`--compute-changes: failed to fetch live sitemap (${err}). Treating all built URLs as new.`)
    liveUrls = []
  }

  const addedUrls = newUrls(builtUrls, liveUrls)
  const liveSet = new Set(liveUrls)
  const sharedUrls = builtUrls.filter((u) => liveSet.has(u))

  console.log(
    `--compute-changes: ${builtUrls.length} built, ${liveUrls.length} live, ` +
      `${addedUrls.length} new, ${sharedUrls.length} to compare`
  )

  // Hash built HTML for shared URLs.
  const builtHashes = new Map<string, string>()
  for (const url of sharedUrls) {
    const html = await readBuiltHtml(absDistDir, url)
    if (html !== null) builtHashes.set(url, hashText(stripHtml(html)))
    // Cannot read built file: treat as changed (safe to resubmit)
  }

  // Fetch and hash live pages with bounded concurrency.
  const liveHashes = new Map<string, string>()
  const urlsToFetch = [...builtHashes.keys()]
  await runConcurrent(urlsToFetch, COMPUTE_CHANGES_CONCURRENCY, async (url) => {
    try {
      const res = await fetch(url, {
        headers: { 'cache-control': 'no-cache' },
        signal: AbortSignal.timeout(COMPUTE_CHANGES_FETCH_TIMEOUT),
      })
      if (!res.ok) return // non-200 -> treat as changed
      liveHashes.set(url, hashText(stripHtml(await res.text())))
    } catch {
      // Network error or timeout: treat as changed
    }
  })

  // URLs that could not be read from built also count as "changed" (safe conservative choice).
  const unreadable = sharedUrls.filter((u) => !builtHashes.has(u))
  const submitList = urlsToSubmit([...addedUrls, ...unreadable], changedUrls(builtHashes, liveHashes))

  console.log(`--compute-changes: ${submitList.length} URL(s) to submit`)

  if (outputFile) {
    await fs.writeFile(outputFile, JSON.stringify(submitList, null, 2), 'utf8')
    console.log(`--compute-changes: change list written to ${outputFile}`)
  } else {
    for (const u of submitList) console.log(u)
  }

  process.exit(0)
}

// --- --from-file mode: read pre-computed URL list ---

let fromFileUrls: string[] = []
if (fromFileFlagIdx !== -1) {
  const filePath = args[fromFileFlagIdx + 1]
  if (!filePath || filePath.startsWith('--')) {
    console.error('--from-file requires a following file path.')
    process.exit(1)
  }
  const raw = JSON.parse(await fs.readFile(filePath, 'utf8'))
  if (!Array.isArray(raw)) {
    console.error(`--from-file: expected a JSON array in ${filePath}`)
    process.exit(1)
  }
  fromFileUrls = raw
  if (fromFileUrls.length === 0) {
    console.log('--from-file: change list is empty; nothing to submit.')
    process.exit(0)
  }
}

// --- standard submit flow ---

const key = await resolveKey()
const keyLocation = `${siteUrl}/${key}.txt`

// Priority: --from-file > explicit args > --sitemap / live sitemap
const rawUrls =
  fromFileUrls.length > 0
    ? fromFileUrls
    : explicitUrls.length > 0
      ? explicitUrls
      : await collectSitemapUrls(sitemapSource)

// IndexNow rejects the whole batch (422) if any URL is off-host, so drop foreign hosts loudly.
const urls: string[] = []
for (const u of rawUrls) {
  let parsed: URL
  try {
    parsed = new URL(u)
  } catch {
    console.warn(`skip (invalid URL): ${u}`)
    continue
  }
  if (parsed.host === host) urls.push(u)
  else console.warn(`skip (host mismatch): ${u}`)
}

if (!urls.length) {
  console.error('No URLs to submit.')
  process.exit(1)
}

console.log(`IndexNow: ${urls.length} URL(s) for ${host} (key ${key.slice(0, 6)}…, keyLocation ${keyLocation})`)

if (dryRun) {
  for (const u of urls) console.log(`  ${u}`)
  console.log('--dry-run: nothing submitted.')
  process.exit(0)
}

let failed = false
const batches = chunk(urls, MAX_URLS_PER_REQUEST)
for (const [i, batch] of batches.entries()) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key, keyLocation, urlList: batch }),
  })
  const body = await res.text()
  const label = batches.length > 1 ? `batch ${i + 1}/${batches.length} ` : ''
  // 200 = accepted, 202 = accepted, key validation pending. Anything else is a real problem.
  if (res.status === 200 || res.status === 202) {
    console.log(`✓ ${label}${batch.length} URL(s) accepted (HTTP ${res.status})`)
  } else {
    failed = true
    console.error(`✗ ${label}HTTP ${res.status} ${body || '(no body)'}`)
    if (res.status === 403) console.error(`  → key file not reachable/valid at ${keyLocation}`)
    if (res.status === 422) console.error('  → URLs do not match host, or key schema mismatch')
    if (res.status === 429) console.error('  → rate limited; retry later')
  }
}

process.exit(failed ? 1 : 0)
