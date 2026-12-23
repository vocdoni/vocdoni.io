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
| `POSTHOG_KEY` | Public PostHog browser-ingestion key. Must be the **same** `phc_` key as app.vocdoni.io. The deploy workflow passes the same value to the Worker for crawler logging ([details](docs/deployment.md#crawler-logging)) |
| `POSTHOG_HOST` | PostHog browser-ingestion host, optional (defaults to the EU cluster). Crawler logging reports to the same host |
| `PLAUSIBLE_DOMAIN` | Plausible Analytics domain |
| `SAAS_URL` | SaaS backend base URL, the same `SAAS_URL` as vocdoni-app; the pricing calculator reads `GET /pricing` from it. Defaults to the development backend; production sets it in its GitHub environment (allowlisted in the CSP) |
| `RECAPTCHA_SITE_KEY` | reCAPTCHA v3 site key |
| `SITE_URL` | Public base URL (used for canonical tags and sitemaps) |
| `NOINDEX` | Set to `true` on non-production deploys to keep them out of search indexes |

## Deployment

Cloudflare Workers serves the site ([details](docs/deployment.md#cloudflare-workers)). `.github/workflows/deploy.yml` calls `.github/workflows/site.yml`, which builds the site with one commit of [vocdoni-docs](https://github.com/vocdoni/vocdoni-docs) and deploys it. lts takes its values from the GitHub environment `production`, dev and stg from `develop`, and pull requests from `pull request`. `.github/workflows/preview.yml` publishes the pull request previews.

| Trigger                   | Deploys             | Developer docs                                                                              |
| ------------------------- | ------------------- | ------------------------------------------------------------------------------------------- |
| Push to `main`            | dev, stg and lts    | dev: the head of vocdoni-docs `main`. stg and lts: the ones each site already serves.       |
| Dispatch by vocdoni-infra | stg or lts          | The ones its release manifest pins.                                                         |
| Pull request              | a preview           | Production's. `stg-docs.yml` also builds with staging's, without publishing.                |

lts is `vocdoni.io` and the only indexable deploy: the others ship `X-Robots-Tag: noindex`. A push skips stg or lts while its site has no `/version.json`, that is, until vocdoni-infra deploys it for the first time.

Variables and secrets:

- Repository-wide: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_WORKERS_SUBDOMAIN` (the `<subdomain>` in the account's `<worker>.<subdomain>.workers.dev` addresses) and the `EMAILJS_*` variables.
- `production` and `develop`: the secret `CLOUDFLARE_API_TOKEN`. Both need the [branch restriction](docs/deployment.md#cloudflare-workers); without it, a pull request can read the token. The `pull request` environment holds nothing.
- `production`: `GTM_ID`, `PLAUSIBLE_DOMAIN`, `POSTHOG_KEY`, `POSTHOG_HOST`, `RECAPTCHA_SITE_KEY` and `SAAS_URL`. An unset analytics variable cleanly disables that script, which is what you want outside production; `POSTHOG_HOST` is optional and defaults to the EU cluster. Without `RECAPTCHA_SITE_KEY` the contact form returns `config_error` on submit. `SAAS_URL` defaults to the development backend; `production` must set it to `https://saas-api-lts.vocdoni.net`, or it quotes prices from dev.
- `PLATFORM_URL` and `APP_URL` are optional and default to the production dashboard and app.

A deploy without the token, the account id or the subdomain fails before the build.

### Releasing

Merging to `main` publishes to vocdoni.io. It never changes the developer docs there: `releases/lts.yaml` in vocdoni-infra decides them. `curl https://vocdoni.io/version.json` shows the site commit, the docs commit and the API version.

Until the rollout of [#346](https://github.com/vocdoni/vocdoni.io/issues/346) ends, vocdoni.io is still published from the `lts` branch. Do not merge `main` into it before then: `main`'s workflows do not run on `lts`, so nothing would deploy and nothing would fail. Hotfixes go directly on `lts`.

### Documentation staging

The `stage` branch is a content-only holding branch for `/developers/docs` markdown - it is **not** a deployment environment. No workflow deploys from it, so it has no GitHub environment, no secrets and no Worker of its own. Merging docs into `stage` makes them readable within minutes on any live site (production, dev, or a PR preview) that has the docs version selector set to "Stage" (or is opened with `?version=stage` in the URL, which is how you share a link to it) - the browser fetches `content/developers/docs/**` from that branch at runtime, not at build time. See [docs/deployment.md](docs/deployment.md#documentation-versions) for how that fetch works.

## Redirects

All legacy URL redirects (301s) are defined in **`lib/legacyRedirects.ts`** (the single source of truth). `buildRedirectsFile` renders them into the `_redirects` file that `plugins/legacy-redirects.ts` emits into `dist/client` at build time (never committed).

To add, change, or remove a redirect, edit `lib/legacyRedirects.ts` only.

The bare `/` is not in `_redirects`: it is a 302 from the Worker ([details](docs/deployment.md#root-locale-redirect)), which picks the `nf_lang` cookie first, then the full `Accept-Language` list, then `/en/`. `setLocalePreference` (`lib/localeDetection.ts`) writes `nf_lang` with the locale code only, for one year, `SameSite=Lax; Secure`. Every page URL uses the trailing-slash form (`lib/url-form.ts`).

## Contributing

Please review our [development guidelines](https://developer.vocdoni.io/development-guidelines) and the [AGENTS.md](./AGENTS.md) contributor guide before opening a pull request.

If you work with a coding agent (Claude Code, Codex, Cursor, ...), it needs the `contributing` and `comments` skills from [vocdoni/skills](https://github.com/vocdoni/skills). Agents install them on their own following [AGENTS.md](./AGENTS.md#required-agent-skills); [`docs/agent-skills.md`](./docs/agent-skills.md) has the details.

## License [![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)

This repository is licensed under the [GNU General Public License v3.0](./LICENSE).

Copyright © 2025 Vocdoni.
