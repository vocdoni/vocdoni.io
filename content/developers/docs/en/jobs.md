---
title: Jobs
lead: Some operations take longer than a single request should wait - process publishing, status changes and metadata edits, and bulk member imports sent with ?async=true. These return a job id you poll until the work finishes.
group: core_concepts
order: 60
---

Anything that touches the chain - publishing a process, changing its status, editing its published
text, relaying a vote - and
bulk member imports sent with `?async=true` run **asynchronously**. The write returns a **`jobId`**, and you poll one endpoint
to learn the outcome. This is the async spine of the API.

## Polling a job

The generic job endpoint is **public** - the job id is the capability. Poll it until `status` is
`completed` or `failed`, then read the result. Everyone gets the status, the result and, for every job
but an import, its `errors`. The `errors` of a member import (`org_members`) name rows and can
reference member data, so they are returned **only to a logged-in manager/admin** (a dashboard
session) - scoped API keys are treated as anonymous on this endpoint.

- **GET** `/jobs/{jobId}`

:::code-tabs

```bash
curl -s "$B/jobs/$JOBID"     # public (the errors of a member import need a manager session)
```
```ts
const job = await client.jobs.get(jobId) // a single poll; see below to poll to completion
```
:::

```jsonc
{ "jobId": "a1b2c3...",
  "type": "publish_voting_process",   // org_members | publish_voting_process | set_process_status |
                                      //   set_process_census | set_process_end_date |
                                      //   set_process_metadata | relay_vote | relay_votes
  "status": "completed",              // pending | completed | failed
  "result": { "status": "READY",      // on status change: the new status; on an end date
                                      //   change: the requested end date
              "processId": "",        // on relay_vote: the target on-chain election id (the
                                      //   question's upstreamId), readable while pending
              "nullifier": "",        // on relay_vote: the vote nullifier (readable while pending)
              "voteID": "" },         // on relay_vote: the nullifier as assigned on chain (on success)
  "errors": [] }                      // why the job failed; omitempty (absent when empty). On a member
                                      //   import: per-row failures, manager session only
```

| Field | Type | Description |
| --- | --- | --- |
| `jobId` | string | Identifier returned when the work was enqueued. |
| `type` | string | What kind of work the job performs. |
| `status` | string | pending, completed or failed. |
| `result` | object | On success, details such as an address or vote id. |
| `errors` | string[] | Why the job failed, returned to every caller. On a member import it holds the per-row failures instead (`line N:` prefixed), returned only to a logged-in manager/admin (dashboard session): scoped API keys and anonymous callers get status and counters only. `omitempty`, so absent when empty. |

Rules of thumb:

- The call always returns `200`, even for failures - branch on the **`status`** field.
- `completed`: read `result`. `failed`: **fail fast** (don't keep polling); read `errors` for the
  reason. Anything else: keep polling (every ~2s is plenty).
- A member import never ends `failed`: it ends `completed` even when rows could not be stored, so
  check its counters - see [The members-job](#the-members-job).
- A chain job (`publish_voting_process`, `set_process_status`, `set_process_end_date`, `set_process_census`, `relay_vote`, `relay_votes`) may stay `pending` through a [scheduled maintenance window](/developers/docs/api-conventions#scheduled-maintenance). Do not time it out - it will run as soon as the window ends.

:::code-tabs[poll to completion]

```ts
// Polls until the job is done; throws JobFailedError on failure.
const job = await client.jobs.waitFor(jobId)
```
```csharp
JsonElement job;
do { await Task.Delay(2000); job = await Get($"/jobs/{jobId}"); }
while (job.GetProperty("status").GetString() == "pending");
if (job.GetProperty("status").GetString() == "failed")
    throw new Exception(job.GetProperty("errors").ToString());
```
```python
while True:
    job = get(f"/jobs/{jobId}").json()
    if job["status"] == "completed": break
    if job["status"] == "failed": raise RuntimeError(job["errors"])
    time.sleep(2)
```
:::

## Job types

- `org_members` - bulk member import.
- `publish_voting_process` - publishing a process (its census, its metadata-only parent election when
  it commits its metadata hash, and one election per question, in one batch).
- `set_process_status` - changing a question's status.
- `set_process_end_date` - [extending the end date](/developers/docs/voting-processes#extending-the-end-date)
  of a published process. See [End date jobs](#end-date-jobs).
- `set_process_census` - raising the on-chain `maxCensusSize` of live elections that need more room.
  See [Census-update jobs](#census-update-jobs).
- `set_process_metadata` - editing the content of a published process (one `SET_PROCESS_METADATA`
  transaction per affected election: the parent and/or the questions). See
  [Editing the content of a published process](/developers/docs/voting-processes#editing-the-content-of-a-published-process)
  and [Metadata-edit jobs](#metadata-edit-jobs).
- `relay_vote` - relaying a single vote to the protocol.
- `relay_votes` - relaying a batch of votes (`POST /votes`) to the protocol.

A `relay_votes` job reports every envelope of the batch, in the order they were sent. `total` is
the batch size and `added` the number that have finished, so `progress` advances as the votes land;
the job stays `pending` until the last one reports and ends `completed` only if every vote was
accepted:

```jsonc
{ "jobId": "a1b2c3...", "type": "relay_votes", "status": "failed",
  "errors": ["vote 2: vote already exists"],
  "result": { "total": 3, "added": 3, "progress": 100,
    "votes": [
      { "processId": "9d3f...", "nullifier": "7ac1...", "voteID": "7ac1...", "status": "completed" },
      { "processId": "4e77...", "nullifier": "b209...", "voteID": "b209...", "status": "completed" },
      { "processId": "c015...", "nullifier": "33fa...", "status": "failed", "error": "vote already exists" } ] } }
```

## Publish jobs

A `publish_voting_process` job can stay `pending` for a long time. The server retries transient
failures itself (the chain not answering or confirming, a full transaction queue) up to 5 times,
waiting 5 s before the first retry and twice as long before each next one: about 2.5 minutes of backoff
in all. Most of the time goes into the attempts themselves: each of the 6 makes up to 3 rounds, and a
round waits up to 40 s per question for its election to be mined. On a stalled chain a one-question
publish can therefore take about 15 minutes, and over 3 hours with the maximum of 15 questions. Keep
polling until it is `completed` or `failed`. A failed job's `errors` say why, for example
`chain rejected the election for question ...`.

What a failure costs depends on whether anything reached the chain:

- Nothing submitted: the price is credited back to the wallet (a `creditBack` row) and publishing again
  charges again.
- Elections submitted: the draft stays paid. Publishing again charges nothing and resumes it, adopting
  any election that was mined instead of creating a second one.
- `publish claim lost`: the job's hold on the process went stale and was released or reclaimed, so it
  stopped. The same rule applies: credited back only if it had submitted nothing.

After a service restart, a publish interrupted mid-way holds the process for up to 15 minutes:
publishing again, and member or census changes that reach it, answer `409` (error code `40903`) until
then.

## Organization transaction jobs

`publish_voting_process`, `set_process_status`, `set_process_end_date` and `set_process_census` send
transactions signed with the organization's key. They usually finish within two blocks. A transaction
the chain drops leaves the job `pending` for up to about 15 minutes (about 30 minutes when a publish is
involved), so do not time these jobs out earlier. With the SDK, pass `client.jobs.waitFor` a
`timeoutMs` of at least 35 minutes for a status, end date or census job: its default is 5. A publish
has no such bound (see [Publish jobs](#publish-jobs)): wait for it with
`client.elections.publishAndWait`, which sets no deadline unless you pass a `timeoutMs`.

Whether the request that creates the job can be refused as busy depends on the job:

- `set_process_status` and `set_process_end_date` submit their transactions during the request, so it
  can be refused before anything is sent: `409` code `40905` when the question already has a change
  not confirmed yet (retry after a few seconds), and `503` code `50303` after a 10 s lock wait
  (`Retry-After: 10`) or while the organization recovers a dropped transaction, which can take up to
  about 30 minutes (`Retry-After: 60`).
- `publish_voting_process` sends nothing during the request, so it never answers `40905`. Its `503`
  is `50302` while the wallet or the census is locked by another request, or `50303` only while the
  organization recovers a dropped transaction.
- `set_process_census` waits in the background until the organization is free, so its request never
  answers `40905` or `50303`. Its `503` is `50302` while another request holds the organization's
  census lock or, with `charge`, the payer's wallet; retry after `Retry-After`.

A transaction that fails is reported in the job's `result.questions`, as that question's `error`:

- `rejected by the chain: <reason>`: the chain refused it. This is final; do not resend unchanged.
- `transaction not sent, retry`: it never left the server. Sending the request again may succeed.
- `not mined: another transaction took its nonce`, `not mined in time`, or `dropped behind another
  transaction, send the request again`: the chain never included it. Check the process state, then send
  the request again if the change is still needed.

Read these from `result.questions[].error`, not from the top-level `errors`, which holds a summary:

| Job | Top-level `errors` |
| --- | --- |
| `set_process_status` | `n of m questions failed to change status` |
| `set_process_end_date` | `n of m questions failed; send the same endDate again to finish the rest` |
| `set_process_census` | `n of m census resizes failed: question <id>: <message>; ...`, the only one that repeats the messages above |
| `publish_voting_process` | Its own failure reasons (see [Publish jobs](#publish-jobs)), never the messages above |

## Census-update jobs

A `set_process_census` job raises the on-chain `maxCensusSize` of live elections that need more room
than they were published with. It is enqueued by:

- [growing a process census](/developers/docs/voting-processes#growing-the-census) (`PUT /processes/{processId}/census`);
- [reopening or widening a question's eligibility list](/developers/docs/voting-processes#changing-a-questions-eligibility),
  including removals that prune a list to empty (`DELETE /processes/{processId}/census`, or deleting a
  member or removing them from a group);
- [memberbase additions](/developers/docs/census#kept-in-sync-with-the-memberbase) that grow a live
  census - one job can then span several processes built on the same group.

The process endpoints return its id as `jobId`; member and group endpoints return any such ids in
`censusJobIds`. No job is enqueued when no election needs to grow. `result.questions` holds one entry
per question the job targeted (`questionId`, `status`, and `error` or `noOp` when they apply):

```jsonc
{ "jobId": "e5f6a7...", "type": "set_process_census", "status": "failed",
  "errors": ["1 of 2 census resizes failed: question 66b2...: <chain error>"],
  "result": { "questions": [
      { "questionId": "66b1...", "status": "completed" },
      { "questionId": "66b2...", "status": "failed", "error": "<chain error>" },
      { "questionId": "66b3...", "status": "completed", "noOp": true } ] } }
```

- **`noOp: true`** means no transaction was sent: the election already had the room, or it was no
  longer open (`READY` or `PAUSED`) on chain - it ended while the job was queued, for example.
- Every target is attempted, even after one fails, so the other resizes still apply. The job ends
  `failed` if **any** attempted resize failed, and its error names each failed question.
- On success `result.status` is `completed`. A `set_process_status` job reports its questions in the
  same `result.questions` shape.

## End date jobs

A `set_process_end_date` job extends every open question of a process to the requested end date. Its
`result.status` is that date (applied only if the job completed), and `result.questions` holds one
entry per open question in the census-update shape:

```jsonc
{ "jobId": "c3d4e5...", "type": "set_process_end_date", "status": "failed",
  "errors": ["1 of 2 questions failed; send the same endDate again to finish the rest"],
  "result": { "status": "2027-07-05T18:00:00Z", "questions": [
      { "questionId": "66b1...", "status": "completed" },
      { "questionId": "66b2...", "status": "failed", "error": "<chain error>" } ] } }
```

- **`noOp: true`** marks a question that needed no transaction: it is still open and already ends at
  the requested date (an earlier run extended it), or it was found closed on chain (the reason is in
  `error`, and its stored status is corrected).
- The job can fail **before sending anything**: when it cannot extend every question safely, when the
  stored end date changed after the request was validated (the error names the current one and asks
  for a new request), or when no open question is left. Read the per-question entries rather than
  matching on the error text.
- The process's stored `endDate`, which voter authentication checks, moves only when the job
  completes. After a partial failure, send the same `endDate` again to finish the rest.

## Metadata-edit jobs

A `set_process_metadata` job reports every election whose metadata the edit changes: a `parent`
entry when the process's own title, description, header or streamUri changed, and in `questions` one
entry per changed question, in process order. Each carries the on-chain election id (`processId`), the
`metadataURL` and `metadataHash` its transaction commits and its own `status`; question entries also
carry their `questionId`. On `completed` that version is what the election now serves and every vote
must attest. An entry stays `pending` until its transaction is final, and on `failed` (rejected, or
dropped by the chain without being mined) the election kept its previous version, which stays valid -
send the same edit again to retry just the failed ones:

```jsonc
{ "jobId": "c7d8e9...", "type": "set_process_metadata", "status": "completed",
  "result": {
    "parent": { "processId": "e4f5...", "status": "completed",
      "metadataURL": "https://.../storage/91d0....json", "metadataHash": "7b3e..." },
    "questions": [
      { "questionId": "b2c3...", "processId": "a1b2...", "status": "completed",
        "metadataURL": "https://.../storage/8e31....json", "metadataHash": "2c26..." } ] } }
```

## The members-job

A bulk member add is an `org_members` job - poll the same generic `GET /jobs/{jobId}`. Its `result`
carries the import counters (`added`, `total`, `progress`); top-level `errors` carries any per-row
failures.

The job always ends `completed`, never `failed`, even when rows could not be stored, and
`client.jobs.waitFor` returns it like any completed job. A partial import shows only in the counters:
`added` is lower than `total` and `progress` stays below 100. Check `added == total` on the completed
job; `added` is absent when it is 0.

:::code-tabs

```bash
curl -s "${auth[@]}" "$B/jobs/$JOBID"
```
```ts
const job = await client.jobs.get(jobId) // a single poll; jobs.waitFor(jobId) polls to completion
const { added = 0, total, progress } = job.result ?? {}
const partial = job.status === 'completed' && added !== total
```
:::

```jsonc
// still importing
{ "type": "org_members", "status": "pending",
  "result": { "added": 120, "total": 200, "progress": 60 } }
// done, with two rows left out; errors only for a manager session, absent when empty
{ "type": "org_members", "status": "completed",
  "result": { "added": 198, "total": 200, "progress": 99 },
  "errors": ["line 7: <reason>", "line 42: <reason>"] }
```

When present, each entry in `errors` is prefixed with `line N:` - the 1-based position of the offending
member in the list you submitted - so you can map a failure back to its input row. On this job
`errors` is returned **only to a logged-in manager/admin** (a dashboard session); anonymous and API-key
polls get the counters only, so with an API key `added == total` is the only sign of a full import.
Because `errors` is omitempty it is **absent** (never `[]`) when there is nothing to report.

Wait for the job to be `completed` with `added == total` before publishing a process whose census
uses the members.
See [Members and groups](/developers/docs/members-and-groups#adding-members).

## Listing jobs

You can list an organization's jobs with [pagination](/developers/docs/api-conventions#pagination) and
an optional `type` filter to monitor recent imports and batch operations.

- **GET** `/jobs?orgAddress={address}`

> [!NOTE] Listing needs a dashboard session
> `GET /jobs` currently requires a logged-in manager/admin; scoped API keys are rejected (`403`). Poll a
> known job by id (`GET /jobs/{jobId}`) if you only have an API key.

> [!WARNING] Jobs expire
> Member import jobs are cleared shortly after they complete. Read the final state promptly rather than
> relying on the job being available indefinitely.
