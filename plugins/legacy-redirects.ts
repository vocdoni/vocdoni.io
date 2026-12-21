import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { buildNetlifyRedirects } from '../lib/legacyRedirects'
import { buildLocaleRedirectLines, type LocaleRoute } from '../lib/localeRedirects'
import {
  discoverBlogCategories,
  discoverDocs,
  discoverPageRoutes,
  discoverPosts,
  OVERVIEW_SLUG,
} from '../lib/llms/routes'
import { localeDefault, locales } from '../locales'

/**
 * Discover all logical paths that need locale redirect rules.
 *
 * Excludes `/` (handled by the edge function) and `/keystatic*` (admin).
 *
 * Blog posts carry the locales they were authored in; all other paths are available in
 * every locale. For blog posts not authored in a given locale, the Language= rule is
 * omitted in the generated `_redirects` so the visitor falls through to the
 * unconditional /en/ 301.
 *
 * Developer doc pages use the English slug set (all slugs are mirrored to every locale
 * by plugins/docs-markdown.ts). The overview slug maps to the docs index which is
 * already covered by discoverPageRoutes; it is skipped here to avoid duplicate rules.
 */
async function discoverLocaleRoutes(resolvedRoot: string, allLocales: string[]): Promise<LocaleRoute[]> {
  const routes: LocaleRoute[] = []

  const staticRoutes = await discoverPageRoutes(resolvedRoot)
  for (const route of staticRoutes) {
    if (route === '/') continue
    if (route === '/keystatic' || route.startsWith('/keystatic/')) continue
    routes.push({ path: route, locales: null })
  }

  const posts = await discoverPosts(resolvedRoot, allLocales)
  for (const post of posts) {
    routes.push({ path: `/blog/${post.slug}`, locales: post.locales })
  }

  const categories = await discoverBlogCategories(resolvedRoot, allLocales)
  for (const category of categories) {
    routes.push({ path: `/blog/category/${category}`, locales: null })
  }

  const docs = await discoverDocs(resolvedRoot, 'en')
  for (const doc of docs) {
    if (doc.slug === OVERVIEW_SLUG) continue
    const docPath = `/developers/docs/${doc.slug}`
    if (!routes.some((r) => r.path === docPath)) {
      routes.push({ path: docPath, locales: null })
    }
  }

  return routes
}

/**
 * Emits the Netlify `_redirects` file into the client build output.
 *
 * The file combines:
 *   1. Legacy URL redirects (from lib/legacyRedirects.ts) - these win because they are first.
 *   2. Locale redirect rules (from lib/localeRedirects.ts) - Language= 302 per non-default locale
 *      then an unconditional 301 to /en/<path>/, generated for every static and blog route.
 *
 * Generated at build time (never committed) so it cannot drift from the route set.
 * Mirrors the approach of plugins/vike-sitemap.ts.
 */
export function legacyRedirectsPlugin(): Plugin {
  let resolvedOutDir: string
  let clientOutDir: string
  let resolvedRoot: string
  let isSSRBuild = false
  let ran = false

  return {
    name: 'legacy-redirects-plugin',
    configResolved(config) {
      isSSRBuild = !!config.build.ssr
      resolvedOutDir = config.build.outDir ? path.resolve(config.build.outDir) : path.resolve('dist')
      clientOutDir = resolvedOutDir.endsWith(`${path.sep}client`) ? resolvedOutDir : path.join(resolvedOutDir, 'client')
      resolvedRoot = config.root ? path.resolve(config.root) : process.cwd()
    },
    async closeBundle() {
      if (isSSRBuild) return
      if (ran) return
      ran = true

      const [localeRoutes] = await Promise.all([discoverLocaleRoutes(resolvedRoot, [...locales])])

      await fs.mkdir(clientOutDir, { recursive: true })
      const content = buildNetlifyRedirects() + '\n' + buildLocaleRedirectLines(localeRoutes, locales, localeDefault)
      await fs.writeFile(path.join(clientOutDir, '_redirects'), content, 'utf8')
    },
  }
}
