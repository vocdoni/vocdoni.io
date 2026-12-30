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
`buildHeadersFile` in `plugins/well-known.ts`. The CSP is an allowlist where every origin is traced to the
integration that loads it, so any new third-party origin (a script, an iframe embed, a hotlinked image host, an API
endpoint, or a tag added through the GTM container) must be added to `buildContentSecurityPolicy` first, or the browser
silently blocks it (console CSP violation, no page error).

HSTS is not emitted there: `pnpm cf:prepare` adds it as `max-age` only (`HSTS_VALUE` in `lib/cloudflare-assets.ts`),
because `includeSubDomains` / `preload` would bind every `*.vocdoni.io` subdomain (an infra-wide decision). COEP is
left out because it would break the YouTube and Cal.com iframes. `pnpm dev` never applies `_headers`, so verify header
changes with `pnpm build && pnpm cf:prepare && pnpm cf:dev` or on a pull request preview.

## NOINDEX

`NOINDEX=true` makes the build emit `X-Robots-Tag: noindex, nofollow` in `_headers`, drop the `Sitemap:` line from
`robots.txt`, and add a `robots` meta tag. Never set it for a production build.

## Pricing price list

The `/pricing` table is prerendered from the SaaS backend at `SAAS_URL`, one request per sample size with retries. If a
size still fails, the build logs a warning. `PRICE_LIST_REQUIRED` makes that a build failure: the workflow sets it only for
`lts`, so production never ships the page without the table. Other CI builds get a warning annotation.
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

A dispatch or a re-run of one by anyone but vocdoni-infra's bot is skipped. To repeat a failed one, run vocdoni-infra's
apply again.

The changelog page is generated from the `changelog/` files and the `vX.Y.Z` tags of vocdoni-docs (`lib/docs/changelog.mjs`):
an entry goes under the first tag that has it, with the tag's date and the API version of its message.

## Documentation versions

`/developers/docs` pages ship with the markdown baked in at build time, and the sidebar has a version selector
(`lib/docs/versions.ts`) that also offers the docs of TRY, the public test environment. Which docs TRY runs is the newest
`task=deploy` deployment of the `try` environment in vocdoni/vocdoni-docs, written by vocdoni-infra when it deploys TRY:
its payload is `{ sha, api_version }`. Picking TRY makes the browser fetch `docs/` and `changelog/` of vocdoni-docs at that
`sha` from the GitHub tree API plus raw.githubusercontent.com and compile them client-side (`lib/docs/remote.ts` →
`lib/docs/remote-load.ts` → `hooks/useDocsData.ts`). Both origins are in the CSP `connect-src`; a new one needs
`buildContentSecurityPolicy` updated first.

- The selector is hidden when there is no TRY entry to offer: the record cannot be read, it names no full 40-character
  commit, or it names the commit already baked into the build. The reader then gets the baked docs, with a notice if they
  asked for TRY and the record could not be read. The `dev` and `stg` sites and builds without an API version (previews
  of vocdoni-docs, local checkouts) never show it, because their baked docs are not production's. STG is internal and
  never listed. The record is cached for ~5 minutes per browser, so a TRY deploy shows after a page reload, not a build.
- The selection lives in the URL as `?version=<id>` (for example `/developers/docs/quickstart?version=try`), so a link
  to a specific version can be shared. Opening such a link selects that version and, if it is offered, persists it; picking one in the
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
  so the sidebar renders it as an inert entry with a "new" badge and the pager skips it. Phase 2 serves those URLs
  from the docs shell; until it lands, a new page is only readable once it reaches production.
- The markdown pipeline is lazy: `lib/docs/remote-load.ts` is the only client-reachable module importing
  `lib/docs/pipeline.ts`, and it is reached through a dynamic `import()`. Readers on the baked version never download
  it. Never import `@/lib/docs/markdown` or `@/lib/docs/nav` for values from client code: both hold an eager glob of
  every doc.

## Cloudflare Workers

Cloudflare Workers serves the site as static assets: `pnpm cf:prepare` adapts the built `_headers` and `_redirects` in
place, and one Worker, `cloudflare/worker.ts`, answers in front of the assets. It does the
[root locale redirect](#root-locale-redirect), [crawler logging](#crawler-logging) and markdown negotiation (a client
whose `Accept` prefers `text/markdown` gets the markdown twin of a page), and answers with a 301 for slashless and
uppercase paths and, in production, for `www` and `http` requests (`CANONICAL_HOST`). Keep the Worker a thin shell over
pure, unit-tested modules in `lib/`.

| `SITE_ENV` | Worker                                 | Address                                                                                    |
| ---------- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `lts`      | `vocdoni-io`                           | `https://vocdoni.io`                                                                       |
| `stg`      | `vocdoni-io-stg`                       | `https://stg.vocdoni.net`                                                                  |
| `dev`      | `vocdoni-io-dev`                       | `https://vocdoni-io-dev.<subdomain>.workers.dev`                                           |
| `preview`  | Preview of `vocdoni-io-dev`, see below | `https://pr-<n>-vocdoni-io-dev.<subdomain>.workers.dev`, `docs-pr-<n>-` for vocdoni-docs   |

`dev`, `stg` and `lts` are also the names of the `wrangler.jsonc` environments. In GitHub, `lts` uses the environment
`production`, and `dev` and `stg` use `develop`. `<subdomain>` is the `CLOUDFLARE_WORKERS_SUBDOMAIN` variable. The `lts` and `stg` Workers also answer on their `workers.dev` address, and
every `workers.dev` address is served with `X-Robots-Tag: noindex`. The `vocdoni.io` and `stg.vocdoni.net` domains are
attached to their Workers outside `wrangler.jsonc`.

`.github/workflows/site.yml` builds the site and checks the Worker on the runner with `pnpm cf:parity` on every run,
pull requests included. A deploy then runs `wrangler deploy`, repeats the check against the Worker's `workers.dev`
address, and waits until [`/version.json`](#versionjson) at the public address names the new site commit, docs commit and
API version.

The deploy needs the secret `CLOUDFLARE_API_TOKEN`, held by the `production` and `develop` environments only, never
repository-wide. Before adding it, restrict the deployment branches of both to `main` (Settings > Environments;
`production` also needs `lts` while that branch publishes): a pull request runs its own copy of the workflows, so
without this anyone who can push a branch can name an environment and read its secrets. The preview job uses `develop` and always runs from `main`, so it satisfies the restriction. The same
goes for `develop` in vocdoni-docs, which deploys the dev site and its own previews through these workflows.

To run it locally: `pnpm build && pnpm cf:prepare && pnpm cf:dev`, then
`pnpm cf:parity http://127.0.0.1:8787` (add `--noindex` for a `NOINDEX=true` build).

To undo a deploy, choose Rollback on an earlier version in the dashboard (Workers & Pages, the Worker, Deployments), and
revert the change on `main`, or the next push publishes it again.

### Pull request previews

`site.yml` uploads the pull request's build as an artifact, and `.github/workflows/preview.yml` publishes it with
`wrangler preview` and comments the address on the pull request.

- Only pull requests from a branch of this repository get one. A fork gets the build and the runner check.
- The address is public.
- It serves the pull request's static build with the Worker and `wrangler.jsonc` of `main`. A change to either is
  checked only by the runner check in `site.yml`, or locally with `pnpm cf:dev`.
- Closing the pull request does not remove it. Cloudflare keeps 100 previews per Worker on the free plan and deletes
  the least recently deployed one.

### Root locale redirect

The Worker answers `/` with a 302 to `/<locale>/`. The locale is the `nf_lang` cookie when it names a supported locale,
else the `Accept-Language` entries, ordered by q-value, matched under `matchLocale` in `lib/locale-match.ts` (exact
region, then base language, then region code), else `en`. A `_redirects` rule cannot do this, because it cannot branch
on a request header. If the Worker throws, the prerendered shell at `/index.html` is served from the assets and
client-side detection takes over. The response is `Vary: Accept-Language, Cookie` with `no-store`, so a cache never
hands one visitor's locale to another. `nf_lang` is a contract with `setLocalePreference`, which writes only the locale
code. `pnpm dev` serves the shell at `/`, so verify this redirect with `pnpm cf:dev` or on a pull request preview.

### Crawler logging

The Worker reports each page fetch by a crawler or AI agent to PostHog as a `$http_log` event, sent to
`<POSTHOG_HOST>/i/v0/e/`. It reports only `GET` requests of documents (extensionless paths and `.html`, `.md`, `.txt`,
`.xml`, `.json`, except Vike's `*.pageContext.json` navigation payloads) that `classifyAgent` in
`lib/agent-category.ts` recognises: by Cloudflare's verified bot category when the request has one, else by its user
agent. The event carries `agent_category` (for example `crawler;ai` or `ai-agent;user`), `agent_category_source`
(`cloudflare` or `user-agent`, which can be spoofed), `cf_ray` and `$lib: cloudflare-worker`.

Logging is on when the Worker has `POSTHOG_KEY`; `POSTHOG_HOST` is optional (default `https://eu.i.posthog.com`). The
deploy step passes both to `wrangler deploy` as `--var` from the GitHub environment, and only `production` defines
them, so a changed value applies from its next deploy. Reporting never changes the response, and there is no
`status_code` by design: the event is built before the response exists.
