import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  docsTags,
  fetchDocs,
  gitEnv,
  markdownFromDir,
  readSource,
  siteVersion,
  writeDocs,
} from '@/scripts/docs-fetch.mjs'

const HEAD = 'b'.repeat(40)
let LIVE: Record<string, unknown>

let root: string
let repo: string
let SHA: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'docs-fetch-'))
  repo = mkdtempSync(path.join(tmpdir(), 'docs-repo-'))
  git('init', '-q', '-b', 'main')
  SHA = commit('docs/en/overview.md', '---\ntitle: Overview\n---\nÀ\n')
  LIVE = { schema: 1, env: 'lts', commit: HEAD, build: null, docs_sha: SHA, api_version: 'v4.1.0' }
})
afterEach(() => {
  for (const dir of [root, repo]) rmSync(dir, { recursive: true, force: true })
})

// vocdoni-docs, without the configuration of whoever runs the tests.
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
    encoding: 'utf8',
    env: { ...gitEnv(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_COMMITTER_DATE: '2027-01-12T10:00:00Z' },
  }).trim()
/** Commits one file and returns the commit. */
const commit = (file: string, text: string) => {
  mkdirSync(path.join(repo, path.dirname(file)), { recursive: true })
  writeFileSync(path.join(repo, file), text)
  git('add', '-A')
  git('commit', '-q', '-m', file)
  return git('rev-parse', 'HEAD')
}

/** Answers from `routes` by URL prefix; anything else is a network failure. */
const web = (routes: Record<string, () => Response>) =>
  vi.fn(async (url: string) => {
    const hit = Object.keys(routes).find((prefix) => url.startsWith(prefix))
    if (!hit) throw new TypeError('fetch failed')
    return routes[hit]()
  })
const page = () => readFileSync(path.join(root, 'content/developers/docs/en/overview.md'), 'utf8')

describe('docsTags', () => {
  it('lists the version tags of the history with their changelog entries', () => {
    commit('changelog/README.md', 'no')
    commit('changelog/a.md', 'A')
    git('tag', '-a', 'v1.9.0', '-m', 'API v4.0.0')
    commit('changelog/b.md', 'B')
    git('tag', '-a', 'v1.10.0', '-m', 'API v4.1.0')
    git('tag', 'other')
    const head = commit('changelog/c.md', 'C')
    git('tag', '-a', 'v2.0.0', '-m', 'API v5.0.0')
    git('checkout', '-q', `${head}~1`)
    expect(docsTags(repo)).toEqual([
      { date: '2027-01-12', message: 'API v4.0.0', files: ['changelog/a.md'] },
      { date: '2027-01-12', message: 'API v4.1.0', files: ['changelog/a.md', 'changelog/b.md'] },
    ])
  })

  it('reads the directory it is given, whatever GIT_DIR a hook has', () => {
    commit('changelog/a.md', 'A')
    git('tag', '-a', 'v1.0.0', '-m', 'API v4.0.0')
    vi.stubEnv('GIT_DIR', '/nonexistent')
    try {
      expect(docsTags(repo)).toHaveLength(1)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('finds none outside a git repository', () => expect(docsTags(root)).toEqual([]))
})

describe('markdownFromDir', () => {
  it('ignores symlinks', () => {
    mkdirSync(path.join(root, 'docs/en'), { recursive: true })
    writeFileSync(path.join(root, 'docs/en/overview.md'), 'x')
    symlinkSync('/etc/hostname', path.join(root, 'docs/en/link.md'))
    expect([...markdownFromDir(root).keys()]).toEqual(['docs/en/overview.md'])
  })
})

describe('writeDocs', () => {
  it('writes the pages and the changelog page, and removes pages that are gone', () => {
    const source = { docs_sha: SHA, api_version: null }
    writeDocs(
      new Map([
        ['docs/en/overview.md', 'o'],
        ['docs/en/old.md', 'x'],
      ]),
      source,
      root
    )
    writeDocs(
      new Map([
        ['docs/en/overview.md', 'o'],
        ['changelog/a.md', '---\ntitle: A\n---\nText'],
      ]),
      source,
      root
    )
    expect(existsSync(path.join(root, 'content/developers/docs/en/old.md'))).toBe(false)
    expect(readFileSync(path.join(root, 'content/developers/docs/en/changelog.md'), 'utf8')).toContain('### A')
    expect(readSource(root)).toEqual(source)
  })

  it('refuses a source without docs', () => {
    expect(() => writeDocs(new Map(), { docs_sha: SHA, api_version: null }, root)).toThrow('docs/en/overview.md')
  })
})

describe('siteVersion', () => {
  it('reads a valid version.json, and null from a 404', async () => {
    expect(await siteVersion('https://x', web({ 'https://x': () => Response.json(LIVE) }))).toEqual({
      docs_sha: SHA,
      api_version: 'v4.1.0',
    })
    expect(await siteVersion('https://x', web({ 'https://x': () => new Response('', { status: 404 }) }))).toBeNull()
  })

  it('rejects any other answer', async () => {
    await expect(
      siteVersion('https://x', web({ 'https://x': () => new Response('', { status: 503 }) }))
    ).rejects.toThrow('503')
    await expect(siteVersion('https://x', web({ 'https://x': () => new Response('<html>') }))).rejects.toThrow(
      'not valid'
    )
    await expect(siteVersion('https://x', web({}))).rejects.toThrow('fetch failed')
  })
})

describe('fetchDocs', () => {
  const warn = vi.fn()

  const offline = web({})

  it('takes DOCS_REF with its changelog, once', async () => {
    commit('changelog/a.md', '---\ntitle: A\n---\nText')
    git('tag', '-a', 'v1.0.0', '-m', 'API v4.1.0')
    const env = { CI: 'true', DOCS_REF: git('rev-parse', 'HEAD'), API_VERSION: 'v4.1.0' }
    await fetchDocs({ env, root, fetchImpl: offline, repoUrl: repo, warn })
    await fetchDocs({ env, root, fetchImpl: offline, repoUrl: '/nonexistent', warn })
    expect(page()).toContain('À')
    expect(readFileSync(path.join(root, 'content/developers/docs/en/changelog.md'), 'utf8')).toContain(
      '## January 12, 2027 · API v4.1.0\n\n### A'
    )
    expect(readSource(root)).toMatchObject({ docs_sha: env.DOCS_REF, api_version: 'v4.1.0' })
  })

  it('fetches again over a copy without tags', async () => {
    writeDocs(new Map([['docs/en/overview.md', 'old']]), { docs_sha: SHA, api_version: null }, root)
    await fetchDocs({ env: { DOCS_REF: SHA }, root, fetchImpl: offline, repoUrl: repo, warn })
    expect(page()).toContain('À')
  })

  it('fetches again when the pages are gone', async () => {
    await fetchDocs({ env: { DOCS_REF: SHA }, root, fetchImpl: offline, repoUrl: repo, warn })
    rmSync(path.join(root, 'content/developers/docs'), { recursive: true })
    await fetchDocs({ env: { DOCS_REF: SHA }, root, fetchImpl: offline, repoUrl: repo, warn })
    expect(page()).toContain('Overview')
  })

  it('takes the docs production serves when nothing is set', async () => {
    const fetchImpl = web({ 'https://vocdoni.io/version.json': () => Response.json(LIVE) })
    await fetchDocs({ env: {}, root, fetchImpl, repoUrl: repo, warn })
    expect(readSource(root)?.docs_sha).toBe(SHA)
  })

  it('fails without a copy when production has no version.json, and keeps one', async () => {
    const fetchImpl = web({ 'https://vocdoni.io/version.json': () => new Response('', { status: 404 }) })
    await expect(fetchDocs({ env: {}, root, fetchImpl, warn })).rejects.toThrow('no version.json')
    writeDocs(new Map([['docs/en/overview.md', 'kept']]), { docs_sha: HEAD, api_version: null }, root)
    await fetchDocs({ env: {}, root, fetchImpl, warn })
    expect(page()).toBe('kept')
  })

  it('keeps an existing copy when offline, and fails naming DOCS_DIR without one', async () => {
    await expect(fetchDocs({ env: {}, root, fetchImpl: web({}), warn })).rejects.toThrow('DOCS_DIR')
    writeDocs(new Map([['docs/en/overview.md', 'kept']]), { docs_sha: HEAD, api_version: null }, root)
    await fetchDocs({ env: {}, root, fetchImpl: web({}), warn })
    expect(page()).toBe('kept')
  })

  it('is strict in CI', async () => {
    writeDocs(new Map([['docs/en/overview.md', 'kept']]), { docs_sha: HEAD, api_version: null }, root)
    await expect(fetchDocs({ env: { CI: 'true' }, root, fetchImpl: web({}), warn })).rejects.toThrow('DOCS_REF')
    await expect(
      fetchDocs({ env: { CI: 'true', DOCS_REF: SHA }, root, fetchImpl: offline, repoUrl: '/nonexistent', warn })
    ).rejects.toThrow('cannot get the developer docs')
    await expect(fetchDocs({ env: { DOCS_REF: 'main' }, root, fetchImpl: web({}), warn })).rejects.toThrow(
      '40-character'
    )
  })
})
