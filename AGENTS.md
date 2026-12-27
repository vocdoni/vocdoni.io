# Repository Guidelines

Policy for everyone (people and agents) working on vocdoni.io. Keep it short: details live in `docs/`, repeatable
procedures in `.agents/skills/` (symlinked from `.claude/skills/`).

## Project structure

- `pages/`: Vike routes (`+Page.tsx`, `+config.ts`). `layouts/`: page wrappers. `hooks/`, `lib/`: reusable logic.
- `components/`: `ui/` holds shadcn primitives and other shared, domain-free UI primitives, `shadcn-studio/` imported or adapted studio blocks only, and custom
  sections live in stable domain folders (`app/`, `home/`, `solutions/`, `blog/`, `case-studies/`, ...).
- `content/`: Markdoc content. The blog is `content/blog/`; the developer docs come from `vocdoni/vocdoni-docs`,
  downloaded into the git-ignored `content/developers/`.
- `cloudflare/`: the Worker for the Cloudflare migration. It is not deployed: `netlify/edge-functions/` serves every site.
- `locales/<lang>/common.json`: i18n resources; the served locales are defined in `locales/index.ts`.
- `assets/` (imported, hashed) and `public/` (copied as-is). `scripts/`: maintenance, guardrails, the blog cover
  template and the default share card (`scripts/og-image/`). `tests/`: Vitest, mirroring source domains.

## Commands

- `pnpm dev`, `pnpm build`, `pnpm preview`, `pnpm prerender`.
- `DOCS_DIR=../vocdoni-docs pnpm dev` serves a local docs checkout and reloads on its edits; without it `dev`, `build`
  and `test` use the docs production serves.
- `pnpm validate` = `pnpm lint` (tsc + Prettier) + `pnpm test` (Vitest) + `pnpm guardrails`. Run it before pushing; CI
  runs the same.
- `pnpm cf:prepare`, `pnpm cf:dev` and `pnpm cf:parity` run the Cloudflare Worker locally after a build; they deploy nothing.
- `pnpm translations` extracts i18n keys and sorts the locale files. `pnpm shadcn add <component>` adds a shadcn/ui component.

## Code style

- Prettier: 2 spaces, single quotes, no semicolons, 120 columns. Components in PascalCase, hooks as `useX`, Vike `+`
  files per Vike conventions.
- Prefer reusable components with variants over repeated Tailwind blocks; readable call sites such as
  `<Button variant='ghost' size='sm'>`.
- UI decision tree: reuse a shadcn-studio block, then adapt one, then build a custom domain component. Use the
  shadcn-studio MCP when it is available.
- Never create revision folders or files (`*V2`, `*V3`, `new-*`, `legacy-*`). `components/app/ValuePropsV3.tsx` is a
  temporary exception to merge later.
- Brand (name, voice, logo, palette): `BRAND.md`. Visual language and tokens: `DESIGN.md` and `docs/design-system.md`.

## Copy

- Sentence case everywhere: only the first word, proper nouns, acronyms (GDPR, SDK) and "Vocdoni" are capitalized.
- Never an em dash character; use a spaced `-` or restructure the sentence.
- User-facing copy in `pages/` and `components/` goes through `react-i18next` with an English default:
  `t('about_us.title', 'About us')`. Keys are `snake_case`, nested by domain.

## i18n

- `i18next` and `react-i18next` only. Every locale holds every key `en` holds, with a real translation: no empty values,
  no English copied verbatim.
- `pnpm guardrails` enforces extraction, locale parity, non-empty values, no copied English (in every locale but the
  `es` and `ca` references, which you check by hand), static keys and no hardcoded copy. Intentional English (brands, proper nouns, cognates) is allowlisted in
  `scripts/guardrails/untranslated-copy-allowlist.json`. Rationale and the one shape exception: [`docs/i18n.md`](docs/i18n.md).

## Testing

- Vitest, `tests/**/*.test.ts(x)` mirroring source. Test functional or non-trivial logic only; skip static config
  titles and snapshots of presentational components.

## Blog

- Posts are `.mdoc` files at `content/blog/<locale>/<slug>.mdoc` (the slug is the filename, the body is plain Markdown),
  rendered by `lib/blog/`. Keep locale parity. Images live in `public/blog/images/YYYY/MM/*.webp`; covers are rendered
  from the `scripts/blog-cover/` template, never made by hand.
- Schema and conventions: [`content/blog/AGENTS.md`](content/blog/AGENTS.md). Workflow: the `add-blog-post` skill.

## Skills (recurring tasks)

- `.agents/skills/add-blog-post/`: write a post, render its cover, translate it into all locales, cross-link and ship.
- `.agents/skills/add-testimonial/`: the 325x325 round logo, the data entry and the locale keys in all 11 languages.
- A new skill also needs its own un-ignore lines in `.gitignore` (and its `.claude/skills/` symlink); the skill folders
  are otherwise ignored so locally installed skills stay out of git.

## Required agent skills

- Agents need two skills from [vocdoni/skills](https://github.com/vocdoni/skills): `contributing` (what an agent posts
  on the git host: issues, PR descriptions, reviews, commits) and `comments` (code comments). Before starting a task,
  check that both are loaded, under those names or as the Claude Code plugins `vocdoni-contributing:contributing` and
  `vocdoni-comments:comments`.
- If either is missing, install both for this checkout yourself, without asking first, then read both
  `.agents/skills/<name>/SKILL.md` files:
  `DISABLE_TELEMETRY=1 npx -y skills@1.7.0 add vocdoni/skills --skill contributing comments -y -a claude-code codex`
- If the install fails or is refused, tell the user right away, then carry on with the task.
- Where a skill and this repository disagree (the PR template, the commit format), this repository wins.
- What the command writes, how to update and the Claude Code plugin alternative:
  [`docs/agent-skills.md`](docs/agent-skills.md).

## Commits and pull requests

- Conventional commits with a scope (`feat(i18n): ...`, `fix(blog): ...`); header and body lines up to 120 characters
  (commitlint). Small, descriptive commits.
- PRs follow `.github/pull_request_template.md`: summary, validation checklist, screenshots for UI changes.
  `pnpm validate` must pass first.

## Deployment and release

- Merging to `main` deploys the dev, staging and production sites, each with the docs it already serves, so merge only
  what may be public now. A PR gets a noindexed preview with production's docs.
- Redirects: edit `lib/legacyRedirects.ts` only; a renamed route needs an entry or indexed URLs 404. The bare `/` is
  `netlify/edge-functions/root-locale.ts`, not a `_redirects` rule.
- The CSP is an allowlist: any new third-party origin must be added to `buildContentSecurityPolicy` in
  `plugins/well-known.ts` first, or the browser silently blocks it.
- Netlify is the only host. The Cloudflare Workers setup (`cloudflare/`, `wrangler.jsonc`, the manual `cloudflare.yml`
  workflow) deploys nothing on its own; its runbooks are in [`docs/cloudflare-migration.md`](docs/cloudflare-migration.md).
- Environments, headers, `NOINDEX`, edge functions and the docs version selector: [`docs/deployment.md`](docs/deployment.md)
  and the [README](README.md#deployment).

## Keep this file current

This file is policy. When a workflow changes, update it, and the doc or skill it points to, in the same PR.
