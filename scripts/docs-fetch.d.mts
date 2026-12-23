export type DocsSource = { docs_sha: string | null; api_version: string | null }
type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export const DOCS_REPO: string
export const SITES: { stg: string; lts: string }
export const SHA_RE: RegExp
export const VERSION_RE: RegExp
export function markdownFromTarball(archive: Uint8Array): Map<string, string>
export function markdownFromDir(dir: string): Map<string, string>
export function writeDocs(files: Map<string, string>, source: DocsSource, root?: string): void
export function readSource(root?: string): DocsSource | null
export function siteVersion(
  url: string,
  fetchImpl?: FetchLike
): Promise<{ docs_sha: string; api_version: string } | null>
export function github(pathname: string, accept: string, fetchImpl?: FetchLike): Promise<string>
export function docsHead(fetchImpl?: FetchLike): Promise<string>
export function fetchDocs(options?: {
  env?: Record<string, string | undefined>
  root?: string
  fetchImpl?: FetchLike
  warn?: (message: string) => void
}): Promise<void>
