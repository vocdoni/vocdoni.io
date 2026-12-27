# Cloudflare Workers migration

Netlify serves every deploy of vocdoni.io: production, staging, dev and the pull request previews. This repository also
holds what is needed to serve the same site from Cloudflare Workers
([#343](https://github.com/vocdoni/vocdoni.io/issues/343)), and none of it deploys on its own: there is no Cloudflare
account wired to the repository, the only workflow is started by hand, and it does nothing until a repository variable
is set. Merging to `main` and opening a pull request behave as described in [deployment.md](deployment.md).

This page describes what exists, how to run it on your machine, how the Cloudflare site differs from the Netlify one,
what nobody has been able to test yet, and the steps to move production and to go back.

## What is in the repository

| Piece                                  | What it does                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `cloudflare/worker.ts`                 | One Worker in front of the prerendered files. It replaces the three functions in `netlify/edge-functions/`.   |
| `lib/cloudflare-assets.ts`             | Rewrites the build's `_headers` and `_redirects` into the form Cloudflare reads.                              |
| `scripts/cloudflare/prepare-assets.ts` | `pnpm cf:prepare`: applies that rewrite to `dist/client` and checks Cloudflare's file limits.                 |
| `lib/agent-category.ts`                | Classifies a request as a crawler or an AI agent, which Netlify did with its `netlify-agent-category` header. |
| `scripts/cloudflare/parity.ts`         | `pnpm cf:parity`: requests a running site and compares the answers with the expected ones.                    |
| `wrangler.jsonc`                       | The Worker configuration: one Worker per environment.                                                         |
| `.github/workflows/cloudflare.yml`     | The manual deploy workflow.                                                                                   |

The Netlify files (`netlify.toml`, `netlify/`, `site.yml`, `deploy-netlify.yml`) are untouched.

### The Worker

The Worker runs before the static files on every path except `/assets/*`, `/images/*`, `/fonts/*`, `/blog/images/*`
and `*.pageContext.json` (`run_worker_first` in `wrangler.jsonc`), which Cloudflare serves directly. It redirects `www`
and `http` to `https://<CANONICAL_HOST>` (set on the production and staging Workers), reports crawler and AI agent page fetches
to PostHog when `POSTHOG_KEY` is set, answers `/` with a 302 to the visitor's locale, serves the markdown twin of a
page to a `GET` that asks for `text/markdown`, and otherwise serves the file. Cloudflare answers 307 when it adds a
trailing slash or drops `.html`, and the Worker turns that into a 301.

If answering throws, the Worker serves the static file for the request, so `/` still gets the prerendered shell. A
Worker that fails to start is different: Cloudflare answers with its own error page and there is no setting like
Netlify's `onError: 'bypass'`. The parity run before each deploy is the guard against that.

Cloudflare applies `_headers` to the files it serves, to their 404s and to their redirects, but
[not to a response the Worker builds](https://developers.cloudflare.com/workers/static-assets/headers/). The `www`,
`http` and `/` redirects therefore carry only `Strict-Transport-Security`, plus `Vary` and `Cache-Control` on `/`.

### The prepare step

`pnpm cf:prepare` rewrites `dist/client/_headers` and `dist/client/_redirects` in place. Run it after `pnpm build` and
only for Cloudflare: a prepared build must not be uploaded to Netlify. Running it twice changes nothing.

What it changes:

- `_redirects`: every source without a wildcard is written twice, as `/old` and `/old/`, because Netlify redirects
  both forms and [Cloudflare matches the source exactly](https://developers.cloudflare.com/workers/static-assets/redirects/).
  The status is always written out, because Netlify defaults to 301 and Cloudflare to 302.
- `_headers`: Cloudflare allows one `*` per path, so every `*` but the last becomes a placeholder
  (`/*/blog/*.md` becomes `/:seg1/blog/*.md`).
- `_headers`: `Strict-Transport-Security: max-age=31536000` is added to the `/*` block. Netlify sends it by default
  and Cloudflare does not.
- `_headers`: a block for `https://:worker.:subdomain.workers.dev/*` with `X-Robots-Tag: noindex` is added, so no
  `workers.dev` address is indexed.

Cloudflare drops or misreads a rule it cannot parse, with a warning at most. So the step accepts a narrow set of rule
shapes and fails on anything else, quoting the line and the reason; the shapes are in `lib/cloudflare-assets.ts`. It
also fails when a redirect would hide a file of the build (Netlify serves the file, Cloudflare the redirect), when
`/old/*` has no rule for `/old` before it, and when one of
[Cloudflare's limits](https://developers.cloudflare.com/workers/platform/limits/) is passed. A redirect with a
condition, such as `Language=ca`, is rejected on purpose: Cloudflare has no conditions and would apply the rule to
everyone.

### The wrangler environments

| `--env` | Worker           | Site              | Notes                                                     |
| ------- | ---------------- | ----------------- | --------------------------------------------------------- |
| `dev`   | `vocdoni-io-dev` | the dev site      | Pull request previews are Previews of this Worker.        |
| `stg`   | `vocdoni-io-stg` | `stg.vocdoni.net` | `CANONICAL_HOST` is `stg.vocdoni.net`.                    |
| `lts`   | `vocdoni-io`     | `vocdoni.io`      | `CANONICAL_HOST` is `vocdoni.io`. The only indexable one. |

Each Worker is reachable at `https://<worker>.<subdomain>.workers.dev`, where `<subdomain>` is the account's
`workers.dev` subdomain. `wrangler.jsonc` has no `routes`, so no Worker answers on a domain of ours: adding them is the
cutover. `workers_dev` is off at the top level and on in each environment, so a deploy without `--env` publishes
nothing reachable. The top-level name, `vocdoni-io-local`, only serves `pnpm cf:dev`.

### The manual workflow

`.github/workflows/cloudflare.yml` ("Deploy to Cloudflare (manual)") has one trigger, `workflow_dispatch`. Its job runs
only when the repository variable `CLOUDFLARE_DEPLOY` is `true`, and for `dev`, `stg` and `lts` only when dispatched
from `main`. It also needs two secrets and a variable that do not exist yet ([Cutover](#cutover), step 1). It adds no
check to pull requests and never submits to IndexNow.

| Input         | Value                                                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `env`         | `dev`, `stg`, `lts` or `preview`.                                                                                                                                                                                                                                                                       |
| `pr`          | The pull request number of a preview. It must be open, mergeable and from this repository.                                                                                                                                                                                                              |
| `head_sha`    | Required for a preview: the full commit of the pull request's head that you reviewed. The run fails if the pull request has moved since.                                                                                                                                                                |
| `docs_sha`    | Optional full vocdoni-docs commit; for `stg` and `lts` it must be on docs `main` or a hotfix branch. Without it `dev` takes docs `main`, a preview production's docs (or docs `main` while production has no `/version.json`), and `stg` and `lts` the docs their live site reports in `/version.json`. |
| `api_version` | The saas-backend version `docs_sha` describes. Required with `docs_sha` for `stg` and `lts`, and ignored without it.                                                                                                                                                                                    |

A run builds the site, runs `pnpm cf:prepare`, checks the Worker on the runner with the parity cases, deploys, waits
for `/version.json` on the `workers.dev` address to report the commit and runs the parity cases against that address.
A preview is a Cloudflare Preview of the dev Worker named `pr-<n>`, built for its own URL,
`https://pr-<n>-vocdoni-io-dev.<subdomain>.workers.dev`; once it succeeds, a second job comments that URL on the pull
request. A `stg` or `lts` run whose live site has no `/version.json` fails and asks for `docs_sha` and
`api_version`. Only the `lts` Worker gets `POSTHOG_KEY`, so only production logs crawlers, as on Netlify.

A preview runs the pull request's code on the runner before the deploy step, so that code can reach the Cloudflare
token, which can also deploy production. Dispatch previews only for pull requests you trust, after reading the code:
`head_sha` ties the run to the commit you read, so a push made afterwards is not built.

```bash
gh workflow run cloudflare.yml --ref main -f env=dev
gh workflow run cloudflare.yml --ref main -f env=preview -f pr=123 -f head_sha=<full commit>
```

## Run it locally

No Cloudflare account is needed. `pnpm build` downloads the developer docs, so it needs the network.

```bash
pnpm build                                        # writes dist/client
pnpm cf:prepare                                   # adapts _headers and _redirects, checks the limits
pnpm cf:dev                                       # serves the Worker on http://127.0.0.1:8787
pnpm cf:parity http://127.0.0.1:8787 --noindex    # in a second terminal
```

`pnpm cf:parity <url>` prints one `FAIL` line per case that does not match and exits 1 on any failure. It takes two
options:

- `--noindex`: expect `X-Robots-Tag: noindex, nofollow`. Use it for a build made with `NOINDEX=true` and leave it out
  otherwise. A failing `x-robots-tag` case alone means the option does not match the build.
- `--target netlify`: leave out the cases that only hold on Cloudflare.
  `pnpm cf:parity https://vocdoni.io --target netlify` checks that the cases describe what production does today,
  with read-only requests, four at a time.

When `cf:prepare` fails, fix the rule at its source (`lib/legacyRedirects.ts` for redirects, `plugins/well-known.ts`
for headers), never in `dist/client`, and build again. Many `request failed` lines from `cf:parity` mean nothing
answers at the URL.

Never run `wrangler deploy` without `--dry-run`, `wrangler preview` or `wrangler rollback` from your machine unless you
are following one of the runbooks below. `pnpm exec wrangler deploy --dry-run --env dev` bundles the Worker and prints
its bindings without uploading.

## Differences from Netlify

The parity cases cover what must stay the same: every legacy redirect in both slash forms, the trailing-slash 301s,
the root redirect, the security headers, markdown negotiation and the 404s. These are the known differences:

| Topic                    | Netlify today                                                         | Cloudflare                                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 404 page                 | The English page for every path.                                      | The page of the path's language: `/ca/nope` gets the Catalan one.                                                                               |
| `/en/index.html`         | 200.                                                                  | 301 to `/en/`.                                                                                                                                  |
| Trailing-slash redirects | Carry `Strict-Transport-Security` only.                               | Carry the full header set of `_headers`, CSP included.                                                                                          |
| `www` and `http`         | Every path is redirected.                                             | The paths the Worker does not run on (`/assets/*`, `/images/*`, `/fonts/*`, `/blog/images/*`, `*.pageContext.json`) are served, not redirected. |
| Who classifies a bot     | Netlify, in the `netlify-agent-category` header.                      | Cloudflare's verified category when the request has one, otherwise our user agent list, which a client can fake.                                |
| Crawler event            | `$lib: netlify-edge`, `netlify_agent_category`, `netlify_request_id`. | `$lib: cloudflare-worker`, `agent_category`, `agent_category_source` (`cloudflare` or `user-agent`), `cf_ray`.                                  |
| A failing function       | `/` falls back to the prerendered shell.                              | The same for an error while answering; a Worker that fails to start answers an error page.                                                      |

The category values keep their first word (`crawler` or `ai-agent`), so a PostHog filter on that word matches events
from both hosts.

## What is not proven yet

Checked so far, on 2026-12-27: the parity run passes all cases against the Worker running locally under
`wrangler dev`, and all the cases that apply to Netlify against `https://vocdoni.io` with `--target netlify`. Nothing has run on Cloudflare's
network. Until there is an account, these are unproven, and the cutover steps say where each one gets checked:

- A real preview, and that its URL is the one computed before the build. Previews are an
  [open beta](https://developers.cloudflare.com/workers/previews/) in wrangler 4.177.0. Three things are taken from the
  docs or assumed: the shape of `wrangler preview --json`, that `preview_urls: true` is what turns the Preview URLs
  on, and that a Preview deployment does not use up one of the Worker's 100 versions.
- That pnpm needs no build-script allowance for `workerd` on the CI runner, as it needed none locally.
- A rollback. The procedure below comes from Cloudflare's docs and has never been run.
- Whether Cloudflare fills in `verifiedBotCategory` on our plan. Its docs do not say which plans do. Without it every
  crawler is classified from its user agent.
- The `www` and `http` redirects. They are unit-tested, but need the real domains to be exercised.
- The `X-Robots-Tag: noindex` header on `workers.dev` addresses. The rule parses locally and can only match on a real
  `workers.dev` host.
- Custom domains. Read from wrangler 4.177.0's code, not run: a deploy from CI replaces a DNS record that is in the
  way of a domain listed in `routes`, and a deploy without `routes` leaves the attached domains alone. Whether a token
  from the "Edit Cloudflare Workers" template may write those DNS records is not known either.

## Cutover

Follow the steps in order. Netlify serves production until step 6, and every step before it can be abandoned without
any effect on the live sites.

Before you start, `cloudflare.yml` must be on `main`. The `vocdoni.io` and `vocdoni.net` zones already use Cloudflare's
nameservers, so no DNS provider changes. While `https://vocdoni.io/version.json` or
`https://stg.vocdoni.net/version.json` does not answer (until the rollout of
[#346](https://github.com/vocdoni/vocdoni.io/issues/346) ends), pass `docs_sha` and `api_version` to the `lts` and
`stg` runs.

### 1. Account and credentials

1. Put the account on the Workers Paid plan. The Worker runs on every page request, the free plan allows 100,000
   requests a day, and past that
   [requests fail instead of falling back to the files](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).
2. Note the account's `workers.dev` subdomain (Workers & Pages in the dashboard) and its
   [account ID](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/).
3. Create an API token from the "Edit Cloudflare Workers" template
   ([guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)), limited to this account
   and the `vocdoni.io` and `vocdoni.net` zones.
4. In GitHub, add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` and the variable
   `CLOUDFLARE_WORKERS_SUBDOMAIN` (the subdomain only, without `.workers.dev`), on the repository or on each of the
   environments `dev`, `stg`, `lts` and `pull request`. The `dev`, `stg` and `lts` environments come with the
   deploy model of #346, and the [README](../README.md#deployment) lists what each defines. If one does not exist
   yet, create it with those values: the workflow reads the same build variables as `site.yml`, and `stg` and `lts`
   must set `SITE_URL` to `https://stg.vocdoni.net` and `https://vocdoni.io`.
   Leave `SITE_URL` of `dev` alone: it is the Netlify dev site, and the workflow builds `dev` for its own Worker.
5. Check that nothing in the release flow of #346 reads the deployment records of the `dev`, `stg` and `lts` GitHub
   environments: each manual run adds one.
6. Set the repository variable `CLOUDFLARE_DEPLOY` to `true`. This is the switch: set it back to anything else to
   make the workflow inert again.

### 2. Dev site, then previews

1. Run the workflow with `env=dev`. When it is green, `https://vocdoni-io-dev.<subdomain>.workers.dev/version.json`
   reports the commit of `main`.
2. Run `pnpm exec wrangler versions list --env dev` and note the newest version. Commands run from your machine need
   `wrangler login` or a token of your own, as in [Roll back a deploy](#roll-back-a-deploy).
3. Run the workflow with `env=preview`, the number of an open pull request you trust and its head commit as
   `head_sha`. A green run proves the URL scheme, and the pull request gets a comment with the URL.
4. List the versions again. If the preview added one, previews eat into the 100 versions a rollback can reach on the
   dev Worker. That does not affect production, which is another Worker.
5. Before previews run on `pull_request`, split the workflow in two jobs: one without secrets that builds the pull
   request's code, and a second that deploys the result with the wrangler and the configuration of `main`. Otherwise
   any pull request from a branch of this repository can read a token that deploys production. Forks get no secrets
   and only build.
6. Then add the `pull_request` trigger, and a job on `pull_request: closed` that runs
   `pnpm exec wrangler preview delete --env dev --name pr-<n> --skip-confirmation`. Cloudflare keeps up to 500
   Previews per Worker on a paid plan and deletes the one deployed to least recently, so the cleanup is tidiness.
   Keep the Netlify previews until step 7.

### 3. Rehearse a rollback

Run the workflow with `env=dev` again after a new commit lands on `main`, so the dev Worker has two versions. Then
follow [Roll back a deploy](#roll-back-a-deploy) for the dev Worker and the older version, check that `/version.json`
reports the older commit, and run the workflow again to return to `main`. Repeat it on the production Worker in step
5, while it only answers on `workers.dev`. This is the rehearsal the issue asks for: record the dates and the results
in this file.

### 4. Staging and a custom domain test

Run the workflow with `env=stg`. The build is made for `https://stg.vocdoni.net` and served at
`https://vocdoni-io-stg.<subdomain>.workers.dev`.

Then prove what step 6 relies on, that a deploy replaces a DNS record that is in the way, on a hostname nobody uses:

1. In the Cloudflare dashboard, create a CNAME record `cf-test.vocdoni.io` that points anywhere, such as
   `apex-loadbalancer.netlify.com`, without the proxy.
2. Add `"routes": [{ "pattern": "cf-test.vocdoni.io", "custom_domain": true }]` to the `dev` environment in
   `wrangler.jsonc`, merge, and run the workflow with `env=dev`.
3. Check that the deploy succeeds with this token, that the record now points at the Worker, and that
   `pnpm cf:parity "https://cf-test.vocdoni.io" --noindex` passes.
4. Clean up: remove the `routes` from `wrangler.jsonc`, remove the domain from the `vocdoni-io-dev` Worker (Settings,
   Domains & Routes) and delete the record if it is still there.

To move staging itself, add `stg.vocdoni.net` to the `routes` of the `stg` environment in the same way, and check
that `curl -sI "http://stg.vocdoni.net/en/"` answers 301 to `https://stg.vocdoni.net/en/`. From then until step 7,
staging updates only when someone runs the workflow with `env=stg`, and the `stg` entry of the `main` job in
`deploy-netlify.yml`, which calls `site.yml`, fails its "Check what the site serves" step on each push to `main`, as
described for production at the end of step 6.

### 5. Production on workers.dev

Run the workflow with `env=lts`. This uploads the production build to `https://vocdoni-io.<subdomain>.workers.dev`,
and `vocdoni.io` is still Netlify. The production build has no `X-Robots-Tag` of its own, and on a `workers.dev`
address the parity cases expect `X-Robots-Tag: noindex`, so a green run proves that the `workers.dev` rule works and
that this copy of the site cannot be indexed.

The case expects the header to be exactly `noindex`, which assumes Cloudflare adds no robots header of its own on a
`workers.dev` host. If only that case fails, look at the value received first: a longer value that contains `noindex`
means the assumption is wrong and the case needs loosening, and a missing header means the rule does not work, so
delete the Worker or fix the rule before leaving it deployed.

Rehearse the rollback here too (step 3).

### 6. Move the production domains

This is the only step that changes what visitors get. Do `www.vocdoni.io` first: it only redirects, so it shows how
the switch behaves before the apex moves.

1. Write down the DNS records of `vocdoni.io` and `www.vocdoni.io` as they are in the Cloudflare dashboard. Going
   back needs them. On 2026-12-27 `www` is a CNAME to `apex-loadbalancer.netlify.com` and the apex resolves to
   Netlify's addresses, both without Cloudflare's proxy.
2. Review the zone's settings. A [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
   puts the hostname behind Cloudflare's proxy, so settings that did nothing while the records pointed straight at
   Netlify start to apply: anything that rewrites HTML or injects a script (the CSP would block it), cache rules, and
   bot blocking, which could turn away the crawlers and AI agents the site wants.
3. Open a pull request that adds the hostname to the `lts` environment in `wrangler.jsonc`:

   ```jsonc
   "routes": [{ "pattern": "www.vocdoni.io", "custom_domain": true }]
   ```

4. Merge, and run the workflow with `env=lts`. The deploy replaces the existing DNS record with one that points at
   the Worker, and Cloudflare issues the certificate. If the deploy is refused because of the existing record, run the
   workflow again and delete that record by hand only when the run reaches its "Deploy to Cloudflare" step, not
   before: while the hostname has no record it does not answer, and resolvers may cache the empty answer for up to 30
   minutes.
5. Check it:

   ```bash
   curl -sI "https://www.vocdoni.io/en/pricing/?a=1"    # 301 to https://vocdoni.io/en/pricing/?a=1
   ```

6. Repeat 3 and 4 with `{ "pattern": "vocdoni.io", "custom_domain": true }` added to the list. Keep
   `www.vocdoni.io` in it: a deploy may detach any custom domain the list leaves out. Then check production. The
   workflow's own parity run targets the `workers.dev` address, so run it against the domain:

   ```bash
   curl -sI "https://vocdoni.io/en/" | grep -i -E '^(server|cf-ray)'   # server: cloudflare
   curl -sI "http://vocdoni.io/en/"                                    # 301 to https://vocdoni.io/en/
   curl -s "https://vocdoni.io/version.json"                           # the commit you deployed
   pnpm cf:parity "https://vocdoni.io"                                 # every case must match
   ```

7. In PostHog, look for `$http_log` events with `$lib = cloudflare-worker`. Events with
   `agent_category_source = cloudflare` show that Cloudflare fills in `verifiedBotCategory` on this plan.

If a check fails and the cause is not obvious, go [back to Netlify](#go-back-to-netlify).

From this point until step 7 is merged, `site.yml` still deploys to Netlify. A merge to `main` does not reach
production until someone runs the workflow with `env=lts`, and the `lts` entry of the `main` job in
`deploy-netlify.yml`, which calls `site.yml`, fails its "Check what the site serves" step, because `vocdoni.io` no
longer reports the commit it uploaded. Keep that gap to hours, not days.

### 7. Make Cloudflare the deploy path

In `site.yml`, replace the "Install Netlify CLI" and "Deploy to Netlify" steps and the Netlify checks of "Resolve the
target" with the steps of `cloudflare.yml`: prepare, local parity, deploy, parity on the deployed site. That moves
pushes to `main`, the pull request previews and the dispatches from vocdoni-infra. Set `SITE_URL` of `dev` to its new
address in the same change. Then delete `cloudflare.yml` and the
`CLOUDFLARE_DEPLOY` variable, or keep the workflow as the manual path. Update the PostHog dashboards that filter on
`$lib = netlify-edge`, `netlify_agent_category` or `netlify_request_id`.

Three open pull requests meet this work, and whichever lands second adapts:

- [#341](https://github.com/vocdoni/vocdoni.io/pull/341) adds `Language=` redirects, which the prepare step rejects.
  On Cloudflare that choice goes in the Worker: for a path without a locale, pick the locale as for `/` and answer 302
  when `/<locale><path>/` exists. Count the redirects again, since each source is written twice.
- [#342](https://github.com/vocdoni/vocdoni.io/pull/342): its IndexNow steps must come after the wrangler deploy.
- [#356](https://github.com/vocdoni/vocdoni.io/pull/356) adds a "No page names staging" step to `site.yml`: copy it
  into `cloudflare.yml`, since the test that compares the two workflows covers the build variables only.

### 8. Remove Netlify

Only once production has run on Cloudflare long enough to trust it, because this ends the way back:

- Delete `netlify.toml`, `netlify/` and `tests/netlify/`, and the `NETLIFY_*` secrets and variables.
- Rename `buildNetlifyHeaders` and `buildNetlifyRedirects` (`plugins/well-known.ts`, `lib/legacyRedirects.ts`).
- Rewrite the Netlify parts of [deployment.md](deployment.md), the README and `AGENTS.md`, and fold this page into
  them.
- Delete the Netlify sites.

## Rollback

### Roll back a deploy

Use this when a deploy to Cloudflare broke a site and the earlier one was fine. A
[version](https://developers.cloudflare.com/workers/versions-and-deployments/) holds the Worker, its variables and
every static file, so going back restores the HTML and the assets without a build. The Workers are `vocdoni-io`
(production), `vocdoni-io-stg` and `vocdoni-io-dev`.

1. In the Cloudflare dashboard, open Workers & Pages, the Worker, Deployments. Each version shows as its message the
   commit it was built from. Open the menu beside the version to return to and choose Rollback.

   From a terminal instead: the token CI uses cannot be read back from GitHub, so sign in with
   `pnpm exec wrangler login`, or export a `CLOUDFLARE_API_TOKEN` of your own and `CLOUDFLARE_ACCOUNT_ID`. Run the
   commands in a checkout of this repository, because `--env` reads `wrangler.jsonc`:

   ```bash
   pnpm exec wrangler versions list --env lts                           # the 10 most recent
   pnpm exec wrangler rollback <version-id> --env lts --message "why"
   ```

2. Check `curl -s "https://vocdoni.io/version.json"`: `commit` is the older one. The change
   [takes a moment to reach every Cloudflare location](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).
3. **Revert the faulty change on `main` before anything else is merged.** A rollback does not touch the repository,
   and the next deploy from `main` publishes its head again.
4. If the developer docs had been released since that version, ask for the docs release to be dispatched again (see
   below).

What to know:

- **How far back.** Only the [100 most recent versions](https://developers.cloudflare.com/workers/platform/limits/)
  of a Worker can be rolled back to, and a version older than 30 days is deleted unless it is among those 100 or is
  the one deployed. Each deploy makes a version, and so does each change of a setting or a secret. That is enough to
  undo the last releases and is not an archive: to return to an older state, revert on `main` and deploy.
- **Open pages.** A page loaded before the rollback can ask for a hashed file under `/assets/` that the restored
  version does not have, and gets a 404 until it is reloaded
  ([version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)).
- **The docs go back too.** The restored `/version.json` reports the older `docs_sha` and `api_version`. A push to
  `main` reads them from the live site (`scripts/docs-resolve.mjs`) and builds with them again, so production keeps
  the older developer docs until vocdoni-infra dispatches the release again.
- **Custom domains are not part of a version.** A rollback keeps the Worker on its domains.

### Go back to Netlify

Use this when production misbehaves on Cloudflare and rolling back a deploy does not help. It works for as long as
the Netlify site exists: between steps 6 and 7 every push to `main` still deploys it, after step 7 it goes stale, and
after step 8 it is gone.

1. Stop the Cloudflare deploys first: a deploy that still lists the domains in `routes` takes them back and replaces
   the DNS records you are about to restore. Set `CLOUDFLARE_DEPLOY` to `false`, remove the `routes` from
   `wrangler.jsonc` on `main`, and after step 7 also revert the `site.yml` change, which makes pushes deploy to
   Netlify again and brings its site up to date.
2. In the Cloudflare dashboard, open the `vocdoni-io` Worker, Settings, Domains & Routes, and remove `vocdoni.io` and
   `www.vocdoni.io`. Right away, recreate the DNS records written down in step 6.1 of the cutover, without the proxy,
   replacing whatever record is left for each hostname.
3. Check `curl -sI "https://vocdoni.io/en/" | grep -i '^server'`: it answers `Netlify`.
4. Netlify cannot renew its certificate while the DNS points elsewhere. If browsers warn about the certificate, open
   the Netlify site's Domain management > HTTPS and provision or renew the certificate there. Netlify also
   [retries on its own](https://docs.netlify.com/manage/domains/troubleshooting/troubleshoot-ssl-and-https/).

Both hosts send the same `Strict-Transport-Security: max-age=31536000`, without `includeSubDomains` or `preload`, so
the header does not tie browsers to either one.
