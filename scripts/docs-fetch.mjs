// Fills content/developers/ from vocdoni/vocdoni-docs before dev, build and test: from the checkout DOCS_DIR, else at
// the commit DOCS_REF (40 hex), else at the commit vocdoni.io serves. CI must set one of the two variables.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { changelogDoc } from '../lib/docs/changelog.mjs'

export const DOCS_REPO = 'vocdoni/vocdoni-docs'
export const SITES = { stg: 'https://stg.vocdoni.net', lts: 'https://vocdoni.io' }
export const SHA_RE = /^[0-9a-f]{40}$/
// The `version` of a release manifest: a semver tag, or the commit while a component has none.
export const VERSION_RE = /^(?:[0-9a-f]{40}|v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join('content', 'developers')
const SOURCE_RE =
  /^(?:docs\/[a-z]{2}(?:-[a-z]{2})?|changelog\/[A-Za-z0-9][A-Za-z0-9.-]*)\/[A-Za-z0-9][A-Za-z0-9._-]*\.md$/

const timeout = () => AbortSignal.timeout(30_000)

/** The markdown of a GitHub tarball by repo path. Anything but a regular file under docs/ or changelog/ is ignored. */
export function markdownFromTarball(archive) {
  const tar = gunzipSync(archive)
  const files = new Map()
  let longName = null
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const header = tar.subarray(at, at + 512)
    const field = (from, to) => header.toString('utf8', from, to).split('\0')[0]
    const size = parseInt(field(124, 136), 8) || 0
    const type = String.fromCharCode(header[156])
    const body = tar.subarray(at + 512, at + 512 + size)
    at += 512 + Math.ceil(size / 512) * 512
    // Paths over 100 bytes come in a pax record before their file.
    if (type === 'x') longName = /^\d+ path=(.*)$/m.exec(body.toString('utf8'))?.[1] ?? null
    if (type === 'x' || type === 'g') continue
    const prefix = field(345, 500)
    const name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100))
    longName = null
    // GitHub puts everything under one <repo>-<sha>/ folder.
    const file = name.slice(name.indexOf('/') + 1)
    if ((type === '0' || type === '\0') && SOURCE_RE.test(file)) files.set(file, body.toString('utf8'))
  }
  return files
}

/** The same map from a checkout. */
export function markdownFromDir(dir) {
  const files = new Map()
  for (const top of ['docs', 'changelog']) {
    if (!existsSync(path.join(dir, top))) continue
    for (const entry of readdirSync(path.join(dir, top), { recursive: true, withFileTypes: true })) {
      const full = path.join(entry.parentPath, entry.name)
      const file = path.relative(dir, full).split(path.sep).join('/')
      if (entry.isFile() && SOURCE_RE.test(file)) files.set(file, readFileSync(full, 'utf8'))
    }
  }
  return files
}

/** Makes content/developers/ hold `files`, the generated changelog page and `source`. Unchanged files are not touched. */
export function writeDocs(files, source, root = ROOT) {
  const pages = new Map([...files].filter(([file]) => file.startsWith('docs/')))
  if (!pages.has('docs/en/overview.md')) throw new Error('the docs source has no docs/en/overview.md')
  const changelog = Object.fromEntries([...files].filter(([file]) => file.startsWith('changelog/')))
  pages.set('docs/en/changelog.md', changelogDoc(changelog))

  const out = path.join(root, OUT)
  for (const file of markdownFromDir(out).keys()) if (!pages.has(file)) rmSync(path.join(out, file))
  for (const [file, text] of pages) {
    const target = path.join(out, file)
    if (existsSync(target) && readFileSync(target, 'utf8') === text) continue
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, text)
  }
  writeFileSync(path.join(out, 'source.json'), `${JSON.stringify(source)}\n`)
}

/** What content/developers/ holds, or null when it is empty. Both fields are null for a DOCS_DIR copy. */
export function readSource(root = ROOT) {
  try {
    return JSON.parse(readFileSync(path.join(root, OUT, 'source.json'), 'utf8'))
  } catch {
    return null
  }
}

/** The docs commit and saas-backend version a site serves, or null when apply never deployed it. */
export async function siteVersion(url, fetchImpl = fetch) {
  let response
  try {
    response = await fetchImpl(`${url}/version.json`, { signal: timeout() })
  } catch (error) {
    // Rollout only: stg.vocdoni.net has no DNS record until its site exists.
    if (url === SITES.stg && error?.cause?.code === 'ENOTFOUND') return null
    throw new Error(`${url}/version.json: ${error.message}`)
  }
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${url}/version.json answered ${response.status}`)
  const version = await response.json().catch(() => null)
  if (version?.schema !== 1 || !SHA_RE.test(version.docs_sha ?? '') || !VERSION_RE.test(version.api_version ?? '')) {
    throw new Error(`${url}/version.json is not valid`)
  }
  return { docs_sha: version.docs_sha, api_version: version.api_version }
}

/** GET on the GitHub API as text; GITHUB_TOKEN, when set, lifts the anonymous rate limit of shared runners. */
export async function github(pathname, accept, fetchImpl = fetch) {
  const token = process.env.GITHUB_TOKEN
  const headers = { accept, ...(token ? { authorization: `Bearer ${token}` } : {}) }
  const response = await fetchImpl(`https://api.github.com/${pathname}`, { headers, signal: timeout() })
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${pathname}`)
  return response.text()
}

export async function docsHead(fetchImpl = fetch) {
  const sha = (await github(`repos/${DOCS_REPO}/commits/main`, 'application/vnd.github.sha', fetchImpl)).trim()
  if (!SHA_RE.test(sha)) throw new Error(`cannot resolve ${DOCS_REPO} main`)
  return sha
}

export async function fetchDocs({ env = process.env, root = ROOT, fetchImpl = fetch, warn = console.warn } = {}) {
  if (env.DOCS_DIR) {
    writeDocs(markdownFromDir(path.resolve(env.DOCS_DIR)), { docs_sha: null, api_version: null }, root)
    return
  }
  const ci = env.CI === 'true'
  if (ci && !env.DOCS_REF) throw new Error('CI must set DOCS_REF or DOCS_DIR')
  if (env.DOCS_REF && !SHA_RE.test(env.DOCS_REF)) throw new Error('DOCS_REF is not a full 40-character commit')
  if (env.API_VERSION && !VERSION_RE.test(env.API_VERSION)) throw new Error('API_VERSION is not a tag or a full commit')

  const current = readSource(root)
  try {
    let source = env.DOCS_REF
      ? { docs_sha: env.DOCS_REF, api_version: env.API_VERSION || null }
      : await siteVersion(SITES.lts, fetchImpl)
    if (!source) {
      warn(`docs-fetch: ${SITES.lts} has no version.json; using the head of ${DOCS_REPO}`)
      source = { docs_sha: await docsHead(fetchImpl), api_version: null }
    }
    if (current?.docs_sha === source.docs_sha && current.api_version === source.api_version) return
    const url = `https://codeload.github.com/${DOCS_REPO}/tar.gz/${source.docs_sha}`
    const response = await fetchImpl(url, { signal: timeout() })
    if (!response.ok) throw new Error(`${url} answered ${response.status}`)
    writeDocs(markdownFromTarball(Buffer.from(await response.arrayBuffer())), source, root)
  } catch (error) {
    if (ci || !current) {
      throw new Error(
        `cannot get the developer docs: ${error.message}. DOCS_DIR=<vocdoni-docs checkout> uses a local copy.`
      )
    }
    warn(`docs-fetch: ${error.message}; keeping the local copy`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fetchDocs().catch((error) => {
    console.error(`docs-fetch: ${error.message}`)
    process.exit(1)
  })
}
