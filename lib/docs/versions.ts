import { SITE_ENVIRONMENT, type DevelopersEnvironment } from '@/lib/developers'

// The documentation versions of /developers/docs: `production`, the one baked into this build, and `try`, fetched at
// runtime from the vocdoni-docs commit the public test environment runs. STG is internal and never listed.

export interface DocsVersion {
  id: string
  labelKey: string
  labelDefault: string
  // The SaaS environment the version's examples and {{TOKEN}} API URLs point at.
  environment: DevelopersEnvironment
  /** Fetched by the browser instead of baked. */
  remote?: boolean
  /** The vocdoni-docs commit of a remote version, once its deployment record is read. */
  ref?: string
  /** The saas-backend version these docs describe. */
  apiVersion?: string | null
}

/** The newest deployment of vocdoni-docs in an environment, recorded by vocdoni-infra's apply. */
export interface DocsDeployment {
  sha: string
  apiVersion: string | null
}

export const DOCS_GITHUB_REPO = 'vocdoni/vocdoni-docs'

const BAKED_SHA = typeof __DOCS_SHA__ !== 'undefined' ? __DOCS_SHA__ : null
const BAKED_API_VERSION = typeof __API_VERSION__ !== 'undefined' ? __API_VERSION__ : null

export const DOCS_VERSIONS: DocsVersion[] = [
  {
    id: 'production',
    labelKey: 'developers.docs.version.production',
    labelDefault: 'Production',
    environment: 'production',
    apiVersion: BAKED_API_VERSION,
  },
  {
    id: 'try',
    labelKey: 'developers.docs.version.try',
    labelDefault: 'TRY',
    environment: 'try',
    remote: true,
  },
]

export const DOCS_VERSION_DEFAULT: DocsVersion = DOCS_VERSIONS[0]

// The dev and staging sites bake other docs than production's, so "Production" would be a wrong label there.
export const DOCS_SELECTOR_ENABLED = SITE_ENVIRONMENT !== 'stg' && SITE_ENVIRONMENT !== 'dev'

// Shared `?version=stage` links and stored selections open TRY.
const ALIASES: Record<string, string> = { stage: 'try' }

export function getDocsVersion(id: string): DocsVersion | undefined {
  return DOCS_VERSIONS.find((version) => version.id === (ALIASES[id] ?? id))
}

export function isRemoteVersion(version: DocsVersion): boolean {
  return version.remote === true
}

/** The versions a reader can pick: TRY only when its record was read and its docs differ from the baked ones. */
export function selectableVersions(tryDocs: DocsDeployment | null | undefined, bakedSha = BAKED_SHA): DocsVersion[] {
  return DOCS_VERSIONS.flatMap((version) => {
    if (!isRemoteVersion(version)) return [version]
    if (!tryDocs || tryDocs.sha === bakedSha) return []
    return [{ ...version, ref: tryDocs.sha, apiVersion: tryDocs.apiVersion }]
  })
}
