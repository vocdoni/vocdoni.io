<p align="center" width="100%">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://vocdoni.io/images/vocdoni_logotype_full_blank.svg" />
      <source media="(prefers-color-scheme: light)" srcset="https://vocdoni.io/images/vocdoni_logotype_full_white.svg" />
      <img alt="Vocdoni" src="https://vocdoni.io/images/vocdoni_logotype_full_white.svg" />
    </picture>
</p>

<p align="center" width="100%">
    <a href="https://github.com/vocdoni/vocdoni.io/commits/main/"><img src="https://img.shields.io/github/commit-activity/m/vocdoni/vocdoni.io" /></a>
    <a href="https://github.com/vocdoni/vocdoni.io/issues"><img src="https://img.shields.io/github/issues/vocdoni/vocdoni.io" /></a>
    <a href="https://chat.vocdoni.io"><img src="https://img.shields.io/badge/discord-join%20chat-blue.svg" /></a>
    <a href="https://twitter.com/vocdoni"><img src="https://img.shields.io/twitter/follow/vocdoni.svg?style=social&label=Follow" /></a>
</p>

<div align="center">
  Vocdoni is the first universally verifiable, censorship-resistant, anonymous, and self-sovereign governance protocol.<br />
  Our main aim is a trustless voting system where anyone can speak their voice and where everything is auditable.<br />
  We are engineering building blocks for a permissionless, private and censorship resistant democracy.
  <br /><br />
  <a href="https://developer.vocdoni.io/"><strong>Explore the developer portal »</strong></a>
  <br /><br />
  <a href="https://vocdoni.io">Vocdoni Website</a>
  |
  <a href="https://vocdoni.app">Web Application</a>
  |
  <a href="https://explorer.vote/">Blockchain Explorer</a>
  |
  <a href="https://chat.vocdoni.io">Contact Us</a>
</div>

# vocdoni.io

The marketing website for [Vocdoni](https://vocdoni.io), built with [Vike](https://vike.dev/) and [React](https://react.dev/). It is a statically prerendered site served at `vocdoni.io`.

### Table of Contents

- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Environment Variables](#environment-variables)
- [Deployment](#deployment)
- [Redirects](#redirects)
- [Contributing](#contributing)
- [License](#license)

## Getting Started

```sh
pnpm install
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173) to view the site. `DOCS_DIR=../vocdoni-docs pnpm dev` serves a local docs checkout and reloads on its edits; without it `dev`, `build` and `test` use the docs production serves. Other useful commands:

| Command                       | Description                                 |
| ----------------------------- | ------------------------------------------- |
| `pnpm build`                  | Production build (outputs to `dist/client`) |
| `pnpm preview`                | Serve the production build locally          |
| `pnpm test`                   | Run Vitest in CI mode                       |
| `pnpm lint`                   | Check formatting with Prettier              |
| `pnpm validate`               | Run all lint, test, and guardrail checks    |
| `pnpm translations`           | Extract i18n keys with i18next-cli          |
| `pnpm shadcn add <component>` | Add a shadcn/ui component                   |

## Project Structure

```
pages/          Vike routes and page entry points (+Page.tsx, +config.ts, …)
components/     Shared UI building blocks (shadcn/ui lives under components/ui/)
layouts/        Page-level layout wrappers
hooks/          Reusable React hooks
lib/            Utility modules (including redirect rules and blog loader)
content/        Markdoc (.mdoc) content - the blog lives under content/blog/
locales/        i18n resources (en, es, ca + in-progress locales)
assets/         Static assets bundled by Vite
public/         Files copied as-is to the build output
tests/          Vitest unit tests
scripts/        Build-time and guardrail scripts
plugins/        Vite plugins (e.g. redirect file emitter)
.github/        CI/CD workflows
```

The blog is authored via Keystatic (admin at `/keystatic`, config in `keystatic.config.ts`) and stored as `.mdoc` files under `content/blog/`. See [`content/blog/AGENTS.md`](content/blog/AGENTS.md) for the authoring guide.

## Environment Variables

Create a `.env.local` file to override any variable locally. All of the following are build-time only:

| Variable | Description |
|---|---|
| `EMAILJS_PUBLIC_KEY` | EmailJS public key (contact form) |
| `EMAILJS_SERVICE_ID` | EmailJS service ID |
| `EMAILJS_TEMPLATE_ID` | EmailJS template ID for the contact form |
| `EMAILJS_PRICING_TEMPLATE_ID` | EmailJS template ID for the /pricing request form (separate from the contact form) |
| `GTM_ID` | Google Tag Manager container ID |
| `POSTHOG_KEY` | Public PostHog browser-ingestion key. Must be the **same** `phc_` key as app.vocdoni.io. Also set it on the Netlify site with the Functions scope for crawler logging ([details](docs/deployment.md#crawler-logging)) |
| `POSTHOG_HOST` | PostHog browser-ingestion host, optional (defaults to the EU cluster). If you override it, set the same value on the Netlify site (Functions scope) so crawler logging reports to the same host |
| `PLAUSIBLE_DOMAIN` | Plausible Analytics domain |
| `SAAS_URL` | SaaS backend base URL, the same `SAAS_URL` as vocdoni-app; the pricing calculator reads `GET /pricing` from it. Defaults to the development backend; production sets it in its GitHub environment (allowlisted in the CSP) |
| `RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key |
| `SITE_URL` | Public base URL (used for canonical tags and sitemaps) |
| `NOINDEX` | Set to `true` on non-production deploys to keep them out of search indexes |

## Deployment

Everything deploys to Netlify from `.github/workflows/deploy-netlify.yml`. It calls `.github/workflows/site.yml`, which builds the site with one commit of [vocdoni-docs](https://github.com/vocdoni/vocdoni-docs) and deploys it with the values of a GitHub environment:

| Trigger                   | Environment         | Developer docs                                                                              |
| ------------------------- | ------------------- | ------------------------------------------------------------------------------------------- |
| Push to `main`            | `dev`, `stg`, `lts` | `dev`: the head of vocdoni-docs `main`. `stg` and `lts`: the ones each site already serves. |
| Dispatch by vocdoni-infra | `stg` or `lts`      | The ones its release manifest pins.                                                         |
| Pull request              | `pull request`      | Production's. A second job only builds, with staging's.                                     |

`lts` is `vocdoni.io` and the only indexable deploy: the others ship `X-Robots-Tag: noindex`. A preview is served at `deploy-preview-<n>--<NETLIFY_SITE_NAME>.netlify.app`. A push skips `stg` or `lts` while its site has no `/version.json`, that is, until vocdoni-infra deploys it for the first time.

An environment that leaves a value out gets the repository's, and those name the dev site. So `stg` and `lts` must define their own:

- `NETLIFY_SITE_ID` (secret) - the Netlify site that receives the upload.
- `NETLIFY_SITE_NAME` - the name of that site, the `dev-vocdoni-io` in `dev-vocdoni-io.netlify.app`.
- `SITE_URL` - the public base URL the build bakes into canonical tags, `og:image` and the sitemap. Previews compute their own.

The workflow checks the three before it builds: the id must belong to the named site, and `stg` and `lts` must name the site and URL that `site.yml` expects. A mismatch fails the job.

- `GTM_ID`, `PLAUSIBLE_DOMAIN`, `POSTHOG_KEY`, `RECAPTCHA_SITE_KEY` - build-time values. Leaving any of the analytics variables unset cleanly disables that script, which is what you want outside production; `POSTHOG_HOST` is optional and defaults to the EU cluster. `RECAPTCHA_SITE_KEY` should be set everywhere or the contact form returns `config_error` on submit. `SAAS_URL` is optional and defaults to the development backend; the `lts` environment must set it to `https://saas-api-lts.vocdoni.net`, or production quotes prices from dev. `PLATFORM_URL` and `APP_URL` are optional and default to the production dashboard and app.

`NETLIFY_AUTH_TOKEN` and the `EMAILJS_*` variables are repository-wide.

### Releasing

Merging to `main` publishes to vocdoni.io. It never changes the developer docs there: `releases/lts.yaml` in vocdoni-infra decides them. `curl https://vocdoni.io/version.json` shows the site commit, the docs commit and the API version.

Until the rollout of [#346](https://github.com/vocdoni/vocdoni.io/issues/346) ends, vocdoni.io is still published from the `lts` branch.

### Documentation staging

The `stage` branch is a content-only holding branch for `/developers/docs` markdown - it is **not** a deployment environment. No workflow deploys from it, so it has no GitHub environment, no secrets and no Netlify site of its own. Merging docs into `stage` makes them readable within minutes on any live site (production, dev, or a PR preview) that has the docs version selector set to "Stage" (or is opened with `?version=stage` in the URL, which is how you share a link to it) - the browser fetches `content/developers/docs/**` from that branch at runtime, not at build time. See [docs/deployment.md](docs/deployment.md#documentation-versions) for how that fetch works.

### Cloudflare Workers

Netlify is the only host. The repository also holds a Worker, a `wrangler.jsonc` and a manual workflow that prepare a move to Cloudflare Workers; none of them deploys on its own. `pnpm cf:prepare`, `pnpm cf:dev` and `pnpm cf:parity` run it locally. See [docs/cloudflare-migration.md](docs/cloudflare-migration.md) for what exists, the cutover and the rollback.

## Redirects

All legacy URL redirects (301s) are defined in **`lib/legacyRedirects.ts`** (the single source of truth). `buildNetlifyRedirects` renders them into the `_redirects` file that `plugins/legacy-redirects.ts` emits into `dist/client` at build time (never committed).

To add, change, or remove a redirect, edit `lib/legacyRedirects.ts` only.

The bare `/` is not in `_redirects`: it is a 302 from the `netlify/edge-functions/root-locale.ts` edge function, which picks the `nf_lang` cookie first, then the full `Accept-Language` list, then `/en/`. `setLocalePreference` (`lib/localeDetection.ts`) writes `nf_lang` with the locale code only, for one year, `SameSite=Lax; Secure`. Every page URL uses the trailing-slash form (`lib/url-form.ts`).

## Contributing

Please review our [development guidelines](https://developer.vocdoni.io/development-guidelines) and the [AGENTS.md](./AGENTS.md) contributor guide before opening a pull request.

If you work with a coding agent (Claude Code, Codex, Cursor, ...), it needs the `contributing` and `comments` skills from [vocdoni/skills](https://github.com/vocdoni/skills). Agents install them on their own following [AGENTS.md](./AGENTS.md#required-agent-skills); [`docs/agent-skills.md`](./docs/agent-skills.md) has the details.

## License [![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)

This repository is licensed under the [GNU General Public License v3.0](./LICENSE).

Copyright © 2025 Vocdoni.
