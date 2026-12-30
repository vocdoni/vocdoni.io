import type { DocFileMap } from '@/lib/docs/pipeline'
import { DOCS_GITHUB_REPO, type DocsDeployment } from '@/lib/docs/versions'

// ---------------------------------------------------------------------------
// Client-side fetch layer for the documentation versions that are not baked.
//
// A remote version (see lib/docs/versions.ts) points at a commit of
// vocdoni-docs. Its markdown is listed through the GitHub tree API and downloaded from
// raw.githubusercontent.com, then handed to the pure pipeline in
// lib/docs/pipeline.ts as a `DocFileMap`. Both origins are allowlisted in the
// CSP connect-src (see plugins/well-known.ts).
//
// The module is deliberately split into pure mapping helpers (tree JSON -> file
// list, sources -> DocFileMap, cache handling) and the thin async
// wrapper that performs the requests, so everything but the network hop is
// unit-testable without mocking fetch.
//
// This file must stay importable from the browser: it holds no markdown
// machinery and imports the pipeline for types only.
// ---------------------------------------------------------------------------

// vocdoni-docs keeps docs/ and changelog/ at its root; the pipeline's keys put them under this folder.
const KEY_PREFIX = '/content/developers/'
const SOURCE_RE = /^(?:docs\/[a-z]{2}(?:-[a-z]{2})?\/[^/]+|changelog\/[a-z0-9]+(?:-[a-z0-9]+)*)\.md$/

const GITHUB_API_BASE = 'https://api.github.com'
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com'

const CACHE_KEY_PREFIX = 'docs-remote-files:'

// --- Pure mapping -----------------------------------------------------------

export interface RemoteDocFile {
  /** Repo-relative path, e.g. `docs/en/quickstart.md`. */
  path: string
  /** Absolute raw.githubusercontent.com URL for that path at the commit. */
  url: string
}

/** Raw URL for one repo-relative path at a commit. */
export function rawDocUrl(ref: string, path: string): string {
  return `${GITHUB_RAW_BASE}/${DOCS_GITHUB_REPO}/${encodeURIComponent(ref)}/${path}`
}

/** Repo-relative path of the doc for a locale + slug. */
export function remoteDocPath(locale: string, slug: string): string {
  return `docs/${locale}/${slug}.md`
}

/** GitHub tree API endpoint listing every blob at a commit. */
export function treeUrl(ref: string): string {
  return `${GITHUB_API_BASE}/repos/${DOCS_GITHUB_REPO}/git/trees/${encodeURIComponent(ref)}?recursive=1`
}

interface GitTreeResponse {
  tree?: unknown
  truncated?: boolean
}

/**
 * Maps a GitHub tree API payload to the docs markdown blobs it contains.
 * Pure: the ref is only used to build the raw URLs.
 *
 * A truncated listing (very large repos) simply yields fewer files; the docs
 * folder sorts early enough that this repo never hits the limit.
 */
export function docFilesFromTree(payload: unknown, ref: string): RemoteDocFile[] {
  const tree = (payload as GitTreeResponse | null)?.tree
  if (!Array.isArray(tree)) return []

  const files: RemoteDocFile[] = []
  for (const entry of tree) {
    if (!entry || typeof entry !== 'object') continue
    const node = entry as { path?: unknown; type?: unknown }
    if (node.type !== 'blob') continue
    const path = node.path
    if (typeof path !== 'string') continue
    if (!SOURCE_RE.test(path)) continue
    files.push({ path, url: rawDocUrl(ref, path) })
  }
  return files
}

/**
 * Builds the `DocFileMap` the pipeline expects. Keys are the repo-relative
 * paths under KEY_PREFIX, matching the build-time `import.meta.glob` keys
 * (`/content/developers/docs/en/quickstart.md`).
 */
export function toDocFileMap(entries: Array<{ path: string; source: string }>): DocFileMap {
  const files: DocFileMap = {}
  for (const entry of entries) {
    files[KEY_PREFIX + entry.path] = entry.source
  }
  return files
}

// --- Cache ------------------------------------------------------------------

export interface DocsCacheStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface DocsCacheOptions {
  /** Defaults to the browser's; pass `null` to skip persistent caching. */
  storage?: DocsCacheStorage | null
}

// Per-commit in-memory memo, so switching pages (or back and forth between
// versions) never re-parses the sessionStorage entry.
const memo = new Map<string, DocFileMap>()

export const docsCacheKey = (ref: string): string => `${CACHE_KEY_PREFIX}${ref}`

// Reading `window.sessionStorage` can itself throw (blocked cookies/storage), so
// the access - not just the get/set - lives inside the try.
function defaultStorage(area: 'sessionStorage' | 'localStorage'): DocsCacheStorage | null {
  if (typeof window === 'undefined') return null
  try {
    return window[area]
  } catch {
    return null
  }
}

const resolveStorage = (
  options: DocsCacheOptions,
  area: 'sessionStorage' | 'localStorage' = 'sessionStorage'
): DocsCacheStorage | null => (options.storage === undefined ? defaultStorage(area) : options.storage)

/**
 * Returns the cached file map of a commit; its content never changes, so an entry does not expire.
 * Every storage access is guarded: a throwing, missing or corrupted entry is
 * reported as a miss so the caller falls back to the network.
 */
export function readCachedDocFiles(ref: string, options: DocsCacheOptions = {}): DocFileMap | null {
  const memoized = memo.get(ref)
  if (memoized) return memoized

  try {
    const files = JSON.parse(resolveStorage(options)?.getItem(docsCacheKey(ref)) ?? 'null') as DocFileMap | null
    if (!files || typeof files !== 'object') return null
    memo.set(ref, files)
    return files
  } catch {
    return null
  }
}

/**
 * Caches a file map for a commit in memory and (best effort) in sessionStorage.
 * Quota and serialization failures are swallowed - the memo still holds it.
 */
export function writeCachedDocFiles(ref: string, files: DocFileMap, options: DocsCacheOptions = {}): void {
  memo.set(ref, files)
  try {
    resolveStorage(options)?.setItem(docsCacheKey(ref), JSON.stringify(files))
  } catch {
    // Quota exceeded or storage disabled: the in-module memo is enough for this session.
  }
}

/** Drops the cached map for a commit (or every commit). Used by tests. */
export function clearCachedDocFiles(ref?: string, options: DocsCacheOptions = {}): void {
  const refs = ref ? [ref] : Array.from(memo.keys())
  for (const name of refs) memo.delete(name)
  const storage = resolveStorage(options)
  if (!storage) return
  for (const name of refs) {
    try {
      storage.removeItem(docsCacheKey(name))
    } catch {
      // ignore
    }
  }
}

// --- Fetching ---------------------------------------------------------------

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface FetchRemoteDocsOptions extends DocsCacheOptions {
  fetch?: FetchLike
  /** Injectable clock, defaults to `Date.now()`. */
  now?: number
  signal?: AbortSignal
}

async function request(url: string, { fetch = globalThis.fetch, signal }: FetchRemoteDocsOptions): Promise<Response> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Request to ${url} failed with ${response.status}`)
  return response
}

/**
 * Lists and downloads every documentation markdown file at a commit and returns
 * it as a `DocFileMap` keyed the same way as the build-time content glob.
 *
 * Results are cached per commit (in-module memo + sessionStorage). Rejects when the commit cannot be listed or
 * downloaded, or has no docs.
 */
export async function fetchRemoteDocFiles(ref: string, options: FetchRemoteDocsOptions = {}): Promise<DocFileMap> {
  const cached = readCachedDocFiles(ref, options)
  if (cached) return cached

  const entries = docFilesFromTree(await (await request(treeUrl(ref), options)).json(), ref)
  if (!entries.length) throw new Error(`Commit "${ref}" has no documentation content`)

  // shortcut: one request per file, changelog entries included; fetch a single bundle when they reach the hundreds.
  const sources = await Promise.all(
    entries.map(async (entry) => ({ path: entry.path, source: await (await request(entry.url, options)).text() }))
  )

  const files = toDocFileMap(sources)
  writeCachedDocFiles(ref, files, options)
  return files
}

// --- Which commit an environment runs ---------------------------------------

const DEPLOYMENT_KEY_PREFIX = 'docs-deployment:'
// Every docs reader asks, and GitHub allows 60 anonymous API requests per hour and address: tabs share the answer,
// failures included. A TRY deploy shows on a reload a few minutes later.
export const DOCS_DEPLOYMENT_TTL_MS = 5 * 60 * 1000
const SHA_RE = /^[0-9a-f]{40}$/

/** `task=deploy` leaves out the per-PR markers vocdoni-infra records in the same environment. */
export function deploymentsUrl(environment: string): string {
  return `${GITHUB_API_BASE}/repos/${DOCS_GITHUB_REPO}/deployments?environment=${environment}&task=deploy&per_page=1`
}

/** The deployment in a GitHub deployments listing, or null when there is none or it names no full commit. */
export function deploymentFrom(listing: unknown): DocsDeployment | null {
  const payload = Array.isArray(listing) ? (listing[0] as { payload?: unknown } | undefined)?.payload : null
  const { sha, api_version: apiVersion } = (payload ?? {}) as { sha?: unknown; api_version?: unknown }
  if (typeof sha !== 'string' || !SHA_RE.test(sha)) return null
  return { sha, apiVersion: typeof apiVersion === 'string' ? apiVersion : null }
}

/**
 * The docs an environment runs, or null when it has no usable record. Rejects when GitHub cannot be read. All three
 * answers are cached for a few minutes.
 */
export async function fetchDocsDeployment(
  environment: string,
  options: FetchRemoteDocsOptions = {}
): Promise<DocsDeployment | null> {
  const storage = resolveStorage(options, 'localStorage')
  const clock = () => options.now ?? Date.now()
  const key = DEPLOYMENT_KEY_PREFIX + environment
  const remember = (answer: { deployment: DocsDeployment | null } | { failed: true }) => {
    try {
      storage?.setItem(key, JSON.stringify({ at: clock(), ...answer }))
    } catch {
      // A full storage only costs another request on the next page load.
    }
  }

  /** The answer some tab got within the TTL, or null. */
  const recall = (): { deployment: DocsDeployment | null; failed?: boolean } | null => {
    try {
      const cached = JSON.parse(storage?.getItem(key) ?? 'null')
      const age = clock() - cached.at
      if (!(age >= 0 && age < DOCS_DEPLOYMENT_TTL_MS)) return null
      return cached.failed || cached.deployment === null || SHA_RE.test(cached.deployment.sha) ? cached : null
    } catch {
      // A blocked storage or a corrupted entry is a miss.
      return null
    }
  }

  const cached = recall()
  if (cached?.failed) throw new Error('GitHub could not be read a few minutes ago')
  if (cached) return cached.deployment

  try {
    const deployment = deploymentFrom(await (await request(deploymentsUrl(environment), options)).json())
    remember({ deployment })
    return deployment
  } catch (error) {
    // Another tab may have read it meanwhile.
    const other = recall()
    if (other && !other.failed) return other.deployment
    remember({ failed: true })
    throw error
  }
}
