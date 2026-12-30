import { buildDocsNav, listDocsMeta, loadDoc } from '@/lib/docs/pipeline'
import {
  clearCachedDocFiles,
  docFilesFromTree,
  docsCacheKey,
  DOCS_DEPLOYMENT_TTL_MS,
  fetchDocsDeployment,
  fetchRemoteDocFiles,
  rawDocUrl,
  readCachedDocFiles,
  remoteDocPath,
  toDocFileMap,
  treeUrl,
  writeCachedDocFiles,
} from '@/lib/docs/remote'
import { afterEach, describe, expect, it, vi } from 'vitest'

const REF = 'abc123'

const treePayload = (paths: Array<{ path: string; type?: string }>) => ({
  sha: 'abc',
  truncated: false,
  tree: paths.map((entry) => ({ path: entry.path, type: entry.type ?? 'blob', mode: '100644' })),
})

const doc = (title: string, group: string, order: number, body = '# Body\n\nText.\n') =>
  `---\ntitle: ${title}\ngroup: ${group}\norder: ${order}\n---\n\n${body}`

function memoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial))
  return {
    store,
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  }
}

const okResponse = (body: string) =>
  ({
    ok: true,
    status: 200,
    json: async () => JSON.parse(body),
    text: async () => body,
  }) as unknown as Response

const errorResponse = (status: number) =>
  ({
    ok: false,
    status,
    json: async () => ({}),
    text: async () => '',
  }) as unknown as Response

afterEach(() => {
  clearCachedDocFiles(undefined, { storage: null })
})

describe('docFilesFromTree', () => {
  it('keeps only markdown blobs under docs/ and the changelog entries', () => {
    const files = docFilesFromTree(
      treePayload([
        { path: 'docs/en/quickstart.md' },
        { path: 'docs/es/quickstart.md' },
        { path: 'docs/en', type: 'tree' },
        { path: 'docs/en/diagram.png' },
        { path: 'content/blog/en/post.md' },
        { path: 'README.md' },
        { path: 'changelog/a.md' },
        { path: 'changelog/README.md' },
        { path: 'changelog/old/b.md' },
      ]),
      REF
    )

    expect(files.map((file) => file.path)).toEqual(['docs/en/quickstart.md', 'docs/es/quickstart.md', 'changelog/a.md'])
    expect(files[0].url).toBe('https://raw.githubusercontent.com/vocdoni/vocdoni-docs/abc123/docs/en/quickstart.md')
  })

  it('returns an empty list for a payload without a tree', () => {
    expect(docFilesFromTree(null, REF)).toEqual([])
    expect(docFilesFromTree({}, REF)).toEqual([])
    expect(docFilesFromTree({ tree: 'nope' }, REF)).toEqual([])
  })

  it('builds urls that round-trip through remoteDocPath', () => {
    expect(rawDocUrl(REF, remoteDocPath('en', 'quickstart'))).toBe(
      'https://raw.githubusercontent.com/vocdoni/vocdoni-docs/abc123/docs/en/quickstart.md'
    )
  })

  it('escapes the ref in the tree endpoint', () => {
    expect(treeUrl('feat/docs')).toBe(
      'https://api.github.com/repos/vocdoni/vocdoni-docs/git/trees/feat%2Fdocs?recursive=1'
    )
  })
})

describe('toDocFileMap', () => {
  it('keys sources the way the build-time glob does', () => {
    const files = toDocFileMap([
      { path: 'docs/en/overview.md', source: 'a' },
      { path: 'docs/es/overview.md', source: 'b' },
    ])

    expect(Object.keys(files)).toEqual([
      '/content/developers/docs/en/overview.md',
      '/content/developers/docs/es/overview.md',
    ])
  })

  it('produces a map the pipeline can load, index and navigate', () => {
    const files = toDocFileMap([
      { path: 'docs/en/overview.md', source: doc('Overview', 'get_started', 0) },
      { path: 'docs/en/quickstart.md', source: doc('Quickstart', 'get_started', 1) },
      { path: 'docs/es/quickstart.md', source: doc('Inicio rápido', 'get_started', 1) },
      { path: 'docs/en/census.md', source: doc('Census', 'core_concepts', 0) },
    ])

    const loaded = loadDoc('quickstart', 'es', files)
    expect(loaded?.usedLocale).toBe('es')
    expect(loaded?.frontmatter.title).toBe('Inicio rápido')
    expect(loaded?.html).toContain('<h1')

    // Missing localization falls back to English inside loadDoc.
    expect(loadDoc('census', 'es', files)?.usedLocale).toBe('en')
    expect(loadDoc('nope', 'en', files)).toBeNull()

    const metas = listDocsMeta(files)
    expect(metas.map((meta) => meta.slug).sort()).toEqual(['census', 'overview', 'quickstart'])
    expect(metas.find((meta) => meta.slug === 'quickstart')?.titles).toEqual({
      en: 'Quickstart',
      es: 'Inicio rápido',
    })

    const nav = buildDocsNav('es', metas)
    expect(nav.map((group) => group.id)).toEqual(['get_started', 'core_concepts'])
    expect(nav[0].items.map((item) => item.slug)).toEqual(['overview', 'quickstart'])
    expect(nav[0].items[1].label).toBe('Inicio rápido')
    expect(nav[0].items[1].href).toBe('/developers/docs/quickstart')
  })
})

describe('docs remote cache', () => {
  it('reads an entry written by an earlier page load (memo cold)', () => {
    const storage = memoryStorage()
    writeCachedDocFiles(REF, { '/a.md': 'a' }, { storage })
    clearCachedDocFiles(REF, { storage: null })

    expect(readCachedDocFiles(REF, { storage })).toEqual({ '/a.md': 'a' })
  })

  it('treats corrupted entries as a miss', () => {
    for (const entry of ['{not json', 'null', '1']) {
      expect(readCachedDocFiles(REF, { storage: memoryStorage({ [docsCacheKey(REF)]: entry }) })).toBeNull()
    }
  })

  it('survives a storage that throws on read and on write', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota exceeded')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    }

    expect(() => writeCachedDocFiles(REF, { '/a.md': 'a' }, { storage: throwing })).not.toThrow()
    // The in-module memo still answers even though nothing was persisted.
    expect(readCachedDocFiles(REF, { storage: throwing })).toEqual({ '/a.md': 'a' })

    clearCachedDocFiles(REF, { storage: null })
    expect(readCachedDocFiles(REF, { storage: throwing })).toBeNull()
  })

  it('skips persistence entirely when no storage is available', () => {
    expect(() => writeCachedDocFiles(REF, { '/a.md': 'a' }, { storage: null })).not.toThrow()
    expect(readCachedDocFiles(REF, { storage: null })).toEqual({ '/a.md': 'a' })
  })
})

describe('fetchRemoteDocFiles', () => {
  it('lists the tree, downloads every doc and caches the result', async () => {
    const storage = memoryStorage()
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('https://api.github.com')) {
        return okResponse(JSON.stringify(treePayload([{ path: 'docs/en/overview.md' }])))
      }
      return okResponse(doc('Overview', 'get_started', 0))
    })

    const files = await fetchRemoteDocFiles(REF, { fetch: fetchMock, storage })
    expect(Object.keys(files)).toEqual(['/content/developers/docs/en/overview.md'])
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const again = await fetchRemoteDocFiles(REF, { fetch: fetchMock, storage })
    expect(again).toEqual(files)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('rejects when the commit is missing, has no docs or cannot be read, and caches nothing', async () => {
    const storage = memoryStorage()
    const load = (answer: () => Promise<Response>) => fetchRemoteDocFiles(REF, { fetch: vi.fn(answer), storage })

    await expect(load(async () => errorResponse(404))).rejects.toThrow('404')
    await expect(load(async () => okResponse(JSON.stringify(treePayload([{ path: 'README.md' }]))))).rejects.toThrow(
      'no documentation content'
    )
    await expect(
      load(async () => {
        throw new TypeError('Failed to fetch')
      })
    ).rejects.toThrow('Failed to fetch')
    expect(readCachedDocFiles(REF, { storage })).toBeNull()
  })
})

describe('fetchDocsDeployment', () => {
  const SHA = 'c'.repeat(40)
  const record = (payload: unknown) => vi.fn(async () => okResponse(JSON.stringify([{ payload }])))

  it('reads the newest deploy record, once within the TTL', async () => {
    const storage = memoryStorage()
    const fetchMock = record({ sha: SHA, api_version: 'v4.1.0' })
    const want = { sha: SHA, apiVersion: 'v4.1.0' }
    expect(await fetchDocsDeployment('try', { fetch: fetchMock, storage, now: 1 })).toEqual(want)
    expect(await fetchDocsDeployment('try', { fetch: fetchMock, storage, now: 2 })).toEqual(want)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('environment=try&task=deploy&per_page=1'),
      expect.anything()
    )
  })

  it('answers null when there is no usable record, and asks again only after the TTL', async () => {
    expect(await fetchDocsDeployment('try', { fetch: record({ sha: 'main' }), storage: null })).toBeNull()

    const storage = memoryStorage()
    const empty = vi.fn(async () => okResponse('[]'))
    expect(await fetchDocsDeployment('try', { fetch: empty, storage, now: 1 })).toBeNull()
    expect(await fetchDocsDeployment('try', { fetch: empty, storage, now: DOCS_DEPLOYMENT_TTL_MS })).toBeNull()
    expect(empty).toHaveBeenCalledTimes(1)
    await fetchDocsDeployment('try', { fetch: empty, storage, now: DOCS_DEPLOYMENT_TTL_MS + 1 })
    expect(empty).toHaveBeenCalledTimes(2)
  })

  it('rejects when GitHub cannot be read, and asks again only after the TTL', async () => {
    const storage = memoryStorage()
    const limited = vi.fn(async () => errorResponse(403))
    const load = (now: number) => fetchDocsDeployment('try', { fetch: limited, storage, now })
    await expect(load(1)).rejects.toThrow('403')
    await expect(load(2)).rejects.toThrow('a few minutes ago')
    expect(limited).toHaveBeenCalledTimes(1)
    await expect(load(DOCS_DEPLOYMENT_TTL_MS + 1)).rejects.toThrow('403')
  })

  it('takes the record another tab got while its own request failed, and keeps it', async () => {
    const storage = memoryStorage()
    let fail: (response: Response) => void = () => {}
    const slow = fetchDocsDeployment('try', {
      fetch: () => new Promise((resolve) => (fail = resolve)),
      storage,
      now: 1,
    })
    const want = await fetchDocsDeployment('try', { fetch: record({ sha: SHA }), storage, now: 1 })
    fail(errorResponse(403))
    expect(await slow).toEqual(want)
    expect(await fetchDocsDeployment('try', { fetch: vi.fn(), storage, now: 2 })).toEqual(want)
  })
})
