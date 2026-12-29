import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchDocs,
  markdownFromDir,
  markdownFromTarball,
  readSource,
  siteVersion,
  writeDocs,
} from '@/scripts/docs-fetch.mjs'

const SHA = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)
const LIVE = { schema: 1, env: 'lts', commit: HEAD, build: null, docs_sha: SHA, api_version: 'v4.1.0' }

const block = (name: string, body: string, type = '0') => {
  const data = Buffer.from(body)
  const header = Buffer.alloc(512)
  header.write(name, 0)
  header.write(data.length.toString(8).padStart(11, '0'), 124)
  header.write(type, 156)
  return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512)])
}
const tarball = (...blocks: Buffer[]) => gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]))
const overview = block('docs-x/docs/en/overview.md', '---\ntitle: Overview\n---\nÀ\n')

let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'docs-fetch-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

/** Answers from `routes` by URL prefix; anything else is a network failure. */
const web = (routes: Record<string, () => Response>) =>
  vi.fn(async (url: string) => {
    const hit = Object.keys(routes).find((prefix) => url.startsWith(prefix))
    if (!hit) throw new TypeError('fetch failed')
    return routes[hit]()
  })
const archive = () => new Response(new Uint8Array(tarball(overview)))
const page = () => readFileSync(path.join(root, 'content/developers/docs/en/overview.md'), 'utf8')

describe('markdownFromTarball', () => {
  it('takes only markdown files under docs/ and changelog/', () => {
    const long = `docs-x/docs/en/${'l'.repeat(100)}.md`
    const files = markdownFromTarball(
      tarball(
        block('pax_global_header', '52 comment=x\n', 'g'),
        overview,
        block('docs-x/changelog/v1.0.0/a.md', 'A'),
        block('docs-x/README.md', 'no'),
        block('docs-x/docs/en/image.png', 'no'),
        block('docs-x/docs/../../evil.md', 'no'),
        block('docs-x/docs/en/link.md', '', '2'),
        block('PaxHeader', `${long.length + 10} path=${long}\n`, 'x'),
        block('docs-x/docs/en/short.md', 'long')
      )
    )
    expect([...files.keys()]).toEqual(['docs/en/overview.md', 'changelog/v1.0.0/a.md', `docs/en/${'l'.repeat(100)}.md`])
    expect(files.get('docs/en/overview.md')).toContain('À')
  })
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
        ['changelog/v1.0.0/a.md', '---\ntitle: A\n---\nText'],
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
  const codeload = 'https://codeload.github.com/vocdoni/vocdoni-docs/tar.gz/'

  it('downloads DOCS_REF, once', async () => {
    const fetchImpl = web({ [codeload + SHA]: archive })
    await fetchDocs({ env: { CI: 'true', DOCS_REF: SHA, API_VERSION: 'v4.1.0' }, root, fetchImpl, warn })
    await fetchDocs({ env: { CI: 'true', DOCS_REF: SHA, API_VERSION: 'v4.1.0' }, root, fetchImpl, warn })
    expect(page()).toContain('Overview')
    expect(readSource(root)).toEqual({ docs_sha: SHA, api_version: 'v4.1.0' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('downloads again when the pages are gone', async () => {
    const fetchImpl = web({ [codeload + SHA]: archive })
    await fetchDocs({ env: { DOCS_REF: SHA }, root, fetchImpl, warn })
    rmSync(path.join(root, 'content/developers/docs'), { recursive: true })
    await fetchDocs({ env: { DOCS_REF: SHA }, root, fetchImpl, warn })
    expect(page()).toContain('Overview')
  })

  it('takes the docs production serves when nothing is set', async () => {
    const fetchImpl = web({ 'https://vocdoni.io/version.json': () => Response.json(LIVE), [codeload + SHA]: archive })
    await fetchDocs({ env: {}, root, fetchImpl, warn })
    expect(readSource(root)?.docs_sha).toBe(SHA)
  })

  it('takes the head of vocdoni-docs while production has no version.json', async () => {
    const fetchImpl = web({
      'https://vocdoni.io/version.json': () => new Response('', { status: 404 }),
      'https://api.github.com/repos/vocdoni/vocdoni-docs/commits/main': () => new Response(HEAD),
      [codeload + HEAD]: archive,
    })
    await fetchDocs({ env: {}, root, fetchImpl, warn })
    expect(readSource(root)?.docs_sha).toBe(HEAD)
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
    await expect(fetchDocs({ env: { CI: 'true', DOCS_REF: SHA }, root, fetchImpl: web({}), warn })).rejects.toThrow(
      'fetch failed'
    )
    await expect(fetchDocs({ env: { DOCS_REF: 'main' }, root, fetchImpl: web({}), warn })).rejects.toThrow(
      '40-character'
    )
  })
})
