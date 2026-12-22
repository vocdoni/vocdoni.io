import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

import {
  discoverBlogCategories,
  discoverDocs,
  discoverPageRoutes,
  discoverPosts,
  OVERVIEW_SLUG,
} from '../lib/llms/routes'
import { withTrailingSlash } from '../lib/url-form'

type Options = {
  hostname: string
  locales: string[]
  defaultLocale: string
  includeRobots?: boolean
  /** Non-production deploy: drop the `Sitemap:` line so nothing advertises this host to crawlers. */
  noindex?: boolean
}

// A route plus the locales it actually exists in. Most pages exist in every
// locale, but blog posts only exist in the languages they were authored in
// (other locales are served via English fallback and must not be advertised as
// canonical alternates).
export interface SitemapRoute {
  baseRoute: string
  locales: string[]
  /** A real content date, never the build time. Omit when the route has no reliable date. */
  lastModified?: string
}

function withLocalePrefix(locale: string, route: string) {
  return withTrailingSlash(route === '/' ? `/${locale}` : `/${locale}${route}`)
}

export function buildSitemapXml(hostname: string, routes: SitemapRoute[], defaultLocale: string) {
  const host = hostname.replace(/\/+$/, '')

  // One <url> per (route, locale) it exists in, each carrying reciprocal hreflang
  // alternates limited to that route's own locales so we never advertise a
  // fallback URL as a canonical alternate.
  const blocks: { loc: string; xml: string }[] = []
  for (const { baseRoute, locales, lastModified } of routes) {
    if (!locales.length) continue
    const canonicalLocale = locales.includes(defaultLocale) ? defaultLocale : locales[0]
    const alternates = [
      ...locales.map(
        (locale) =>
          `    <xhtml:link rel="alternate" hreflang="${locale}" href="${host}${withLocalePrefix(locale, baseRoute)}" />`
      ),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${host}${withLocalePrefix(canonicalLocale, baseRoute)}" />`,
    ]
    for (const locale of locales) {
      const loc = `${host}${withLocalePrefix(locale, baseRoute)}`
      blocks.push({
        loc,
        xml: [
          '  <url>',
          `    <loc>${loc}</loc>`,
          ...alternates,
          ...(lastModified ? [`    <lastmod>${lastModified}</lastmod>`] : []),
          '  </url>',
        ].join('\n'),
      })
    }
  }

  blocks.sort((a, b) => a.loc.localeCompare(b.loc))
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...blocks.map((b) => b.xml),
    '</urlset>',
    '',
  ].join('\n')
}

// Content-Signal (contentsignals.org / AIPREF) declares how the public content may
// be used: discoverable via search and usable as live AI input, but not for model
// training. Kept alongside the standard crawl rules so agents see both at once.
export function buildRobotsTxt(hostname: string, noindex = false) {
  const host = hostname.replace(/\/+$/, '')
  const rules = `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nAllow: /\nDisallow: /keystatic\nDisallow: /api/keystatic\n`
  // Non-production deploys stay crawlable on purpose: `Disallow: /` would stop crawlers from ever
  // reading the `X-Robots-Tag: noindex` header (plugins/well-known.ts) that actually de-indexes
  // them. We simply never advertise the sitemap, so nothing invites the crawl in the first place.
  return noindex ? rules : `${rules}\nSitemap: ${host}/sitemap.xml\n`
}

// Enumerate concrete blog post + category archive routes from the content files
// (the dynamic @slug pages are skipped by the filesystem walk above). Drafts are
// excluded. Each post route carries only the locales it was authored in; category
// archives exist in every locale because their post lists fall back to English.
async function discoverBlogRoutes(resolvedRoot: string, allLocales: string[]): Promise<SitemapRoute[]> {
  const [posts, categories] = await Promise.all([
    discoverPosts(resolvedRoot, allLocales),
    discoverBlogCategories(resolvedRoot, allLocales),
  ])
  return [
    ...posts.map((post) => ({
      baseRoute: `/blog/${post.slug}`,
      locales: post.locales,
      lastModified: post.updatedDate || post.date || undefined,
    })),
    ...categories.map((category) => ({ baseRoute: `/blog/category/${category}`, locales: allLocales })),
  ]
}

// One route per developer docs page (the dynamic `@slug` route is skipped by the filesystem walk).
// Docs are authored in English and mirrored into every locale, so each slug exists in all of them.
// The overview is the docs index, already listed as a page route.
export async function discoverDocsRoutes(resolvedRoot: string, allLocales: string[]): Promise<SitemapRoute[]> {
  const docs = await discoverDocs(resolvedRoot, 'en')
  return docs
    .filter((doc) => doc.slug !== OVERVIEW_SLUG)
    .map((doc) => ({ baseRoute: `/developers/docs/${doc.slug}`, locales: allLocales }))
}

async function resolveRoutes(resolvedRoot: string, locales: string[]): Promise<SitemapRoute[]> {
  const baseRoutes = await discoverPageRoutes(resolvedRoot)
  const routes: SitemapRoute[] = baseRoutes.map((baseRoute) => ({ baseRoute, locales }))
  routes.push(...(await discoverBlogRoutes(resolvedRoot, locales)))
  routes.push(...(await discoverDocsRoutes(resolvedRoot, locales)))
  return routes
}

export function vikeSitemapPlugin(options: Options): Plugin {
  let resolvedOutDir: string
  let clientOutDir: string
  let resolvedRoot: string
  let isSSRBuild = false
  let ran = false

  return {
    name: 'vike-sitemap-plugin',
    configResolved(config) {
      isSSRBuild = !!config.build.ssr
      resolvedOutDir = config.build.outDir ? path.resolve(config.build.outDir) : path.resolve('dist')
      clientOutDir = resolvedOutDir.endsWith(`${path.sep}client`) ? resolvedOutDir : path.join(resolvedOutDir, 'client')
      resolvedRoot = config.root ? path.resolve(config.root) : process.cwd()
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) return next()
        const url = req.url.split('?')[0]
        if (url !== '/sitemap.xml' && url !== '/robots.txt') return next()

        const routes = await resolveRoutes(resolvedRoot, options.locales)
        if (url === '/sitemap.xml') {
          res.setHeader('Content-Type', 'application/xml')
          res.end(buildSitemapXml(options.hostname, routes, options.defaultLocale))
          return
        }
        res.setHeader('Content-Type', 'text/plain')
        res.end(buildRobotsTxt(options.hostname, options.noindex))
      })
    },
    async closeBundle() {
      if (isSSRBuild) return
      if (ran) return
      ran = true

      const routes = await resolveRoutes(resolvedRoot, options.locales)

      await fs.mkdir(clientOutDir, { recursive: true })

      const sitemap = buildSitemapXml(options.hostname, routes, options.defaultLocale)
      const robots = options.includeRobots === false ? null : buildRobotsTxt(options.hostname, options.noindex)

      await Promise.all([
        fs.writeFile(path.join(clientOutDir, 'sitemap.xml'), sitemap, 'utf8'),
        robots ? fs.writeFile(path.join(clientOutDir, 'robots.txt'), robots, 'utf8') : Promise.resolve(),
      ])
    },
  }
}
