# Deployment, headers and documentation versions

The operational detail behind the rules in [`AGENTS.md`](../AGENTS.md#deployment-and-release). The environment, secret
and variable list, and the release flow, are in the [README](../README.md#deployment).

## Redirects

Redirect rules are emitted as a `_redirects` file inside `dist/client` at build time by `plugins/legacy-redirects.ts`
(never committed), from the single source of truth in `lib/legacyRedirects.ts`. To add, change or remove a redirect,
edit that file only. A renamed route goes in `RENAMED_ROUTES` as one unprefixed `old -> new` entry (`'/solutions/old': '/solutions/new'`):
`buildRedirects` expands it to the unprefixed path and every served locale, so never add locale-prefixed entries. Update
every internal link too so navigation does not take a 301 hop.

The bare `/` is not a `_redirects` rule, see [Root locale redirect](#root-locale-redirect). Dev sets `trailingSlash: true`
in `pages/+config.ts`, so `pnpm dev` serves the same trailing-slash URLs as production.

## Security headers and the CSP

Security headers (an enforced Content-Security-Policy, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`,
`Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`) are emitted into `_headers` by
`buildNetlifyHeaders` in `plugins/well-known.ts`. The CSP is an allowlist where every origin is traced to the
integration that loads it, so any new third-party origin (a script, an iframe embed, a hotlinked image host, an API
endpoint, or a tag added through the GTM container) must be added to `buildContentSecurityPolicy` first, or the browser
silently blocks it (console CSP violation, no page error).

Two deliberate omissions, explained in that file: HSTS stays at Netlify's default because `includeSubDomains` /
`preload` would bind every `*.vocdoni.io` subdomain (an infra-wide decision), and COEP would break the YouTube and
Cal.com iframes. The dev server never applies `_headers`, so verify header changes on a Netlify deploy preview, not
locally.

## NOINDEX

`NOINDEX=true` makes the build emit `X-Robots-Tag: noindex, nofollow` in `_headers`, drop the `Sitemap:` line from
`robots.txt`, and add a `robots` meta tag. Never set it for a production build.

## Pricing price list

The `/pricing` table is prerendered from the SaaS backend at `SAAS_URL`, one request per sample size with retries. If a
size still fails, the build logs a warning. `PRICE_LIST_REQUIRED` makes that a build failure: the workflow sets it only for
the `lts` environment, so production never ships the page without the table. Other CI builds get a warning annotation.
After hydration the client refreshes the rows from the same endpoint, so a price change shows without a rebuild.

## version.json

Every build emits `/version.json` (`plugins/well-known.ts`), served with `Cache-Control: no-store`:

| Field         | Value                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| `schema`      | `1`                                                                      |
| `env`         | `SITE_ENV`: `dev`, `stg`, `lts` or `preview`, and `local` outside CI     |
| `commit`      | vocdoni.io commit                                                        |
| `build`       | URL of the CI run, `null` outside CI                                     |
| `docs_sha`    | vocdoni-docs commit, `null` for a `DOCS_DIR` checkout                    |
| `api_version` | saas-backend version those docs describe, `null` when the build has none |

A push to `main` reads `docs_sha` and `api_version` from the live file of `stg` and `lts` and builds with them again
(`scripts/docs-resolve.mjs`), so it never changes their docs. Only a dispatch from vocdoni-infra does, with the values
of its release manifest. A site that answers 404 is skipped, and any other invalid answer fails the job.

## Documentation versions

`/developers/docs` pages ship with the markdown baked in at build time, and the sidebar has a version selector
(`lib/docs/versions.ts`) that also offers the docs of TRY, the public test environment. Which docs TRY runs is the newest
`task=deploy` deployment of the `try` environment in vocdoni/vocdoni-docs, written by vocdoni-infra when it deploys TRY:
its payload is `{ sha, api_version }`. Picking TRY makes the browser fetch `docs/` and `changelog/` of vocdoni-docs at that
`sha` from the GitHub tree API plus raw.githubusercontent.com and compile them client-side (`lib/docs/remote.ts` →
`lib/docs/remote-load.ts` → `hooks/useDocsData.ts`). Both origins are in the CSP `connect-src`; a new one needs
`buildContentSecurityPolicy` updated first.

- The selector is hidden when there is no TRY entry to offer: the record cannot be read, it names no full 40-character
  commit, or it names the commit already baked into the build. The reader then gets the baked docs. The `dev` and `stg`
  sites never show it, because their baked docs are not production's. STG is internal and never listed. The record is
  cached for ~5 minutes per session, so a TRY deploy shows after a page reload, not a build.
- The selection lives in the URL as `?version=<id>` (for example `/developers/docs/quickstart?version=try`), so a link
  to a specific version can be shared. Opening such a link selects and persists that version; picking one in the
  selector writes the param back to the address bar (and drops it for the default), and it survives client-side
  navigation. The resolution order is query param, then the `docs-version` localStorage entry, then the default
  (`hooks/useDocsVersion.ts`). `?version=stage` opens TRY.
- Only the markdown comes from the commit. The compiler, the `{{TOKEN}}` values (`lib/docs/tokens.ts`), the nav taxonomy
  and every bit of UI come from the deployed build, so a TRY page that uses a token or a `:::` directive this
  build does not know renders with this build's behaviour. Ship pipeline changes to `main` before relying on them in the docs.
  The environment-dependent tokens (`API_BASE_URL`, `EXAMPLES_*`) follow the selected version's `environment`
  (`lib/docs/versions.ts`): Production shows production, TRY shows TRY. The
  `STAGING_*` tokens name the environment integrators test on: TRY, or staging on the `stg` site.
- TRY-only pages are not navigable yet. A slug that exists at the commit but was never prerendered here has no route,
  so the sidebar renders it as an inert entry with a "new" badge and the pager skips it. Phase 2 is a Netlify rewrite
  that serves those URLs from the docs shell; until it lands, a new page is only readable once it reaches production.
- The markdown pipeline is lazy: `lib/docs/remote-load.ts` is the only client-reachable module importing
  `lib/docs/pipeline.ts`, and it is reached through a dynamic `import()`. Readers on the baked version never download
  it. Never import `@/lib/docs/markdown` or `@/lib/docs/nav` for values from client code: both hold an eager glob of
  every doc.

## Edge functions

Netlify edge functions live in `netlify/edge-functions/` and are declared to the CLI by `netlify.toml`. The workflow
uploads with `netlify deploy --no-build`, which bundles them; that is why the deploy runs through the Netlify CLI rather
than a deploy action. Keep edge functions as a thin shell over a pure, unit-tested module in `lib/`, and keep
`netlify.toml` free of redirect and header rules: those are generated into `dist/client` and toml rules would silently
take precedence.

### Root locale redirect

`netlify/edge-functions/root-locale.ts` answers `/` with a 302 to `/<locale>/`. The locale is the `nf_lang` cookie when it
names a supported locale, else the `Accept-Language` entries, ordered by q-value, matched under `matchLocale` in
`lib/locale-match.ts` (exact region, then base language, then region code), else `en`. A `Language=` rule cannot do
this, because Netlify reads only the first `Accept-Language` entry. The declaration uses `onError: 'bypass'`: if the
function fails, the prerendered shell at `/index.html` is served and client-side detection takes over. The response is
`Vary: Accept-Language, Cookie` with `no-store`, so a cache never hands one visitor's locale to another. `nf_lang` is a
contract with `setLocalePreference`, which writes only the locale code. `pnpm dev` serves the shell at `/`, so this
redirect is verified only on a deploy preview.

### Crawler logging

`netlify/edge-functions/crawler-log.ts` reports each page fetch by a crawler or AI agent to PostHog as a `$http_log`
event, sent to `<POSTHOG_HOST>/i/v0/e/`. It runs only for `GET` requests of documents (extensionless paths and `.html`,
`.md`, `.txt`, `.xml`, `.json`, except Vike's `*.pageContext.json` navigation payloads) whose `netlify-agent-category`
header contains `ai-agent` or `crawler` (for example `crawler;ai` or `ai-agent;user`; human browsers are categorised
`browser` and never reach it), and it skips static assets. It is enabled by setting `POSTHOG_KEY` and, optionally,
`POSTHOG_HOST` (default `https://eu.i.posthog.com`) as environment variables on the Netlify site with the Functions scope,
on the production site only. Netlify applies env var changes only to deploys made afterwards, so after setting or
changing them, redeploy (or wait for the next production deploy) for logging to start. The GitHub Actions build variables
do not reach edge functions, so setting them there does nothing for crawler logging. The function never changes the
response, and it reports no `status_code` by design: it runs before the response exists.
