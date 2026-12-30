// Fills content/developers/ from vocdoni/vocdoni-docs before dev, build and test: from the checkout DOCS_DIR, else at
// the commit DOCS_REF (40 hex), else at the commit vocdoni.io serves. CI must set one of the two variables.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { changelogDoc } from '../lib/docs/changelog.mjs'

export const DOCS_REPO = 'vocdoni/vocdoni-docs'
export const SITES = { stg: 'https://stg.vocdoni.net', lts: 'https://vocdoni.io' }
export const SHA_RE = /^[0-9a-f]{40}$/
// The `version` of a release manifest: a semver tag, or the commit while a component has none.
export const VERSION_RE = /^(?:[0-9a-f]{40}|v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join('content', 'developers')
const SOURCE_RE =
  /^(?:docs\/[a-z]{2}(?:-[a-z]{2})?\/[A-Za-z0-9][A-Za-z0-9._-]*|changelog\/[a-z0-9]+(?:-[a-z0-9]+)*)\.md$/

const timeout = () => AbortSignal.timeout(30_000)

/** The environment without the variables that point git at another repository than -C, as it sets them for hooks. */
export function gitEnv(env = process.env) {
  const { GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY, GIT_PREFIX, ...rest } = env
  return rest
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', timeout: 60_000, env: gitEnv() })

/** Clones vocdoni-docs with its tags into `dir` at `sha`, which may be the head of a pull request. */
function clone(url, sha, dir) {
  git('clone', '-q', '--no-checkout', url, dir)
  git('-C', dir, 'fetch', '-q', url, sha)
  git('-C', dir, 'checkout', '-q', '--detach', sha)
}

/** The version tags a checkout descends from, oldest first, as changelogDoc takes them. None outside a git repository. */
export function docsTags(dir) {
  if (!existsSync(path.join(dir, '.git'))) return []
  const format = '--format=%(refname:short)%09%(creatordate:short)%09%(contents:subject)'
  const lines = git('-C', dir, 'for-each-ref', '--merged=HEAD', '--sort=version:refname', format, 'refs/tags/v*')
  return lines.split('\n').flatMap((line) => {
    const [tag, date, message] = line.split('\t')
    if (!/^v\d+\.\d+\.\d+$/.test(tag)) return []
    const files = git('-C', dir, 'ls-tree', '--name-only', `refs/tags/${tag}`, 'changelog/').split('\n')
    return [{ date, message, files: files.filter((file) => SOURCE_RE.test(file)) }]
  })
}

/** The markdown of a checkout by repo path. Anything but a regular file under docs/ or changelog/ is ignored. */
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
  pages.set('docs/en/changelog.md', changelogDoc(changelog, source.tags, source.api_version))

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

/** What content/developers/ holds, or null when its pages are gone. A DOCS_DIR copy has no commit or version. */
export function readSource(root = ROOT) {
  if (!existsSync(path.join(root, OUT, 'docs/en/overview.md'))) return null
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

export async function fetchDocs({
  env = process.env,
  root = ROOT,
  fetchImpl = fetch,
  repoUrl = `https://github.com/${DOCS_REPO}.git`,
  warn = console.warn,
} = {}) {
  if (env.DOCS_DIR) {
    const dir = path.resolve(env.DOCS_DIR)
    writeDocs(markdownFromDir(dir), { docs_sha: null, api_version: null, tags: docsTags(dir) }, root)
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
    // A copy without tags has a changelog page built without them.
    if (current?.tags && current.docs_sha === source.docs_sha && current.api_version === source.api_version) return
    const dir = mkdtempSync(path.join(tmpdir(), 'vocdoni-docs-'))
    try {
      clone(repoUrl, source.docs_sha, dir)
      writeDocs(markdownFromDir(dir), { ...source, tags: docsTags(dir) }, root)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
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
