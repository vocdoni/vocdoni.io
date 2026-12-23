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
// list, sources -> DocFileMap, cache envelope handling) and the thin async
// wrapper that performs the requests, so everything but the network hop is
// unit-testable without mocking fetch.
//
// This file must stay importable from the browser: it holds no markdown
// machinery and imports the pipeline for types only.
// ---------------------------------------------------------------------------

// vocdoni-docs keeps docs/ and changelog/ at its root; the pipeline's keys put them under this folder.
const KEY_PREFIX = '/content/developers/'
const SOURCE_RE = /^(?:docs\/[a-z]{2}(?:-[a-z]{2})?|changelog\/(?!unreleased\/)[^/]+)\/[^/]+\.md$/

const GITHUB_API_BASE = 'https://api.github.com'
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com'

// GitHub raw is served through a CDN with a ~5 minute cache, so a shorter TTL
// here would only add requests that return the same bytes. The product promise
// is "deploy the docs to TRY, reload the page a few minutes later".
export const DOCS_REMOTE_CACHE_TTL_MS = 5 * 60 * 1000

const CACHE_KEY_PREFIX = 'docs-remote-files:'

// --- Failures ---------------------------------------------------------------

// `not-found` means the commit (or its docs folder) does not exist. Everything else is `network`.
export type DocsRemoteErrorKind = 'not-found' | 'network'

export class DocsRemoteError extends Error {
  readonly kind: DocsRemoteErrorKind
  readonly status?: number

  constructor(kind: DocsRemoteErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'DocsRemoteError'
    this.kind = kind
    this.status = status
  }
}

export const isDocsRemoteError = (error: unknown): error is DocsRemoteError => error instanceof DocsRemoteError

// Any non-`DocsRemoteError` rejection (an abort, a thrown TypeError from fetch)
// is a network failure as far as the UI is concerned.
export const docsRemoteErrorKind = (error: unknown): DocsRemoteErrorKind =>
  isDocsRemoteError(error) ? error.kind : 'network'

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

interface CacheEntry {
  at: number
  files: DocFileMap
}

export interface DocsCacheOptions {
  /** Defaults to `window.sessionStorage`; pass `null` to skip persistent caching. */
  storage?: DocsCacheStorage | null
  /** Injectable clock, defaults to `Date.now()`. */
  now?: number
  ttlMs?: number
}

// Per-commit in-memory memo, so switching pages (or back and forth between
// versions) never re-parses the sessionStorage envelope.
const memo = new Map<string, CacheEntry>()

export const docsCacheKey = (ref: string): string => `${CACHE_KEY_PREFIX}${ref}`

// Reading `window.sessionStorage` can itself throw (blocked cookies/storage), so
// the access - not just the get/set - lives inside the try.
function defaultStorage(): DocsCacheStorage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

const resolveStorage = (options: DocsCacheOptions): DocsCacheStorage | null =>
  options.storage === undefined ? defaultStorage() : options.storage

const isFresh = (entry: CacheEntry, now: number, ttlMs: number) => now - entry.at >= 0 && now - entry.at < ttlMs

/**
 * Returns the cached file map for a commit when it is still within the TTL.
 * Every storage access is guarded: a throwing, missing or corrupted entry is
 * reported as a miss so the caller falls back to the network.
 */
export function readCachedDocFiles(ref: string, options: DocsCacheOptions = {}): DocFileMap | null {
  const now = options.now ?? Date.now()
  const ttlMs = options.ttlMs ?? DOCS_REMOTE_CACHE_TTL_MS

  const memoized = memo.get(ref)
  if (memoized && isFresh(memoized, now, ttlMs)) return memoized.files
  if (memoized) memo.delete(ref)

  const storage = resolveStorage(options)
  if (!storage) return null

  let serialized: string | null = null
  try {
    serialized = storage.getItem(docsCacheKey(ref))
  } catch {
    return null
  }
  if (!serialized) return null

  let entry: CacheEntry
  try {
    const parsed = JSON.parse(serialized) as Partial<CacheEntry>
    if (typeof parsed?.at !== 'number' || !parsed.files || typeof parsed.files !== 'object') return null
    entry = { at: parsed.at, files: parsed.files as DocFileMap }
  } catch {
    return null
  }

  if (!isFresh(entry, now, ttlMs)) {
    try {
      storage.removeItem(docsCacheKey(ref))
    } catch {
      // Nothing to do if the entry cannot be evicted; the TTL check above already rejected it.
    }
    return null
  }

  memo.set(ref, entry)
  return entry.files
}

/**
 * Caches a file map for a commit in memory and (best effort) in sessionStorage.
 * Quota and serialization failures are swallowed - the memo still holds it.
 */
export function writeCachedDocFiles(ref: string, files: DocFileMap, options: DocsCacheOptions = {}): void {
  const at = options.now ?? Date.now()
  memo.set(ref, { at, files })

  const storage = resolveStorage(options)
  if (!storage) return
  try {
    storage.setItem(docsCacheKey(ref), JSON.stringify({ at, files }))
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
  signal?: AbortSignal
}

const resolveFetch = (options: FetchRemoteDocsOptions): FetchLike => {
  const impl = options.fetch ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined)
  if (!impl) throw new DocsRemoteError('network', 'fetch is unavailable in this environment')
  return impl
}

async function request(impl: FetchLike, url: string, signal?: AbortSignal): Promise<Response> {
  let response: Response
  try {
    response = await impl(url, { signal })
  } catch (error) {
    throw new DocsRemoteError('network', `Request to ${url} failed: ${(error as Error)?.message ?? 'unknown error'}`)
  }
  if (!response.ok) {
    throw new DocsRemoteError(
      response.status === 404 ? 'not-found' : 'network',
      `Request to ${url} failed with ${response.status}`,
      response.status
    )
  }
  return response
}

/**
 * Lists and downloads every documentation markdown file at a commit and returns
 * it as a `DocFileMap` keyed the same way as the build-time content glob.
 *
 * Results are cached per commit (in-module memo + sessionStorage, ~5 min TTL).
 * Throws a `DocsRemoteError`: `not-found` when the commit or its docs folder is
 * missing, `network` for everything else.
 */
export async function fetchRemoteDocFiles(ref: string, options: FetchRemoteDocsOptions = {}): Promise<DocFileMap> {
  const cached = readCachedDocFiles(ref, options)
  if (cached) return cached

  const impl = resolveFetch(options)
  const treeResponse = await request(impl, treeUrl(ref), options.signal)

  let payload: unknown
  try {
    payload = await treeResponse.json()
  } catch {
    throw new DocsRemoteError('network', `Could not parse the git tree listing for "${ref}"`)
  }

  const entries = docFilesFromTree(payload, ref)
  if (!entries.length) {
    throw new DocsRemoteError('not-found', `Commit "${ref}" has no documentation content`)
  }

  const sources = await Promise.all(
    entries.map(async (entry) => {
      const response = await request(impl, entry.url, options.signal)
      return { path: entry.path, source: await response.text() }
    })
  )

  const files = toDocFileMap(sources)
  writeCachedDocFiles(ref, files, options)
  return files
}

// --- Which commit an environment runs ---------------------------------------

const DEPLOYMENT_KEY_PREFIX = 'docs-deployment:'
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
 * The docs an environment runs, cached like the files above. Null when unknown: the reader then keeps the baked docs,
 * so this never rejects.
 */
export async function fetchDocsDeployment(
  environment: string,
  options: FetchRemoteDocsOptions = {}
): Promise<DocsDeployment | null> {
  const storage = resolveStorage(options)
  const now = options.now ?? Date.now()
  const key = DEPLOYMENT_KEY_PREFIX + environment
  try {
    const cached = JSON.parse(storage?.getItem(key) ?? 'null') as { at: number; deployment: DocsDeployment } | null
    const age = cached ? now - cached.at : -1
    if (cached && age >= 0 && age < DOCS_REMOTE_CACHE_TTL_MS && SHA_RE.test(cached.deployment.sha))
      return cached.deployment
  } catch {
    // A blocked storage or a corrupted entry is a miss.
  }
  try {
    const response = await request(resolveFetch(options), deploymentsUrl(environment), options.signal)
    const deployment = deploymentFrom(await response.json())
    try {
      if (deployment) storage?.setItem(key, JSON.stringify({ at: now, deployment }))
    } catch {
      // A full storage only costs another request on the next page load.
    }
    return deployment
  } catch (error) {
    console.warn('[docs-version] cannot tell which docs run in', environment, error)
    return null
  }
}
