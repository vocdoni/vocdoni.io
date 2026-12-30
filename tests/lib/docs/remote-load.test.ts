import { DEVELOPERS_ENVIRONMENTS } from '@/lib/developers'
import { clearCachedDocFiles } from '@/lib/docs/remote'
import { loadRemoteDocsData } from '@/lib/docs/remote-load'
import { afterEach, describe, expect, it, vi } from 'vitest'

const REF = 'abc123'

const doc = (title: string, group: string, order: number) =>
  `---\ntitle: ${title}\ngroup: ${group}\norder: ${order}\n---\n\n## Section\n\nBody.\n`

const SOURCES: Record<string, string> = {
  'docs/en/overview.md': doc('Overview', 'get_started', 0),
  'docs/en/quickstart.md': doc('Quickstart', 'get_started', 1),
  'docs/es/quickstart.md': doc('Inicio rápido', 'get_started', 1),
}

const fakeFetch = (sources: Record<string, string> = SOURCES) =>
  vi.fn(async (url: string) => {
    if (url.startsWith('https://api.github.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tree: Object.keys(sources).map((path) => ({ path, type: 'blob' })),
        }),
        text: async () => '',
      } as unknown as Response
    }
    const path = url.split(`/${REF}/`)[1]
    return {
      ok: true,
      status: 200,
      json: async () => ({}),
      text: async () => sources[path],
    } as unknown as Response
  })

afterEach(() => {
  clearCachedDocFiles(undefined, { storage: null })
})

describe('loadRemoteDocsData', () => {
  it('compiles the requested page and rebuilds the nav from the commit', async () => {
    const { doc: loaded, nav } = await loadRemoteDocsData(REF, 'quickstart', 'es', 'staging', {
      fetch: fakeFetch(),
      storage: null,
    })

    expect(loaded?.frontmatter.title).toBe('Inicio rápido')
    expect(loaded?.html).toContain('<h2')
    expect(nav[0].items.map((item) => item.slug)).toEqual(['overview', 'quickstart'])
  })

  it('points "view as markdown" at the commit source rather than this build mirror', async () => {
    const { doc: loaded } = await loadRemoteDocsData(REF, 'quickstart', 'es', 'staging', {
      fetch: fakeFetch(),
      storage: null,
    })

    expect(loaded?.rawHref).toBe('https://raw.githubusercontent.com/vocdoni/vocdoni-docs/abc123/docs/es/quickstart.md')
  })

  it('uses the locale the doc actually fell back to in that url', async () => {
    const { doc: loaded } = await loadRemoteDocsData(REF, 'overview', 'es', 'staging', {
      fetch: fakeFetch(),
      storage: null,
    })

    expect(loaded?.usedLocale).toBe('en')
    expect(loaded?.rawHref).toBe('https://raw.githubusercontent.com/vocdoni/vocdoni-docs/abc123/docs/en/overview.md')
  })

  it('returns a null doc (not an error) when the commit dropped the page', async () => {
    const { doc: loaded, nav } = await loadRemoteDocsData(REF, 'gone', 'en', 'staging', {
      fetch: fakeFetch(),
      storage: null,
    })

    expect(loaded).toBeNull()
    expect(nav.length).toBeGreaterThan(0)
  })

  it('generates the changelog page and links it to the folder it is made from', async () => {
    const sources = { ...SOURCES, 'changelog/a.md': '---\ntitle: New field\n---\nText' }
    const { doc: loaded } = await loadRemoteDocsData(REF, 'changelog', 'en', 'try', {
      fetch: fakeFetch(sources),
      storage: null,
      apiVersion: 'v4.1.0',
    })

    expect(loaded?.html).toContain('New field')
    expect(loaded?.html).toContain('API v4.1.0')
    expect(loaded?.rawHref).toBe('https://github.com/vocdoni/vocdoni-docs/tree/abc123/changelog')
  })

  it('resolves the API tokens to the environment of the version it loads', async () => {
    const sources = {
      ...SOURCES,
      'docs/en/quickstart.md': `${doc('Quickstart', 'get_started', 1)}Call {{API_BASE_URL}}.\n`,
    }

    const staging = await loadRemoteDocsData(REF, 'quickstart', 'en', 'staging', {
      fetch: fakeFetch(sources),
      storage: null,
    })
    const production = await loadRemoteDocsData(REF, 'quickstart', 'en', 'production', {
      fetch: fakeFetch(sources),
      storage: null,
    })

    expect(staging.doc?.html).toContain(DEVELOPERS_ENVIRONMENTS.staging.apiBaseUrl)
    expect(production.doc?.html).toContain(DEVELOPERS_ENVIRONMENTS.production.apiBaseUrl)
  })
})
