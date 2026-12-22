---
title: Census
lead: A census is the who-can-vote list and how they prove who they are. It is declared inline when you create a process - no separate create-and-publish step - and its type is inferred from the fields you pick.
group: core_concepts
order: 30
---

A **census** is the eligible-voter list plus the rules for how a voter authenticates. You no longer
build and publish it separately: you declare it **inline** in the `census` object of
[`POST /processes`](/developers/docs/voting-processes), and the server materializes and publishes it
for you at [publish](/developers/docs/voting-processes#publishing-on-chain) time. Its internal id is
never sent or returned.

## The census object

```jsonc
{
  "weighted": false,          // when true, each member's weight counts as vote weight
  "anonymous": false,         // when true, the CSP blind-signs ballots it cannot link to voters
  "authFields": ["memberNumber"],
  "twoFaFields": [],          // e.g. ["email"] for an email OTP second factor
  "groupId": "",              // populate from a group's members...
  "memberIds": []             // ...or list member ids explicitly
}
```

| Field | Type | Description |
| --- | --- | --- |
| `authFields` | string[] | Optional. Identity fields a voter must present (e.g. `memberNumber`). |
| `twoFaFields` | string[] | Optional. Channels for a one-time-code second factor: `email` or `phone`. |
| `weighted` | boolean | Count each member's `weight` as their vote weight. |
| `anonymous` | boolean | Blind the CSP signatures so authorizations cannot be linked to ballots - see [Anonymous voting](#anonymous-voting). |
| `certAuth` | boolean | Voters prove their `nationalId` with a personal certificate instead of typing it - see [Certificate credential](#certificate-credential). |
| `groupId` | string | Populate the census from a [group's](/developers/docs/members-and-groups) members. |
| `memberIds` | string[] | Populate the census from an explicit list of member ids. |

Populate the census from a `groupId` **or** an explicit `memberIds` list - both reference the
organization's [members and groups](/developers/docs/members-and-groups). Use the auto "All members"
group to include everyone.

The fields above are what you **send**. A process read adds response-only `size` and `totalWeight` to
the census object - see [Reading a process](/developers/docs/voting-processes#reading-a-process).

## Authentication

`authFields` and `twoFaFields` are **two independent settings, each optional**. Set **either, or both**:

- **`authFields` only** - an **auth-only** census: the voter authenticates purely by presenting these
  identity fields, no second factor.
- **`twoFaFields` only** - a 2FA census with **no `authFields` required**: the voter identifies by the
  contact channel (email or phone), receives a one-time code, and enters it. Turning on 2FA does not
  require any auth fields.
- **both** - identity fields **and** a one-time code.

The census **type** is inferred from `twoFaFields` (you never set it directly); `authFields` can be
combined with any of them:

| Type | `twoFaFields` | Second factor |
| --- | --- | --- |
| `auth` | none | none (auth-only) |
| `mail` | `["email"]` | email OTP |
| `sms` | `["phone"]` | SMS OTP |
| `sms_or_mail` | `["email","phone"]` | voter's choice |

- `authFields` options: `name`, `surname`, `memberNumber`, `nationalId`, `birthDate`, `password`.
- `twoFaFields` options: `email`, `phone`.

When the service cannot deliver a [one-time code](/developers/docs/casting-votes#one-time-codes) on
the voter's channel (no email or SMS provider configured, or a phone number it cannot reach), the
request for the code answers `400` (error code `40025`, `ApiErrorCode.NotSupported` from
`@vocdoni/api-types` 2.11.0) instead of accepting a code that is never sent.

> [!WARNING] Every voter needs complete, unique login data
> Whatever identifies a voter - the `authFields` values, plus the `email`/`phone` used for the code -
> must be **unique** across the members you include. Members the census cannot tell apart (equal data,
> including values that differ only by case) make `POST /processes` and `PUT /processes/{processId}`
> fail with `400` (error code `40037`) and their ids in `data.duplicates`. Members missing the data
> instead - an empty or whitespace-only auth field, or no 2FA channel - are **left out** of the census
> and listed in the response's `missingData`; they cannot log in and do not count toward the census
> size. A [password](#password-credential) is the exception to uniqueness: it is a secret, not an
> identifier, so members may share one. See
> [Creating a process](/developers/docs/voting-processes#creating-a-process), and
> [validate the census](#validating-a-census) first to catch both.

> [!NOTE] Weighted voting
> Set `"weighted": true` to make each member's `weight` count as their vote weight - use it for
> shareholder meetings or any vote where members do not count equally.

### Password credential

Add `password` to `authFields` to make voters also present the
[member password](/developers/docs/members-and-groups#member-passwords) the organization set for them.
It checks a voter's identity but never finds them on its own, so the census needs **at least one
other auth field or a 2FA field** next to it:

```jsonc
"census": { "authFields": ["memberNumber", "password"], "groupId": "<group>" }
```

Prefer another auth field over a 2FA field alone: with `password` as the only auth field, failed logins
are capped once for the whole process rather than per voter (see
[Password censuses](/developers/docs/casting-votes#password-censuses)).

A census whose only credential is `password` is refused with `400` (error code `40037`, message
"password needs another credential or a 2FA field") by `POST /processes`, `PUT /processes/{processId}`
and [`POST /processes/census/validation`](#validating-a-census).

Members without a password when the census is built are left out, like any member with missing data,
and listed in `missingData`. Setting their password later does not add them by itself, as for any other
auth field, so **set passwords before creating the process**.

### Certificate credential

Set `"certAuth": true` to make voters **prove** their national ID with a Spanish personal certificate
(FNMT, idCAT, ACCV, DIGITEL, Bewor or Sectigo) instead of typing it, so knowing someone's DNI is not
enough to vote as them. The certificate's DNI or NIE is matched against the member's `nationalId`, and
the census may still add an email or SMS code:

```jsonc
"census": { "certAuth": true, "authFields": ["nationalId"], "twoFaFields": ["email"], "groupId": "<group>" }
```

- `authFields` must be exactly `["nationalId"]`, else `400` (error code `40037`).
- The service must have a certificate gateway configured, else `400` (error code `40025`). Staging has
  one; production does not offer certificate censuses yet.
- Members whose `nationalId` is not a valid DNI or NIE, check letter included, are left out and listed
  in `missingData`. Matching ignores case, separators and leading zeros.

The voter flow is in
[Certificate censuses](/developers/docs/casting-votes#certificate-censuses).

## Anonymous voting

Set `"anonymous": true` on the census to make the process **unlinkable**: the credential service
(CSP) signs each ballot **blind** - it signs a message it cannot read - so it cannot correlate the
authorization it granted with the envelope that lands on chain. Nobody, including the CSP, can tell
who cast which vote; double-vote protection keys on the voter's auth token instead of an address.

The flag is orthogonal to everything else in the census: combine it with any `authFields`, any 2FA
channel, and with `weighted` (the authorized weight is cryptographically bound into the signature,
so a voter cannot claim a different one).

> [!NOTE] A blind signature, not zero-knowledge
> This is **not** zk voting: the on-chain envelope type stays non-anonymous, and anonymity comes
> from the blind signature rather than a zero-knowledge membership proof. Anyone can still verify
> that every ballot was authorized by the CSP - just not for whom.

Under the hood, an anonymous process publishes with the CSP's **blind public key** as its census
root, and ballots carry blind-signature proofs. Voter authentication is unchanged; only the signing
step differs - a two-round blind exchange instead of a plain sign. See
[Anonymous voting with blind signatures](/developers/docs/casting-votes#anonymous-voting-with-blind-signatures)
for the voter flow.

One consequence to plan for: the CSP never learns the voter's address or nullifier, so
[`sign-info`](/developers/docs/casting-votes#voter-status) cannot return them - a vote receipt exists
only in the session that cast it. Anonymous voting through the blind CSP adds nothing to the price.

## Per-question eligibility

The process census is the full electorate. A single **question** can narrow it to a subset with its
own optional `census` object (a `groupId` or `memberIds`, always within the process census); omit it and
every census member may vote on that question. Reads expose the resolved subset as `eligibleMemberIds`,
but **only to a manager/admin** (or a `voting:write` key) - it is stripped from the public process
reads. An **empty** subset means no restriction: the question is open to the whole census. A voter
checks their own per-question eligibility with
[`POST /processes/{processId}/check`](/developers/docs/casting-votes#voter-status).

A `groupId` naming a group with no members is the exception: creating or updating the process with
it is refused with `400` (error code `40037`, `eligibility group <id> has no members`), since opening
the question to the whole census is the opposite of what an empty group asks for. The all-members
group never narrows a question.

The subset is not fixed at publish time: replace it later - even while voting is ongoing - with
[`PUT /processes/{processId}/questions/{questionId}/census`](/developers/docs/voting-processes#changing-a-questions-eligibility).

```jsonc
"questions": [{
  "title": { "default": "Board seat (full members only)" },
  "choices": [ /* ... */ ],
  "census": { "groupId": "<full-members-group>" }   // subset of the process census
}]
```

Identity and weight always come from the process census; the subset only decides **which** members may
vote on **which** question. This is how one process runs questions with different electorates without
building multiple censuses.

## Validating a census

Dry-run a census spec before you create the process. It flags the common problems - duplicate or
missing auth-field data across the members it resolves - without creating anything. A field that is
empty or only whitespace counts as missing, and a member with missing data is reported in
`missingData`, never in `duplicates`. It also replaces the per-group validation endpoint of earlier API
versions: to check a group, pass its `groupId`.

- **POST** `/processes/census/validation`

:::code-tabs[validate a census]

```bash
curl "${auth[@]}" -X POST "$B/processes/census/validation" -d @- <<JSON
{
  "orgAddress": "$ORG",
  "census": { "authFields": ["memberNumber"], "groupId": "$GROUP" }
}
JSON
```
```ts
import { ApiErrorCode, isApiError } from '@vocdoni/api-client'

// Resolves when the census is usable; throws a VocdoniApiError (400, 40037) otherwise.
try {
  await client.elections.validateCensus({
    orgAddress: org,
    census: { authFields: ['memberNumber'], groupId: group },
  })
} catch (err) {
  // data is typed as CensusValidationErrorData; a malformed request carries no lists
  if (isApiError(err, ApiErrorCode.InvalidData) && err.data && 'duplicates' in err.data) {
    const { duplicates, missingData, notFound } = err.data // each list may be null
  } else throw err
}
```
:::

A usable census answers a bare `200`; an unusable one is a `400` (error code `40037`) whose `data`
lists the offending member ids in `duplicates`, `missingData` and, for an explicit `memberIds` list,
`notFound` (plus the members that passed in `memberIds`). The same code also answers a malformed request - a census with neither `authFields` nor
`twoFaFields`, one whose only credential is `password`, a [certificate census](#certificate-credential)
whose `authFields` are not exactly `["nationalId"]`, an unknown group or a malformed member id - and
then `data` carries no lists, so check for them before reading them. A certificate census on a service
without a certificate gateway is `400` (error code `40025`). The dry-run is stricter than
creating the process: members with missing data fail it, while `POST /processes` leaves them out of the
census and goes ahead.

## Kept in sync with the memberbase

The memberbase is the source of truth: a process census is a **snapshot of it taken through a group
or a member list, kept in sync** after publishing. Changes to
[members and groups](/developers/docs/members-and-groups) cascade to the censuses of ongoing
processes:

- **Additions propagate.** A member added to the group a live census was built from (including new
  members landing in an auto "All members" group) joins that census and can vote; the affected
  elections are resized on chain automatically, through a
  [census-update job](/developers/docs/jobs#census-update-jobs) whose id the member or group response
  returns in `censusJobIds`. Only elections still `READY` or `PAUSED` are resized; one that already
  ended on chain is skipped rather than failing the job. An addition that grows a published
  process past the census it paid for is refused with `402` (see
  [Growing the census](/developers/docs/voting-processes#growing-the-census)).
- **Removals cascade, but voters are protected.** Deleting a member or removing them from a group
  strips them from the affected censuses and question eligibility lists, so the credential service
  stops signing for them. If the CSP has **already signed** for the member on a question that is
  still `READY` or `PAUSED`, the removal is **refused** with a `409` (error code `40173`) and the
  offending ids in `data.signedMemberIds` - once voting closes it succeeds.
- The census can also be edited directly on the process - adding members, removing them, or
  replacing a question's eligibility list - see
  [Managing a published census](/developers/docs/voting-processes#managing-a-published-census).
