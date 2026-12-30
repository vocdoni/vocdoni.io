import type { DocsNav } from '@/components/developers/docs-nav'
import type { DevelopersEnvironment } from '@/lib/developers'
import { changelogDoc } from '@/lib/docs/changelog.mjs'
import { buildDocsNav, type DocFileMap, listDocsMeta, loadDoc, type LoadedDoc } from '@/lib/docs/pipeline'
import { fetchRemoteDocFiles, type FetchRemoteDocsOptions, rawDocUrl, remoteDocPath } from '@/lib/docs/remote'
import { tokenMap } from '@/lib/docs/tokens'
import { DOCS_GITHUB_REPO } from '@/lib/docs/versions'
import type { Locale } from '@/locales'

// ---------------------------------------------------------------------------
// Lazy entry point for the documentation versions that are not baked.
//
// This is the ONLY client-reachable module that pulls in the markdown pipeline
// (unified/remark/rehype/js-yaml), so it must never be imported statically
// from a component: `hooks/useDocsData.ts` reaches it through a dynamic
// `import()` and Rollup keeps the whole machinery in a lazy chunk that a reader
// on the baked (production) version never downloads.
// ---------------------------------------------------------------------------

export interface RemoteDocsData {
  /**
   * The requested slug compiled from the commit, or null when that page does
   * not exist there (deleted, or added after this build). The
   * caller keeps showing the baked page in that case.
   */
  doc: LoadedDoc | null
  nav: DocsNav
}

const CHANGELOG_KEY = '/content/developers/changelog/'

const BAKED_TAGS = typeof __DOCS_TAGS__ !== 'undefined' ? __DOCS_TAGS__ : []

// The changelog page is generated, as scripts/docs-fetch.mjs does for the baked docs. The tags are this build's, so
// entries only the remote docs have go under the remote API version.
function withChangelog(files: DocFileMap, apiVersion?: string | null): DocFileMap {
  const entries = Object.entries(files)
    .filter(([key]) => key.startsWith(CHANGELOG_KEY))
    .map(([key, source]) => [`changelog/${key.slice(CHANGELOG_KEY.length)}`, source])
  const page = changelogDoc(Object.fromEntries(entries), BAKED_TAGS, apiVersion)
  return { ...files, '/content/developers/docs/en/changelog.md': page }
}

// The changelog page has no source file of its own: link to the folder it is made from.
const sourceUrl = (ref: string, doc: LoadedDoc): string =>
  doc.slug === 'changelog'
    ? `https://github.com/${DOCS_GITHUB_REPO}/tree/${ref}/changelog`
    : rawDocUrl(ref, remoteDocPath(doc.usedLocale, doc.slug))

/**
 * Fetches a commit's documentation, compiles the requested page with `{{TOKEN}}` URLs for `environment` and
 * rebuilds the nav from its frontmatter. Rejects when the commit cannot be listed or downloaded.
 */
export async function loadRemoteDocsData(
  ref: string,
  slug: string,
  locale: Locale,
  environment: DevelopersEnvironment,
  options: FetchRemoteDocsOptions & { apiVersion?: string | null } = {}
): Promise<RemoteDocsData> {
  const files = withChangelog(await fetchRemoteDocFiles(ref, options), options.apiVersion)
  const doc = loadDoc(slug, locale, files, { tokens: tokenMap(environment) })
  const nav = buildDocsNav(locale, listDocsMeta(files))

  return {
    // `loadDoc` points rawHref at this build's local `.md` mirror, which only
    // exists for baked pages; the remote body has to link to its own source.
    doc: doc ? { ...doc, rawHref: sourceUrl(ref, doc) } : null,
    nav,
  }
}
