---
title: Members and groups
lead: Members are the people in your organization. Import them once, organize them into groups, and reuse them in the census of many processes.
group: core_concepts
order: 20
---

**Members** are an organization's people - your customer's voters. **Groups** are named subsets of
members, and a group can **populate a process census** by reference (see
[Census](/developers/docs/census)).

## The member object

A member carries identity and contact fields plus an optional census weight and arbitrary custom
fields. Provide whatever your authentication strategy needs; you do not have to fill every field.

| Field | Type | Description |
| --- | --- | --- |
| `memberNumber` | string | Your identifier for the member, unique within the organization. |
| `name` | string | Given name. |
| `surname` | string | Family name. |
| `email` | string | Email, used for email-based authentication and reminders. |
| `phone` | string | Phone number, used for SMS authentication. |
| `nationalId` | string | National identity document, when used to authenticate. |
| `birthDate` | string | Date of birth in YYYY-MM-DD format. |
| `weight` | string | Vote weight for weighted censuses. A string, e.g. `"1"`. Defaults to 1. |
| `password` | string | Write-only. The [client hash](#member-passwords) of the member's password, never the plaintext. |
| `hasPassword` | boolean | Read-only. `true` when the member has a password; ignored on writes. |
| `other` | object | Custom key-value fields specific to your organization. |
| `labels` | string[] | Ids of the [labels](#labels) the member carries. Reads always return the array, empty when there are none. |

## Member passwords

A member password is a secret the organization gives each voter, for a census that requires it as a
[credential](/developers/docs/census#password-credential). The plaintext never reaches the API: you send
the **client hash** in `password`, and the voter app sends the same hash, computed from what the voter
types, when they [log in](/developers/docs/casting-votes#password-censuses).

```text
password = lowercase_hex(SHA-256(UTF-8(
  "vocdoni-member-password:" + canonicalAddress(orgAddress) + ":" + NFC(trim(password)))))
canonicalAddress(a) = "0x" + lowercase(a without any leading "0x")
```

`trim` is JavaScript's `String.prototype.trim()`: it strips the ECMAScript whitespace and line
terminators, U+FEFF included, from both ends. Other languages' trims strip a different set, so match it
exactly or a password with unusual leading or trailing characters hashes differently on each side.

The organization address is part of the hash, so the same password hashes differently in each
organization. Normalizing to NFC makes an accented password hash alike in whichever Unicode form it
was typed. Test vector: organization `0x00000000000000000000000000000000000000AA` (or
`00000000000000000000000000000000000000aa`) and password `s3cret` give
`2f7e83a0b19a82fa9a5dc6ecc6ff44ec82679ea87012a7187bd3313366bf277e`.

In TypeScript, `hashMemberPassword(orgAddress, password)` from `@vocdoni/api-client` (2.7.0 on) does
all of this. It uses Web Crypto, so it runs in browsers on a secure (HTTPS) page and in Node 22 or
later. In other languages, implement the formula as the Python version below does.

:::code-tabs[hash a member password]

```ts
import { hashMemberPassword } from '@vocdoni/api-client' // from 2.7.0

// Throws on an empty password (its hash is a valid, guessable credential: leave `password` out
// instead) and on an address that is not 0x + 40 hex (the hash would never match at login).
const password = await hashMemberPassword(org, 's3cret')
await client.organizations.upsertMember(org, { id: memberId, password })
```
```python
import hashlib, re, unicodedata

# what JavaScript's String.prototype.trim() strips; Python's str.strip() strips a different set
JS_WHITESPACE = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    "\u2028\u2029\u202f\u205f\u3000\ufeff"
)

def member_password_hash(org_address: str, password: str) -> str:
    org = "0x" + org_address.lower().removeprefix("0x")
    # a wrong address still yields a valid-looking hash, and every login would then fail
    if not re.fullmatch(r"0x[0-9a-f]{40}", org):
        raise ValueError(f"not an organization address: {org_address!r}")
    pw = unicodedata.normalize("NFC", password.strip(JS_WHITESPACE))
    # the hash of "" is a valid credential: send no password (or "" to clear it) instead
    if not pw:
        raise ValueError("empty password")
    return hashlib.sha256(f"vocdoni-member-password:{org}:{pw}".encode()).hexdigest()
```
:::

- `password` takes a hash of 64 lowercase hex characters or `""` (no password). Anything else is
  refused: a bulk add fails as a whole with `400` (error code `40037`), an upsert with `400` (error code
  `40004`).
- Never hash an empty password: the hash of `""` is a valid value that anyone can compute. Leave
  `password` out for members who have none, so a password census reports them in `missingData`.
- Reads never return the password, only `hasPassword: true` when one is set.
- On an [update](#updating-and-deleting-members), `""` clears the password and leaving `password` out
  keeps it. Clearing the password of a member already in a live password census keeps them in it, but
  they can no longer log in until a new one is set.
- The hash logs a voter in just like the password, and as a single SHA-256 it is quick to brute-force
  for a weak password. Store, log and transmit it as carefully as the password itself.

> [!WARNING] Set passwords before creating the process
> A member who has no password when the census is built is left out of it (reported in `missingData`),
> and setting the password later does not add them. See
> [Creating a process](/developers/docs/voting-processes#creating-a-process).

## Adding members

Member imports are **bulk**. Add `?async=true` (`{ async: true }` in the SDK) to run them as a job: the
call returns a `jobId`, and you poll a members-job until it is `completed`, then check that it added
every row. Without it the call
imports synchronously and answers `{ "added": N }` with no `jobId` - unless the members carry more than
150 phones and passwords between them, which are slow to hash: then the import runs as a job anyway and
answers with a `jobId`, so always check for one. The memberbase holds at most 50 000 members; an
import past it is refused with `401` (error code `40145`). That `401` is a limit, not an authentication
failure, so branch on the error code.

- **POST** `/organizations/{address}/members`

:::code-tabs[add members (async)]

```bash
JOB=$(curl -s "${auth[@]}" -X POST "$B/organizations/$ORG/members?async=true" -d '{
  "members": [
    { "name": "Alice", "surname": "Doe", "email": "alice@example.org",
      "memberNumber": "A-101", "weight": "1" }
  ]
}' | jq -r .jobId)

# poll the members-job until it is completed
if [ -z "$JOB" ] || [ "$JOB" = "null" ]; then echo "no jobId - check the import response" >&2; else
  for i in $(seq 120); do
    RES=$(curl -s "${auth[@]}" "$B/jobs/$JOB")
    [ "$(echo "$RES" | jq -r .status)" = "completed" ] && break
    [ "$i" = 120 ] && echo "members-job $JOB did not complete - do not build the census yet" >&2
    sleep 1
  done
  # it completes even when rows failed: compare the counters (added is absent when it is 0)
  [ "$(echo "$RES" | jq '.result.added // 0')" = "$(echo "$RES" | jq '.result.total')" ] ||
    echo "members-job $JOB did not add every row - do not build the census yet" >&2
fi
```
```ts
const { jobId } = await client.organizations.addMembers(
  org,
  // weight is a decimal string ("2") and defaults to 1 (typed as a string since @vocdoni/api-client 2.4.0)
  [{ name: 'Alice', surname: 'Doe', email: 'alice@example.org', memberNumber: 'A-101', weight: '1' }],
  { async: true },
)
if (jobId) {
  // Resolves once the job is `completed` (5 min by default - raise timeoutMs for large imports).
  const job = await client.jobs.waitFor(jobId, { timeoutMs: 10 * 60_000 })
  // It completes even when rows failed, so check the counters before building a census.
  const { added = 0, total } = job.result ?? {}
  if (added !== total) throw new Error(`members-job ${jobId} added ${added} of ${total} members`)
}
```
```csharp
var job = (await Post($"/organizations/{org}/members?async=true",
    new { members = new[] { new { name = "Alice", memberNumber = "A-101", weight = "1" } } }))
    .GetProperty("jobId").GetString();
JsonElement imported;
for (var i = 1; (imported = await Get($"/jobs/{job}")).GetProperty("status").GetString() != "completed"; i++)
{
    if (i == 120) throw new Exception($"members-job {job} did not complete");
    await Task.Delay(1000);
}
// it completes even when rows failed: compare the counters (added is absent when it is 0)
var counters = imported.GetProperty("result");
var added = counters.TryGetProperty("added", out var n) ? n.GetInt32() : 0;
if (added != counters.GetProperty("total").GetInt32())
    throw new Exception($"members-job {job} did not add every row");
```
```python
job = post(f"/organizations/{org}/members?async=true",
           {"members": [{"name": "Alice", "memberNumber": "A-101", "weight": "1"}]}).json()["jobId"]
for _ in range(120):
    res = get(f"/jobs/{job}").json()
    if res["status"] == "completed":
        break
    time.sleep(1)
else:
    raise RuntimeError(f"members-job {job} did not complete")
# it completes even when rows failed: compare the counters (added is absent when it is 0)
if res["result"].get("added", 0) != res["result"]["total"]:
    raise RuntimeError(f"members-job {job} did not add every row")
```
:::

```jsonc
// GET /jobs/{jobId}
{ "type": "org_members", "status": "completed",
  "result": { "added": 1, "total": 1, "progress": 100 } }   // errors omitempty: absent when empty
```

> [!WARNING] A completed import is not always a full one
> Don't build the census until the members-job is `completed` - the participants won't be there yet.
> A members-job always ends `completed`, never `failed`, even when rows could not be stored: `added`
> is then lower than `total` and `progress` stays below 100. Check `added == total` before building
> the census, or the rows left out will not be able to vote. `errors` names each failed row, but only
> to a dashboard session - see [The members-job](/developers/docs/jobs#the-members-job).

## Listing members

The list is **paginated** (default `limit` is small) - see
[Pagination](/developers/docs/api-conventions#pagination). Walk every page so large memberbases aren't
silently truncated.

:::code-tabs

```bash
curl "${auth[@]}" "$B/organizations/$ORG/members?page=1&limit=100"
```
```ts
// the SDK sends only the page; the backend default page size applies
const { members, pagination } = await client.organizations.listMembers(org, 1)
```
:::

```jsonc
{ "members": [ { "id": "...", "memberNumber": "A-101", "name": "Alice" } ],
  "pagination": { "currentPage": 1, "lastPage": 1, "totalItems": 1 } }
```

The list is ordered by `name` ascending unless you pass `sortBy` (`name`, `surname`, `email` or
`memberNumber`) and `sortOrder` (`asc` or `desc`); an unknown value is a `400` (error code `40010`).
Ordering ignores case and accents and compares digit runs as numbers (`63` before `273`). Ties are
broken by the member id (after the other name field, when sorting by `name` or `surname`), so pages
stay stable while you walk them. `search` narrows the list to members whose fields match a term.

```bash
curl "${auth[@]}" "$B/organizations/$ORG/members?sortBy=memberNumber&sortOrder=desc&limit=100"
```

> [!NOTE] Not in the SDK yet
> `client.organizations.listMembers()` sends only the page: the SDK does not wrap this endpoint's
> `limit`, `search`, `sortBy` or `sortOrder` parameters yet, nor the
> [filter](#filtering-members) parameters `groupId`, `labels`, `notLabels`, `conditions` and `invert`.

:::code-tabs[walk every page]

```python
members, page = [], 1
while True:
    r = get(f"/organizations/{org}/members?page={page}&limit=100").json()
    members += r["members"]
    p = r.get("pagination")
    if not r["members"] or not p or p["currentPage"] >= p["lastPage"]:
        break
    page += 1
```
```ts
const members = []
for (let page = 1; ; page++) {
  const r = await client.organizations.listMembers(org, page)
  members.push(...r.members)
  const p = r.pagination
  if (!r.members.length || !p || p.currentPage >= p.lastPage) break
}
```
:::

### Filtering members

The list also takes a **member filter** in its query string. Every criterion must hold, and
`invert=true` returns the members that fail at least one instead. `groupId` sets the scope and is not
a criterion: `invert` returns the group's members that fail the filter, and with no criterion it
returns nobody.

| Parameter | Description |
| --- | --- |
| `groupId` | The scope: only members of this [group](#groups) are filtered and counted. The all-members group restricts nothing. |
| `labels` | [Label](#labels) ids every member must carry, comma-separated. |
| `notLabels` | Label ids no member may carry, comma-separated. |
| `conditions` | Conditions every member must satisfy, comma-separated (see below). |
| `search` | Text matched literally, ignoring case, against the name, surname, email, member number, national id and birth date. Up to 256 characters. |
| `invert` | `true` returns the members in scope failing the label, condition and search criteria. Any value but `true` or `false` is a `400` (error code `40010`). |

| Condition | Members it selects |
| --- | --- |
| `noEmail` | No email. |
| `noPhone` | No phone. |
| `noContact` | Neither an email nor a phone. |
| `hasContact` | An email or a phone. |
| `invalidEmail` | An email that does not look like `name@domain.tld`. |
| `minor` | Younger than 18 today (UTC). |
| `under30` | Younger than 30 today (UTC), minors included. |
| `adult` | 18 or older today (UTC). |

A member with no birth date is neither `minor`, `under30` nor `adult`. An unknown label, condition or
group is a `400` (error code `40037`), as is a list of more than 100 label ids.

Two more endpoints read the same filter without listing anyone:

- **GET** `/organizations/{address}/members/summary`
- **POST** `/organizations/{address}/members/preview`

The summary takes the same query parameters and counts the members: `total` in scope (the
organization, or the group when `groupId` is set), `matching` the filter and, among the matching ones,
how many satisfy each condition and carry each label.

The preview takes `{ "filter": { ... } }` and explains what the filter selects: how many members are
`in` and `out`, how many of the selected ones have no contact, and how many members fail each
criterion. With a `groupId`, `out`, `reasons` and `overlap` count only members of that group. It
writes nothing.

In a JSON body the filter is an object with `labels`, `notLabels` and `conditions` as arrays, plus
`search` and `groupId`; it has no `invert`. An empty filter (`{}`) selects every member. The same
object selects the members of a [bulk label change](#labels) and of a [group](#groups).

```bash
# members carrying a label who cannot be reached
curl "${auth[@]}" "$B/organizations/$ORG/members?labels=$LABEL&conditions=noContact&limit=100"
curl "${auth[@]}" "$B/organizations/$ORG/members/summary?labels=$LABEL"
curl "${auth[@]}" -X POST "$B/organizations/$ORG/members/preview" \
  -d '{"filter":{"labels":["'$LABEL'"],"conditions":["hasContact"]}}'
```

```jsonc
// GET /organizations/{address}/members/summary
{ "total": 120, "matching": 40,
  "conditions": { "noEmail": 3, "noPhone": 25, "noContact": 2, "invalidEmail": 1, "minor": 0, "under30": 12 },
  "labels": { "6650a1...": 40, "6650a2...": 7 } }   // one entry per label of the organization, zeros included

// POST /organizations/{address}/members/preview
{ "in": 38, "out": 82, "inWithoutContact": 0,
  "reasons": [                                       // members failing each criterion
    { "kind": "missingLabel", "labelId": "6650a1...", "count": 80 },
    { "kind": "condition", "condition": "hasContact", "count": 5 }
  ],
  "overlap": 3 }                                     // excluded members failing two or more criteria
```

> [!NOTE] Not in the SDK yet
> `@vocdoni/api-client` does not wrap this endpoint's filter parameters, nor the summary and preview
> endpoints, yet. Call them with any HTTP client, sending your key as the bearer token.

A reason's `kind` is `missingLabel` (a label of `labels` the member lacks), `hasLabel` (a label of
`notLabels` the member carries), `condition` or `search`. A member failing several criteria counts in
each reason, and once in `overlap`.

## Updating and deleting members

Update a single member, or delete members by id. Note the delete path is **plural** with a body of
`ids`; the singular `/member` returns 404 on the deployed backend.

- **PUT** `/organizations/{address}/members`
- **DELETE** `/organizations/{address}/members`

The `PUT` is an upsert: send the `id` of an existing member to update it. An empty or unknown `id`
creates a new member instead, holding only the fields you sent and weight `1`, and that member joins
the live censuses built from the all-members group.

An update merges what you send onto the stored member:

- A field left out, or sent as `null`, keeps its stored value.
- A field sent as `""` clears it. For `weight`, `""` resets it to the default `1`, so leave `weight`
  out to keep the member's vote in a weighted census unchanged.
- `other` is replaced as a whole: send every custom field you want to keep, `{}` to clear them all, or
  leave `other` out to keep them.
- `labels` is replaced as a whole too: send every [label](#labels) id the member keeps, `[]` to clear
  them all, or leave `labels` out to keep them.
- Phone numbers are never returned in plaintext, so leave `phone` out unless you are changing it.
  Neither is the password: leave `password` out to keep it, or send `""` to clear it.
- The whole member is normalized again on every update (names and ids trimmed, email lowercased), so
  fields you did not send can change format.

Clearing a field that a live census authenticates with (for example `email` or `memberNumber`) still
succeeds, but leaves that member unable to authenticate in the census.

:::code-tabs

```bash
curl "${auth[@]}" -X PUT "$B/organizations/$ORG/members" \
  -d '{"id":"<memberId>","memberNumber":"A-101","email":"alice@example.org"}'
curl "${auth[@]}" -X DELETE "$B/organizations/$ORG/members" -d '{"ids":["<memberId>"]}'
```
```ts
// Fields left out, weight included, keep their stored values. To change the weight, send it as a
// string: weight: '2'.
await client.organizations.upsertMember(org, { id: memberId, memberNumber: 'A-101', email: 'alice@example.org' })
await client.organizations.deleteMembers(org, { ids: [memberId] })
```
:::

The `PUT` answers `{ "id": "..." }`. When it creates a member it can also return `censusJobIds`, the
[census-update jobs](/developers/docs/jobs#census-update-jobs) that make room for them in live
elections (poll each one), and `errors`, the live censuses they could not join.

Hashing a phone or a password is rationed server-wide, so a busy server answers the `PUT` with `503`
(error code `50302`) and a `Retry-After` header, and writes nothing: retry after the delay.

Member and group changes **cascade to the censuses of ongoing processes** - the memberbase is the
source of truth (see [Census](/developers/docs/census#kept-in-sync-with-the-memberbase)). Two
consequences for these endpoints:

- **Deleting a voter who already got their ballot signed is refused.** If the credential service has
  already signed for a member on a question that is still `READY` or `PAUSED`, the delete returns a
  `409` (error code `40173`) with the offending ids in `data.signedMemberIds` - one entry per
  member, in the order you sent them. Retry once voting closes on those questions; deletion is never
  permanently blocked. The same guard applies to removing such a member from a group a live census
  was built from.
- **Additions propagate.** A new member, or a member added to a group, joins the live censuses built
  from that group and can vote. A draft never blocks them: its census growth is charged when it
  publishes. An addition that would grow a published process that still takes votes past the census
  it paid for is refused with `402` and writes nothing. A member upsert (`PUT`) or group update sent
  with `"charge": {}` debits the growth from the wallet instead (see
  [Growing the census](/developers/docs/voting-processes#growing-the-census)). While a process built
  on that census is being published, these writes answer `409` (error code `40903`) until its publish
  job ends (after a service restart, up to 15 minutes later).

Malformed or unknown ids in the delete body are ignored rather than failing the request.

## Labels

A **label** is a tag you put on members to tell them apart: a membership tier, a chapter, a role.
Labels only organize the memberbase: they never change a census, a group or an election. To act on
them, [filter the members](#filtering-members) by label or [create a group](#groups) from the filter.
The endpoints need a manager or admin of the organization, or a `members:write` API key.

- **GET** `/organizations/{address}/labels`
- **POST** `/organizations/{address}/labels`
- **PUT** `/organizations/{address}/labels/{labelId}`
- **DELETE** `/organizations/{address}/labels/{labelId}`
- **PUT** `/organizations/{address}/members/labels`

| Field | Type | Description |
| --- | --- | --- |
| `id` | string | Label id, the value members and filters refer to. |
| `name` | string | Display name, unique within the organization. |
| `membersCount` | integer | Members carrying the label. |
| `createdAt`, `updatedAt` | string | RFC 3339 timestamps. |

Creating and renaming take `{ "name": "..." }` and answer the label:

- The name is trimmed and must then hold 1 to 28 characters, none of them control or invisible
  characters, else `400` (error code `40037`).
- Names are unique ignoring case and accents: `Socis` and `sòcis` are the same name. A clash is a
  `409` (error code `40909`).
- An organization holds at most 10 labels; creating one more is a `400` (error code `40189`). The list
  returns the limit as `max`.
- Renaming or deleting an unknown label is a `400` (error code `40037`); a `labelId` that is not a
  well-formed id is a `400` (error code `40010`).
- Deleting a label takes it off every member carrying it and answers `{ "removedFrom": N }`. The
  members themselves are kept.

`PUT /organizations/{address}/members/labels` adds and removes labels on many members in one call:

- `add` and `remove` list label ids. Send at least one of the two, and no label in both.
- Name the members with exactly one of `memberIds` and `filter`, a
  [member filter](#filtering-members) object. An empty `filter` (`{}`) selects every member, and ids
  that are not members of the organization are ignored.
- The answer holds `matched`, the members targeted whether they changed or not, and per label the
  members it was `added` to and `removed` from.
- An unknown label is a `400` (error code `40037`), and nothing is written.

```bash
LABEL=$(curl -s "${auth[@]}" -X POST "$B/organizations/$ORG/labels" -d '{"name":"Board"}' | jq -r .id)
curl "${auth[@]}" "$B/organizations/$ORG/labels"
# label two members, then every member without a phone
curl "${auth[@]}" -X PUT "$B/organizations/$ORG/members/labels" \
  -d '{"add":["'$LABEL'"],"memberIds":["<memberId1>","<memberId2>"]}'
curl "${auth[@]}" -X PUT "$B/organizations/$ORG/members/labels" \
  -d '{"add":["'$LABEL'"],"filter":{"conditions":["noPhone"]}}'
curl "${auth[@]}" -X PUT "$B/organizations/$ORG/labels/$LABEL" -d '{"name":"Board 2026"}'
curl "${auth[@]}" -X DELETE "$B/organizations/$ORG/labels/$LABEL"
```

```jsonc
// GET /organizations/{address}/labels
{ "labels": [ { "id": "6650a1...", "name": "Board", "membersCount": 2,
                "createdAt": "2026-05-04T10:00:00Z", "updatedAt": "2026-05-04T10:00:00Z" } ],
  "max": 10 }

// PUT /organizations/{address}/members/labels
{ "matched": 2, "labels": [ { "id": "6650a1...", "added": 2, "removed": 0 } ] }
```

> [!NOTE] Not in the SDK yet
> `@vocdoni/api-client` does not wrap this endpoint or the other label endpoints yet, and its member
> types do not carry `labels`. Call them with any HTTP client, sending your key as the bearer token.

You can also set a member's labels where you write the member, through its `labels` field:

- Reads always return `labels` as an array of label ids, empty when the member has none.
- On a [bulk add](#adding-members), `labels` is optional. One unknown label id fails the whole import
  with `400` (error code `40037`) before anything is written.
- On an [update](#updating-and-deleting-members), `labels` replaces the stored set as a whole: leave
  it out or send `null` to keep it, send `[]` to clear it. An unknown label is a `400` (error code
  `40037`).
- A list of label ids holds at most 100, and every id must be well-formed. Otherwise a member update
  answers `400` with error code `40004`, and a bulk add, a filter or a bulk label change with error
  code `40037`.

## Groups

A group is a named subset of members. The common case is an **all-members group**, which a process
[census](/developers/docs/census) can reference by `groupId` to include everyone. You can also build a
group from explicit member ids or from a [member filter](#filtering-members). To check that a group's members carry the fields a census will
require, [validate the census](/developers/docs/census#validating-a-census) with its `groupId` - the
per-group validation endpoint of earlier API versions is gone.

- **GET** `/organizations/{address}/groups`
- **POST** `/organizations/{address}/groups`
- **PUT** `/organizations/{address}/groups/{groupID}`

:::code-tabs[create an all-members group]

```bash
GROUP=$(curl -s "${auth[@]}" -X POST "$B/organizations/$ORG/groups" \
  -d '{"title":"All voters","includeAllMembers":true}' | jq -r .id)
```
```ts
const { id: group } = await client.organizations.createGroup(org, {
  title: 'All voters',
  includeAllMembers: true,
})
```
```csharp
var group = (await Post($"/organizations/{org}/groups",
    new { title = "All voters", includeAllMembers = true })).GetProperty("id").GetString();
```
```python
group = post(f"/organizations/{org}/groups",
             {"title": "All voters", "includeAllMembers": True}).json()["id"]
```
:::

```jsonc
{ "id": "665f...", "membersCount": 1 }   // carry forward: group id
```

A creation names its members in one of three ways:

- `"includeAllMembers": true` takes every member of the organization. Sent together with `memberIds`,
  it wins and the list is ignored.
- `memberIds` takes the members you list. `"memberIds": []` creates an empty group, to add members to
  later; leaving `memberIds` out with neither of the other two is a `400` (error code `40037`).
- `filter` takes the members matching a [member filter](#filtering-members). It is resolved once, at
  creation: the group is a snapshot and does not follow later label or member changes. It cannot be
  combined with `memberIds` or `includeAllMembers`, and a filter matching no member is a `400` (error
  code `40037`).

:::code-tabs[create a group from a filter]

```bash
curl "${auth[@]}" -X POST "$B/organizations/$ORG/groups" \
  -d '{"title":"Board","filter":{"labels":["<labelId>"]}}'
```
```ts
const { id, membersCount } = await client.organizations.createGroup(org, {
  title: 'Board',
  filter: { labels: [labelId] },
} as Parameters<typeof client.organizations.createGroup>[1]) // filter is not in the SDK types yet
```
:::

An empty group cannot narrow a question: see
[Per-question eligibility](/developers/docs/census#per-question-eligibility).

## Gotchas

- Adding members with `?async=true` is a **job** - wait for it to be `completed` and check `added == total` before
  building a census.
- Listing is **paginated** - walk the pages.
- Delete is `DELETE /organizations/{addr}/members` (**plural**), with `{ "ids": [...] }`.
- For an **auth-only** census, each `memberNumber` must be **unique** - it becomes the voting
  credential (see [Census](/developers/docs/census)).
- `password` takes the [client hash](#member-passwords), never the plaintext. Set it before creating
  the process: members without one are left out of a password census.
