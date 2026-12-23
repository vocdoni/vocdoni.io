// Picks the docs commit of a CI build for SITE_ENV (dev, stg, lts or preview), as the step outputs docs_ref, api_version
// and skip. DOCS_SHA and API_VERSION come from a dispatch, or DOCS_SHA alone from a vocdoni-docs run; a preview without
// DOCS_SHA takes the docs of the site DOCS_FROM names, lts or stg.
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

import { DOCS_REPO, docsHead, github, SHA_RE, SITES, siteVersion, VERSION_RE } from './docs-fetch.mjs'

const api = async (path, fetchImpl) =>
  JSON.parse(await github(`repos/${DOCS_REPO}/${path}`, 'application/vnd.github+json', fetchImpl))

async function onReleasableBranch(sha, fetchImpl) {
  const contains = async (base) =>
    ['identical', 'behind'].includes((await api(`compare/${base}...${sha}`, fetchImpl)).status)
  if (await contains('main')) return true
  for (const { object } of await api('git/matching-refs/heads/hotfix/', fetchImpl)) {
    if (await contains(object.sha)) return true
  }
  return false
}

export async function resolveDocs({ siteEnv, docsSha, apiVersion, from }, fetchImpl = fetch) {
  const released = siteEnv === 'stg' || siteEnv === 'lts'
  if (docsSha) {
    if (!SHA_RE.test(docsSha)) throw new Error('docs_sha is not a full 40-character commit')
    if ((released || apiVersion) && !VERSION_RE.test(apiVersion ?? '')) {
      throw new Error('api_version is not a tag or a full commit')
    }
    // GitHub serves a fork's commits under the parent's URLs, so existing is not enough.
    if (released && !(await onReleasableBranch(docsSha, fetchImpl))) {
      throw new Error(`${docsSha} is not on ${DOCS_REPO} main or a hotfix branch`)
    }
    return { docs_ref: docsSha, api_version: apiVersion || '', skip: false }
  }
  if (siteEnv === 'dev') return { docs_ref: await docsHead(fetchImpl), api_version: '', skip: false }

  const site = released ? siteEnv : from
  if (!SITES[site]) throw new Error(`no site to take the docs from: ${site}`)
  const live = await siteVersion(SITES[site], fetchImpl)
  if (live) return { docs_ref: live.docs_sha, api_version: live.api_version, skip: false }
  if (released) return { docs_ref: '', api_version: '', skip: true }
  // Rollout only: no site reports its docs yet.
  return { docs_ref: await docsHead(fetchImpl), api_version: '', skip: false }
}

async function main() {
  const { SITE_ENV, DOCS_SHA, API_VERSION, DOCS_FROM, GITHUB_OUTPUT } = process.env
  const out = await resolveDocs({ siteEnv: SITE_ENV, docsSha: DOCS_SHA, apiVersion: API_VERSION, from: DOCS_FROM })
  if (out.skip)
    console.log(`::warning::${SITES[SITE_ENV]} has no version.json: apply never deployed it, so it is skipped`)
  const lines = Object.entries(out).map(([key, value]) => `${key}=${value}\n`)
  process.stdout.write(lines.join(''))
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, lines.join(''))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`::error::docs-resolve: ${error.message}`)
    process.exit(1)
  })
}
