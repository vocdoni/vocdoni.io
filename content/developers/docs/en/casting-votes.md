---
title: Casting votes
lead: How a voter actually votes - authenticate once against the process census, get the credential service to sign a ballot per question, then relay the signed envelope. The SDK's voting package does the signing for you; the SaaS relays the ballot, reading a plaintext one only to check it follows the question's rules, while an encrypted one stays sealed.
group: core_concepts
order: 45
skill: vocdoni-integrator-sdk
---

Casting a vote is the only step with client-side cryptography. Everything else in the API is a plain
REST call; here the voter signs their own ballot, and the SaaS only relays it: it reads a plaintext
ballot to [check it follows the question's rules](#relay-ballot-checks), and cannot read the ballot of
a `secretUntilTheEnd` question, which stays sealed until the question ends. The SDK's
voting package, `@vocdoni/api-voting`, does that cryptography for you: it generates the ephemeral
key, builds and signs the protobuf vote envelope, and relays it. Start with it below; if you would
rather implement the signing yourself, the raw flow is at the
[end of this page](#doing-the-signing-yourself).

Because each **question** is its own on-chain election, a voter **authenticates once** against the
process, then **signs and relays a ballot per question** they are eligible for.

## The flow

1. **Authenticate once** - the voter presents whatever the census requires: identity `authFields`
   (including a [member password](#password-censuses)) and/or a one-time code sent to their
   `email`/`phone` (a 2FA census needs no auth fields). Success
   yields a token bound to the process. Leaving a required auth field or the contact for the code
   empty is refused with `400` (error code `40005`). On a process whose questions are **all**
   canceled, both auth steps and the resend answer `401` (error code `40001`, "process is
   canceled") before any code is sent; one canceled question among open ones changes nothing.
2. **Sign per question** - for each question, the credential service (CSP) signs the
   voter's ephemeral voting address for **that question's election**. It refuses unless the voter is
   in the question's [eligibility subset](/developers/docs/census#per-question-eligibility). Signatures
   are salted per election, so one cannot be replayed on another question.
3. **Build and sign** - the voter builds the protobuf vote envelope, attesting the question's
   and the process's [metadata hashes](#the-ballot-metadata-hashes) when the process commits them, and
   signs it locally with the ephemeral key.
4. **Relay** - the signed envelope is relayed (asynchronously) to the protocol, which returns a vote
   receipt (nullifier).

Steps 1 and 2 are plain REST calls, wrapped by the API client as `client.elections`; steps 3 and 4
are the cryptography `@vocdoni/api-voting` implements.

On a census created with [`anonymous: true`](/developers/docs/census#anonymous-voting), step 2 is
replaced by a two-round **blind**-signature exchange, so the CSP cannot link its signature to the
final ballot - see [Anonymous voting with blind signatures](#anonymous-voting-with-blind-signatures).

The voter-facing endpoints are **public** - they carry no API key. The voter only needs the
`apiUrl`, the `processId` and the Vochain `chainId`. The
[process read](/developers/docs/voting-processes#reading-a-process) that returns them is public
too, so the voter app fetches them directly - no backend handover needed; each question's
`upstreamId` is also reported by the check call below.

## Cast a vote with the SDK

Install the voting package alongside the API client - the client covers the voter-facing REST
calls, the voting package the cryptography:

:::code-tabs

```npm
npm install @vocdoni/api-client @vocdoni/api-voting
```
```pnpm
pnpm add @vocdoni/api-client @vocdoni/api-voting
```
```yarn
yarn add @vocdoni/api-client @vocdoni/api-voting
```
:::

`client.elections` covers the voter-facing calls (authenticate, check eligibility, get the CSP
signature) and `VotingClient` does the rest - one call builds the envelope, signs it with the
ephemeral key and relays it:

```ts
import { VocdoniApiClient } from '@vocdoni/api-client'
import { EphemeralSigner, VotingClient } from '@vocdoni/api-voting'

const client = new VocdoniApiClient({ apiUrl: '{{API_BASE_URL}}' })
const voting = new VotingClient({ client })

// Both reported by the (public) process read.
const processId = '<processId>'
const chainId = '<chainId>'

// 1. Authenticate once - send exactly the fields the census requires. An
//    auth-only census (like this one) returns a verified token right away; a
//    2FA census confirms a one-time code first (see the note below).
const { authToken } = await client.elections.authStep0(processId, { memberNumber: 'A-101' })

// 2. Check where the voter stands - census membership plus, per question,
//    eligibility and that question's on-chain election id (upstreamId).
const { belongsToProcess, questions } = await client.elections.check(processId, { authToken })
const question = questions.find((q) => q.canVote && q.votableNow !== false && !q.hasVoted)
if (!belongsToProcess || !question?.upstreamId) throw new Error('nothing to vote on')

// The ballot you render, and the metadata hashes the vote attests, come from the same read.
const process = await client.processes.get(processId)
const { metadataHash } = process.questions.find((q) => q.upstreamId === question.upstreamId)!

// 3. Fresh ephemeral key per ballot; the CSP signs its address for this
//    question's election. Refused unless the voter is in the question's
//    eligibility subset.
const signer = new EphemeralSigner()
const { signature, weight } = await client.elections.sign(processId, {
  authToken,
  electionId: question.upstreamId,
  payload: signer.address,
})

// 4. Build + sign the vote envelope locally, relay it, and poll for the receipt.
const jobId = await voting.vote({
  processId: question.upstreamId, // the vote goes to the question's election
  chainId,
  choices: [1], // the ballot - see Voting types for its shape per ballot type
  signer,
  cspSignature: signature,
  cspWeight: weight,
  metadataHash, // the question the voter was shown - see "The ballot metadata hashes"
  parentMetadataHash: process.metadataHash, // the process title, description and media
  // memo: 'Grace Hopper',   // only for an open-value choice - see below
})
const job = await client.jobs.waitFor(jobId)
console.log('voteID:', job.result?.voteID)
```

Repeat steps 3 and 4 for every question the voter answered ([skip the rest](#abstaining)) - the auth
token and the check from steps 1 and 2 are reused across all of them, but each ballot needs a **fresh
`EphemeralSigner`**. The returned `voteID` is the vote **nullifier** - the voter's receipt, which
they can use to [verify their vote on chain](#verifying-a-vote-on-chain). Once a question ends,
read its tally from [Results](/developers/docs/results).

A relayed vote can wait a while for its block, so `client.jobs.waitFor` (from `@vocdoni/api-client`
2.8.0) waits up to 5 minutes by default, backing off between polls, and retries transient failures
(network errors, `429`, `502`, `503`, `504`) instead of reporting the vote as failed. Tune it with
`timeoutMs`, `maxIntervalMs` and `maxFailingMs`.

> [!TIP] Multi-question processes: batch the signing and the relay
> Signing and relaying question by question leaves a window in which some ballots are on chain and
> the rest are not - a crash mid-loop leaves the voter half-voted. For multi-question processes the
> recommended path is the [batch flow below](#casting-a-multi-question-process-in-one-batch): one
> `sign-batch` call signs every ballot under the auth token, and one `POST /votes` call relays the
> envelopes together - the batch is accepted or rejected as a unit, and the job then reports each
> vote individually. The SDK wraps both on `client.elections`: `signBatch()` and `voteBatch()`.

> [!NOTE] 2FA censuses
> When the census verifies voters by `email`/`phone`, step 0 sends a one-time code and returns a
> pending token. Confirm it before signing:
> `client.elections.authStep1(processId, { authToken, authData: ['123456'] })`. Need a new code?
> `client.elections.resend(processId, { authToken })`. See [One-time codes](#one-time-codes) for its limits.
>
> SMS codes to some countries are delivered through Twilio Verify, so they arrive from Twilio's sender
> and with Twilio's wording rather than Vocdoni's. Do not tell voters to expect a particular sender or
> text.

> [!TIP] Testing SMS codes on staging
> Staging sends no SMS to phone numbers starting with `+442079460`, `+34600000` or `+5511900000`: the
> code for such a number is its **last 6 digits** (`+442079460123` gets `460123`). Cooldowns, caps,
> expiry and resends behave as for real numbers, so you can test the whole SMS flow, wrong and expired
> codes included, without a handset. Production ignores these prefixes.

### One-time codes

The voter's code lives **15 minutes** and can be sent at most once a **minute** to one contact.

- **Repeating step 0 reuses the pending code.** A voter who reloads the page and identifies again
  gets a new token for the same code, so the code already in their inbox still works; the code is
  sent again only once the minute has passed. A code with less than a minute left, or with its
  resends spent, is replaced by a new one instead.
- **A resend sends the same code**, never a new one. A code takes **3** resends, repeated step 0
  requests included; then the resend answers `400` (error code `40017`) without `data.retryAfter`,
  and the voter repeats step 0 for a new code.
- **Sends are spaced and capped per voter and process.** The first three sends wait only the minute;
  each further send, and every 5 wrong codes, doubles the wait from 2 minutes up to an hour. Inside
  the wait, step 0 and the resend answer `401` (error code `40103`) with `data.coolDownTime`, the
  milliseconds left: show a countdown, and keep the code screen open, as the code already sent still
  works. Past **15 sends** in 24 hours, they answer `400` (error code `40017`) with `data.retryAfter`,
  the seconds until the oldest send ages out. Both refusals also set a `Retry-After` header, in whole
  seconds, which browser clients can read.
- **A code that cannot be delivered is refused, not sent.** When the service has no email or SMS
  provider for the voter's channel, or cannot reach their phone number, step 0 and the resend answer
  `400` (error code `40025`). Waiting does not help: the voter needs another contact.
- **A successful step 0 or resend says when the next send is allowed.** Its `coolDownTime` is the
  milliseconds until the code can be sent again to that contact: `0` means now, and an absent field
  means no resend is possible (no code is pending, its resends are spent, or the 24-hour cap is
  reached). Count down from it rather than from a fixed minute.

Step 1 (and the resend, for `40106`) tells a wrong code from one that needs a new code:

| Code | Meaning | What to do |
|---|---|---|
| `40104` | Wrong code | Let the voter retry with the same token |
| `40105` | 5 wrong attempts: the code is locked, the right one included | Repeat step 0 for a new code |
| `40106` | The code or the token expired, or the code was already used | Repeat step 0 for a new code |
| `40107` | The code is from an earlier message that expired | Ask for the code in the latest message, same token |

All four answer `401`.

### Password censuses

When the census `authFields` include `password`, step 0 also takes `password`: the same
[client hash](/developers/docs/members-and-groups#member-passwords) the organization set, computed
from what the voter types and the process's `orgAddress`. The raw process read returns that address
without the `0x`, and `client.elections.get()` returns it `0x`-prefixed and lowercase (from
`@vocdoni/api-client` 2.8.0); the hash's canonical form accepts either. The plaintext never leaves the
voter's device.

```ts
import { hashMemberPassword } from '@vocdoni/api-client' // from 2.7.0

const { orgAddress } = await client.elections.get(processId)
const { authToken } = await client.elections.authStep0(processId, {
  memberNumber: 'A-101',
  password: await hashMemberPassword(orgAddress, typedPassword),
})
```

- A **wrong password** answers exactly like an unknown participant - `401` (error code `40802`), same
  body - so a caller cannot tell which credential was wrong.
- Failed logins are capped per process and per set of credentials, the password left out: after 10
  in an hour with the same other credentials, step 0 answers `400` (error code `40017`) with
  `data.retryAfter`, the seconds until the hour resets - even to the right password. So anyone who
  knows a voter's other auth fields can lock them out for the hour: prefer auth fields that are not
  public. A 2FA field only raises the bar: those 10 then count per contact too, but 100 failures across
  any contacts still lock the voter out, and 10 do when the contact is known.
- Always pair `password` with another auth field, even on a 2FA census. With `password` as the only
  auth field, that 100-failure cap is keyed on no field at all, so it is shared by every voter: 100
  junk logins with made-up contacts lock the whole process out for the hour.
- A **malformed** one (not 64 lowercase hex, such as the plaintext) is `400` (error code `40005`)
  "invalid password format", and a **missing** one `400` (error code `40005`) "missing required auth
  data".
- Password checks are rationed server-wide: a busy server answers `503` (error code `50302`) without
  spending any of the budget, so retry later.

`AuthRequest.password` and `OrgMember.hasPassword` are typed from `@vocdoni/api-types` 2.4.0, and
`auth0` from `@vocdoni/react-providers` forwards `password` unchanged.

The voter-auth refusals are typed in the SDK (from `@vocdoni/api-client` 2.8.0): `isApiError` narrows the
error and its `data` by `ApiErrorCode` - `CspAuthFailed` (`40802`), `VerificationMaxAttempts`
(`40017`, `data.retryAfter` in seconds), `AttemptCooldown` (`40103`, `data.coolDownTime` in
milliseconds) and `ZeroWeightVoter` (`40801`):

```ts
import { ApiErrorCode, isApiError } from '@vocdoni/api-client'

try {
  await client.elections.authStep0(processId, { memberNumber: 'A-101', password })
} catch (err) {
  if (isApiError(err, ApiErrorCode.VerificationMaxAttempts)) {
    showRetryIn(err.data?.retryAfter) // seconds until the hour resets
  } else if (isApiError(err, ApiErrorCode.CspAuthFailed)) {
    showError('These credentials do not match any voter')
  } else throw err
}
```

### Certificate censuses

On a [certificate census](/developers/docs/census#certificate-credential) (`census.certAuth: true`)
the voter does not type their national ID: they prove it with a personal certificate through the
Vocdoni certificate gateway, which returns a single-use `certCode` to the voting page. The page
redeems it at step 0 with the PKCE `codeVerifier` whose challenge it sent to the gateway, plus the
`email` or `phone` when the census has 2FA:

```ts
const { authToken, voterRef } = await client.elections.authStep0(processId, { certCode, codeVerifier })
```

- Typed login fields are refused on such a census (`400`, error code `40005`), and so is a `certCode`
  sent to any other census.
- An unknown, expired, used or foreign code, or a wrong verifier, answers `401` (error code `40802`)
  and spends the code. A `40017` or `40103` refusal leaves it redeemable.
- The response carries `voterRef`, a stable id of the voter on the process. `@vocdoni/react-providers`
  binds a tab's pending votes to it, so a certificate voter gets them re-sent after a reload.
- The gateway hands codes only to the voting pages it knows, so a custom voting page needs its origin
  registered with Vocdoni first.

Sign, check and relay are unchanged.

### Encrypted questions

A question created with `secretUntilTheEnd` keeps its ballots sealed until it ends. Fetch its
`encryptionKeys` from the public
[question read](/developers/docs/voting-processes#reading-a-process) and pass them to `vote()` -
the ballot is sealed automatically:

```ts
const { encryptionKeys } = await client.elections.getQuestion(processId, question.questionId)

const jobId = await voting.vote({
  // ...same options as above, plus:
  encryptionKeys,
})
```

The keykeepers publish the keys asynchronously, so `encryptionKeys` can be absent for a few seconds
right after publish - poll the question read until it is present before building the ballot.

### Open-value choices

When a question marks one choice with
[`openValue`](/developers/docs/voting-types#open-value-choices) - an "Other" option - a voter who
picks it can attach a free-text **memo** to their ballot. The flag is on the public question read, so
the voter app finds the open choice and renders a text input for it without authenticating:

```ts
const { choices } = await client.elections.getQuestion(processId, question.questionId)
const openChoice = choices.find((c) => c.openValue)
if (!openChoice) return // this question has no open-value choice

const jobId = await voting.vote({
  // ...same options as above, plus:
  // singlechoice ballot selecting the open choice; multichoice and cumulative select it
  // differently (one field per option) - see Voting types for the per-type ballot shape
  choices: [openChoice.value],
  memo: 'Grace Hopper',
})
```

Two things decide whether that memo ever reaches an organizer:

- **The ballot has to select the open choice.** A memo sent alongside any other selection is dropped
  from the results - silently, with no error at cast time. So a UI that shows the text box should also
  select the open choice, or refuse to submit. How the ballot selects it depends on the type
  (singlechoice sets the field to its value, multichoice to `1`, cumulative to any credit) - see
  [Voting types](/developers/docs/voting-types).
- **It has to fit.** The cap is **256 bytes** (the memo's UTF-8 encoding) - bytes, not characters, so
  accented or CJK text runs out sooner (~85 emoji). The chain **rejects the whole vote transaction** if
  it is exceeded, not just the memo, so the SDK checks `MAX_MEMO_BYTES` and throws before the CSP
  signature is spent.

The memo is one string per ballot, so a process with several open-value questions carries one memo per
question, each on its own vote.

> [!WARNING] Memos are cleartext, even on secret questions
> The memo rides on the vote envelope, not inside the vote package - and only the package is
> encrypted. On a `secretUntilTheEnd` question the ballot is sealed but **the memo is not**: it is
> readable on chain from the moment the vote lands. Free text is also self-identifying more often than
> voters expect ("as the treasurer, I think..."), which can undo the anonymity of the ballot it rides
> with. Treat a memo as public input, tell voters so, and never collect sensitive detail through it.
> If a memo genuinely must stay confidential, encrypt the text client-side before casting: the protocol
> treats the field as opaque, so ciphertext (encoded to fit the 256-byte cap, which leaves less room
> than plain text) rides through unchanged, and only a holder of your key can read it back from the
> results.

### Blank votes

A question can mark one choice [`blank`](/developers/docs/voting-types#blank-votes): its blank vote.
The flag is on the public question read. A blank vote is a ballot that selects that choice and
nothing else:

| Question | Blank ballot |
| --- | --- |
| `singlechoice` | `[blank.value]`, as for any other choice. |
| `multichoice` | One `0`/`1` field per choice, with `1` at the blank choice's position only. |
| `multichoice` with `secretUntilTheEnd` | `1` on every field of the [blank group](/developers/docs/voting-types#blank-votes-on-secret-multichoice-questions), `0` elsewhere. |

`@vocdoni/ballot` builds all three from the blank choice's value:

```ts
import { blankChoice, encodeQuestionBallot } from '@vocdoni/ballot'

const fullQuestion = await client.elections.getQuestion(processId, question.questionId)
const blank = blankChoice(fullQuestion)
if (!blank) return // this question has no blank choice

const jobId = await voting.vote({
  // ...same options as above, plus:
  choices: encodeQuestionBallot(fullQuestion, [blank.value]),
})
```

- `blankChoice` and `isBlankSelection` are in `@vocdoni/ballot` from 1.5.0, and `decodeQuestionResults`
  flags the blank row with `blank: true`. From 1.6.0 `encodeQuestionBallot` expands a blank vote to the
  whole group, and the decoded results report a group as one row.
- A blank vote is exempt from `minChoices`, but it cannot be mixed with other choices: the relay
  refuses such a plaintext ballot with `400` (error code `40187`) - see
  [Relay ballot checks](#relay-ballot-checks) - and `encodeQuestionBallot` throws before anything is
  signed.

### Abstaining

There is no abstain ballot: a voter abstains on a question by not voting it. Sign and relay only the
questions the voter answered, one by one or [in a batch](#casting-a-multi-question-process-in-one-batch);
the others stay votable until they close.

An abstention is not a [blank vote](#blank-votes). A blank vote is a ballot: it counts towards
`voteCount` and has its own tally. An all-zero `multichoice` ballot, where `minChoices` allows it, also
counts towards `voteCount`, but selects nothing. To let voters take part without choosing, offer a blank
choice.

> [!WARNING] In React, `[]` is not an abstention
> The provider's `vote()` signs every question the voter can vote right now, so an open question passed
> as `[]` gets an empty ballot and spends its one-shot signature. Name the answered questions in
> `{ only }` instead - see [Building with React](#building-with-react). The questions form in
> `@vocdoni/react-components` asks for an answer to every open `singlechoice` and `multichoice` question.

The API returns no abstention count: see [Turnout](/developers/docs/results#turnout) to compute it.

### Building with React

`@vocdoni/react-providers` wraps this whole flow in context providers and hooks that authenticate,
sign and relay for you, and `@vocdoni/react-components` adds unstyled UI on top. `<CspAuth />`
(react-components 4.1.0) is the packaged voter login: an Identify button opening a modal with the
census fields, then the one-time code step (with resend and start over) on a 2FA census, and a Logout
button once connected. Wrap a page's identify buttons in one `<CspAuthSession>` so they all resume the
same step. The components throw outside a `<ComponentsProvider>` and read their labels through
`react-i18next` - see the [SDK quickstart](/developers/docs/sdk-quickstart#building-with-react) for
the full provider tree and the i18next setup:

```tsx
import { ComponentsProvider, CspAuth, CspAuthSession } from '@vocdoni/react-components'
import { ElectionProvider } from '@vocdoni/react-providers'

<ComponentsProvider>
  <ElectionProvider id={processId}>
    <CspAuthSession>
      <CspAuth requireTerms terms={<>I accept the <a href='/terms'>terms</a></>} />
    </CspAuthSession>
  </ElectionProvider>
</ComponentsProvider>
```

- A member [password](#password-censuses) is sent only as its `hashMemberPassword(orgAddress,
  password)` hash, never in plaintext.
- It does not handle [certificate censuses](#certificate-censuses): for those it renders nothing
  until your app connects the voter, then only the Logout button.
- Restyle or replace each piece through the `CspAuthTrigger`, `CspAuthLogout`, `CspAuthModal`,
  `CspAuthIdentifyForm` and `CspAuthCodeForm` slots of `ComponentsProvider` - see the SDK's
  [React reference]({{SDK_URL}}/blob/main/skills/vocdoni-integrator-sdk/references/react.md).
- Building your own login instead? `useElectionAuth()` exposes `auth0`, `auth1`, `resend` and
  `challengePending`, which is `true` from a 2FA `auth0()` until `auth1()` confirms the code - show
  the code step only while it is set. From `@vocdoni/react-providers` 4.6.0, `auth0` and `resend`
  resolve to the server's `coolDownTime` (see [One-time codes](#one-time-codes)).
- From react-components 4.7.0 the code step counts the resend button down from that `coolDownTime`,
  and words the `40104` to `40107` refusals.

The provider's `vote(encodedBallots, memos?)` signs and relays only the questions the voter can vote
right now: open, eligible and not yet voted. Paused, upcoming, ended and ineligible questions are
skipped and stay answerable by a later call, so pass `[]` for them; when nothing is left to sign it
throws `NoOpenQuestionError` (no open question) or `NoEligibleQuestionError` (none the voter is
eligible for). It takes one optional memo per question and validates the count and the byte cap up
front, before any single-use CSP signature is spent. In `@vocdoni/react-components`, registering
reserved `memo.0`, `memo.1`, ... fields in the questions form collects them automatically - no memo
input is rendered by default, you add one where you want it. See the
[SDK quickstart](/developers/docs/sdk-quickstart) and the [SDK repository]({{SDK_URL}}).

From `@vocdoni/react-providers` 4.5.0, `vote()` takes a third argument, `{ only: string[] }`, naming
the question ids this call sends. The other questions are neither signed nor sent and stay answerable
by a later call. When every named question is already on chain it throws `QuestionsAlreadyVotedError`.

`droppedQuestions` lists the questions the last `vote()` skipped although they were given a ballot,
each with its reason: from 4.4.0 those the fresh check reports as `votableNow: false`, and from 4.5.0
also those the CSP refused to sign.

The questions form in `@vocdoni/react-components` shows a [blank choice](#blank-votes) from 4.5.0:
ticking it clears the other picks and skips the minimum, its card carries `data-choice-blank`, and its
results row `data-blank`. From 4.6.0 a secret multichoice blank group shows as one option, which needs
`@vocdoni/ballot` 1.6.0 or later installed next to it.

## The ballot metadata hashes

A process created with
[`commitMetadataHash`](/developers/docs/voting-processes#the-on-chain-metadata) (off by default in the
API, always on in vocdoni-app) commits the text and images the voter is shown on chain as hashes: each
question's election commits the SHA-256 of its metadata document (the question's **`metadataHash`**), and the process's
metadata-only parent election commits the SHA-256 of the process title, description and media (the
process's **`metadataHash`**). Both are in the
[process read](/developers/docs/voting-processes#reading-a-process). A vote envelope must carry **both**:
the question's in `metadataHash` and the process's in `parentMetadataHash`. They attest which version of
the ballot the voter saw, and the chain **rejects any vote whose hashes differ from the elections'
current ones**. Because the content of a published process
[can be edited](/developers/docs/voting-processes#editing-the-content-of-a-published-process), a voter
can be holding an outdated ballot by the time they vote. A process without `commitMetadataHash`
commits no hashes: its reads carry none, and votes leave both fields empty.

- With the SDK, pass `metadataHash` and `parentMetadataHash` to `vote()` / `buildVoteTransaction()`,
  taken from the same read you render the ballot from. `@vocdoni/react-providers` does it
  automatically.
- `POST /vote` and `POST /votes` check both hashes before relaying anything. While a metadata edit is
  pending, a vote attesting either the current or the pending version is relayed and the chain decides,
  so a vote can also fail on chain with a stale-metadata error on its job. A vote attesting any other
  version is refused with **`409`** and code **`40908`** ("ballot metadata changed, reload the process
  and vote again"); in a batch, nothing is relayed. The API client throws a `StaleMetadataError` for
  the `409`, and `isStaleMetadataError()` recognizes both cases.
- On that error, **reload the process, show the voter the updated ballot, and let them vote again**.
  Do not resubmit silently with the new hashes - the voter must see what they are voting on.

> [!NOTE] The parent hash is upcoming
> The chain enforces the question's `metadataHash` today. The process's hash and `parentMetadataHash`
> arrive with the [parent elections](/developers/docs/voting-processes#the-on-chain-metadata), which
> are not live on the chain yet.

The CSP signature covers the election, the ephemeral address and the weight, not the metadata: keep
the same ephemeral signer and CSP signature, and only build the envelope again with the new hashes.
Asking the CSP to sign again would get `already_consumed`.

Because the chain enforces both hashes through the vote itself, a voter app needs no Vochain API to
trust the ballot. Auditors who want to check the documents and their history can - see
[The on-chain metadata](/developers/docs/voting-processes#the-on-chain-metadata).

## Casting a multi-question process in one batch

A multi-question process is one on-chain election per question, so the voter holds one ballot per
question. Two public endpoints take them together, so a rejected batch never leaves the voter
half-voted.

With the SDK, batch-sign first, then build each envelope and relay them together:

```ts
import { JobFailedError } from '@vocdoni/api-client'
import { EphemeralSigner, buildVoteTransaction } from '@vocdoni/api-voting'

// One fresh ephemeral signer per question, then one sign call for all of them.
const votable = questions.filter((q) => q.canVote && q.votableNow !== false && !q.hasVoted)
// metadataHash per election (and the process's, for every vote), from the same process read
// the ballots are rendered from
const process = await client.processes.get(processId)
const hashes = new Map(process.questions.map((q) => [q.upstreamId, q.metadataHash]))
const signers = new Map(votable.map((q) => [q.upstreamId!, new EphemeralSigner()]))
const { signatures } = await client.elections.signBatch(processId, {
  authToken,
  ballots: votable.map((q) => ({ upstreamId: q.upstreamId!, address: signers.get(q.upstreamId!)!.address })),
})

// Build one envelope per signed entry - match by upstreamId, never by position -
// then relay them together and poll the single relay_votes job.
const votes = signatures
  .filter((s) => s.signature)
  .map((s) => ({
    txPayload: buildVoteTransaction({
      processId: s.upstreamId, // the question's on-chain election id, not the SaaS processId
      chainId, choices: [1],
      signer: signers.get(s.upstreamId)!, cspSignature: s.signature!, cspWeight: s.weight!,
      metadataHash: hashes.get(s.upstreamId), parentMetadataHash: process.metadataHash,
    }),
  }))
if (!votes.length) throw new Error('no ballot was signed - nothing to relay')

// A partially failed relay settles the job as failed, but the job still
// reports every vote - read the outcomes off the error instead of losing the
// nullifier/voteID of the ballots that did land.
const { jobId } = await client.elections.voteBatch({ votes })
try {
  await client.jobs.waitFor(jobId)
} catch (err) {
  if (!(err instanceof JobFailedError)) throw err
  console.log(err.job.result?.votes) // per-vote voteID, or the reason it failed
}
```

> [!NOTE] Relay what was signed, even on partial failure
> A CSP signature is **one-shot**: if some entries come back with an inline `error` instead of a
> `signature`, still relay the ballots that did sign - discarding them would strand those questions
> (re-signing one that already succeeded gets `already_consumed`, whatever address it is asked
> for). Report the failed questions to the voter instead of retrying the whole batch blindly. The
> React providers implement exactly this:
> `useElectionAuth().signBatch()` and the provider's `vote()` batch natively and surface per-question
> refusals via `PartialVoteError`.

Under the hood these are two public endpoints, callable from any client:

**1. Sign every ballot in one call.** `POST /processes/{processId}/sign-batch` is the batch form of
`/sign`: one verified `authToken`, one entry per question. Each ballot names its question by the
on-chain election id (`upstreamId`, as returned by `check` and `sign-info`) and the ephemeral voter
address to sign for it:

```bash
curl -X POST "$B/processes/$PROCESS/sign-batch" \
  -H "Content-Type: application/json" \
  -d '{ "authToken": "<authToken>", "ballots": [
        { "upstreamId": "<upstreamId question 1>", "address": "<hex ephemeral address 1>" },
        { "upstreamId": "<upstreamId question 2>", "address": "<hex ephemeral address 2>" } ] }'
# -> { "signatures": [
#       { "upstreamId": "<upstreamId question 1>", "signature": "<csp-signature>", "weight": "01" },
#       { "upstreamId": "<upstreamId question 2>", "signature": "<csp-signature>", "weight": "01" } ] }
```

The batch is **authorized as a unit and signs nothing on failure**: every ballot must name an
election of this process the voter is eligible for (`401` otherwise), carry a voter address, and no
election may be repeated (`400`). Once authorized, every ballot is signed and the response is always
a `200` with one entry per request item, in order - a `signature` plus `weight`, or a stable `code`
with an `error` message. Retry **only** the entries whose code is retryable (`already_signing`,
`sign_failed`); re-sending the whole batch re-signs the ballots that already succeeded, and each
re-sign spends the election's finite overwrite budget (10). `already_consumed` is not retryable,
and `auth_invalid` means the token was invalidated mid-batch - authenticate again.

**2. Relay every envelope in one call.** Build and sign each vote envelope locally (a fresh
ephemeral key per ballot, as usual), then relay them together with `POST /votes` instead of one
`POST /vote` per question:

```bash
curl -X POST "$B/votes" \
  -H "Content-Type: application/json" \
  -d '{ "votes": [ { "txPayload": "<hex envelope question 1>" },
                   { "txPayload": "<hex envelope question 2>" } ] }'
# -> 202 Accepted   { "jobId": "<jobId>" }
```

The batch is validated synchronously and **enqueued all or nothing** - one undecodable envelope, one
ballot that breaks its question's rules (`400`, error code `40187`, see
[Relay ballot checks](#relay-ballot-checks)), one attesting an
[outdated metadata hash](#the-ballot-metadata-hashes) (`409`, code `40908`), a batch
spanning two organizations, or a queue without room for all of them rejects the call with
nothing relayed (at most 100 votes per call; each envelope's body is capped at 8 KiB). The single
`jobId` covers the whole batch as a `relay_votes` [job](/developers/docs/jobs) whose result reports
every envelope in request order - each entry carries its `processId` and `nullifier` (known while
the job is still pending) plus the chain-assigned `voteID` once that vote is accepted, or the
reason it failed:

```bash
curl -s "$B/jobs/<jobId>"
# -> { "type": "relay_votes", "status": "completed",
#      "result": { "total": 2, "added": 2, "progress": 100,
#        "votes": [
#          { "processId": "<upstreamId 1>", "nullifier": "<hex>", "voteID": "<hex>", "status": "completed" },
#          { "processId": "<upstreamId 2>", "nullifier": "<hex>", "voteID": "<hex>", "status": "completed" } ] } }
```

## Anonymous voting with blind signatures

When the census was created with [`anonymous: true`](/developers/docs/census#anonymous-voting), the
CSP signs each ballot **blind** - it signs a message it cannot read, so it cannot link the
authorization to the vote that lands on chain. Authentication (`auth/0`, `auth/1`, resend) and the
relay (`POST /votes`) are exactly the same as above; only the signing step differs. The two flows
never mix: `sign` and `sign-batch` return `400` on an anonymous process, and the blind endpoints
return `400` on a plain one.

With the SDK, `signBlindCspBallots()` from `@vocdoni/api-voting` runs the whole exchange - both
rounds plus the blinding and unblinding - and returns the same result shape as a plain batch sign,
so the rest of the flow (build, relay) is unchanged:

```ts
import {
  signBlindCspBallots, EphemeralSigner, buildVoteTransaction, ProofCA_Type,
} from '@vocdoni/api-voting'

const signers = new Map(votable.map((q) => [q.upstreamId!, new EphemeralSigner()]))
const results = await signBlindCspBallots({
  processId, // the process id - the blind endpoints are process-scoped
  authToken,
  client,
  ballots: votable.map((q) => ({ upstreamId: q.upstreamId!, address: signers.get(q.upstreamId!)!.address })),
})

const votes = results
  .filter((r) => r.signature)
  .map((r) => ({
    txPayload: buildVoteTransaction({
      processId: r.upstreamId, // the question's on-chain election id, not the SaaS processId
      chainId, choices: [1],
      signer: signers.get(r.upstreamId)!,
      cspSignature: r.signature!, // 96-byte blind signature, not the usual 65
      cspWeight: r.weight!,       // pass back verbatim - it is bound into the signature
      proofType: ProofCA_Type.ECDSA_BLIND_PIDSALTED,
      metadataHash: hashes.get(r.upstreamId), // as in the plain batch above
      parentMetadataHash: process.metadataHash,
    }),
  }))
const { jobId } = await client.elections.voteBatch({ votes })
```

React apps need nothing at all: `useElectionAuth().signBatch()` picks the plain or blind flow from
`census.anonymous` by itself - an anonymous process votes anonymously.

### The two rounds

Without the SDK, the exchange is two batch-only endpoints (there is no single-election blind
endpoint - authorization is checked once per batch, under the same rules as `sign-batch`):

- **POST** `/processes/{processId}/blind-point`
- **POST** `/processes/{processId}/blind-sign`

**Round 1** requests one blind point per election. It is atomic and **idempotent** - repeating it
returns the same point, so a crashed client can resume safely:

```bash
curl -X POST "$B/processes/$PROCESS/blind-point" \
  -H "Content-Type: application/json" \
  -d '{ "authToken": "<authToken>", "electionIds": [ "<upstreamId 1>", "<upstreamId 2>" ] }'
# -> { "points": [
#       { "upstreamId": "<upstreamId 1>", "tokenR": "<hex point>", "weight": "01" },
#       { "upstreamId": "<upstreamId 2>", "tokenR": "<hex point>", "weight": "01" } ] }
```

Only the batch **authorization** is all-or-nothing: round 1 also reports **per-election issuance
failures inline**, as an entry carrying a `code` instead of `tokenR`/`weight` - so match points by
`upstreamId` and check both fields are present before blinding.

The client then **blinds locally**: for each ballot, hash the CA bundle (the election id, the
ephemeral voter address, and the `weight` returned above, verbatim) and blind that hash with the
election's `tokenR`. **Round 2** sends the blinded messages for signing:

```bash
curl -X POST "$B/processes/$PROCESS/blind-sign" \
  -H "Content-Type: application/json" \
  -d '{ "authToken": "<authToken>", "ballots": [
        { "upstreamId": "<upstreamId 1>", "blindedMessage": "<hex>" },
        { "upstreamId": "<upstreamId 2>", "blindedMessage": "<hex>" } ] }'
# -> { "signatures": [
#       { "upstreamId": "<upstreamId 1>", "signature": "<blind signature>", "weight": "01" },
#       { "upstreamId": "<upstreamId 2>", "error": "...", "code": "already_consumed" } ] }
```

Per-entry failures come back inline with stable codes - the address-free subset of the `sign-batch`
codes (`already_consumed`, `auth_invalid`, `sign_failed`) plus two blind-only ones:
`blind_request_missing` (no round 1 for that election) and `invalid_blinded_message`. The client
unblinds each signature, assembles the CA proof, and relays through the
[batch flow](#casting-a-multi-question-process-in-one-batch) as usual.

> [!WARNING] What is safe to retry
> An entry **reported as failed** in round 2 never consumed its one-time signing nonce - but
> nonce-safe does not mean worth retrying. Retry only `sign_failed` as-is, and
> `invalid_blinded_message` after re-blinding against the **same** round-1 point (round 1 is
> idempotent and returns it again). `already_consumed` is terminal, `auth_invalid` means
> authenticate again, and `blind_request_missing` means run round 1 for that election first. The
> plain flow's address-based codes never appear here: the credential service is not sent an address
> in this flow, and it claims the nonce atomically, so neither `address_mismatch` nor
> `already_signing` is reachable. An entry that came back **signed** is one-shot: its nonce is
> spent, and a rerun blinds under a fresh secret - the signature you already hold is the only
> usable one. A **lost round-2 response** is an unknown
> outcome, not a retryable one: check the voter's [`sign-info`](#voter-status) state instead of
> re-signing blind.

For readers cross-referencing the chain: an anonymous process publishes under census origin
`OFF_CHAIN_CA_V2` and its ballots carry `ECDSA_BLIND_PIDSALTED` proofs. The blinding math mirrors
`go-blindsecp256k1` byte for byte; the [voting package source]({{SDK_URL}}) is the reference
implementation, and its primitives (`blind`, `unblind`, `decompressBlindPoint`,
`serializeBlindSignature`) are exported for custom flows.

> [!NOTE] No receipts survive the session
> For an anonymous census, `sign-info` omits `address` and `nullifier` - the CSP never learns them,
> which is the point. Vote ids exist only in the session that cast them, so persist the nullifiers
> client-side if the voter needs a [verifiable receipt](#verifying-a-vote-on-chain) after a reload.

## Verifying a vote on chain

The nullifier is the voter's receipt, and `POST /votes/verify` (public) turns it into an on-chain
confirmation - the endpoint a receipt screen calls. It takes up to 100 nullifiers (one per question
of a multi-question process) and answers synchronously, per nullifier and in request order, whether
the chain knows that vote:

:::code-tabs

```bash
curl -X POST "$B/votes/verify" \
  -H "Content-Type: application/json" \
  -d '{ "nullifiers": [ "<nullifier question 1>", "<nullifier question 2>" ] }'
```
```ts
// one nullifier per question; needs no API key
const { votes } = await client.elections.verifyVotes([nullifier1, nullifier2])
const confirmed = votes.every((vote) => vote.verified)
```
:::

```jsonc
{ "votes": [
  { "nullifier": "<hex>", "verified": true,
    "processId": "<on-chain election id>", "txHash": "<hex>",
    "blockHeight": 123456, "date": "2026-07-30T12:00:00Z" },
  { "nullifier": "<hex>", "verified": false }   // receipt fields absent when not found
] }
```

The endpoint needs no key. If the service cannot reach the chain it answers `500`, and
`verifyVotes` throws, instead of reporting the votes as not found.

To let the voter check a receipt themselves, link it to the block explorer. `explorerVoteUrl` builds
that link from the process's own `chainId` (see
[Networks and explorer links](/developers/docs/sdk-quickstart#networks-and-explorer-links)), and in
React `<Voted />` already links each vote id there:

```ts
import { explorerVoteUrl } from '@vocdoni/api-client'

const { chainId } = await client.elections.get(processId)
const href = explorerVoteUrl(chainId, voteID) // undefined on an unknown chain
```

`verified: false` means the chain has no vote with that nullifier (yet) - right after relaying,
poll the [job](/developers/docs/jobs) first and verify once it completes.

## Voter status

Public helpers let a UI show a voter where they stand without casting anything. Each identifies the
voter by their verified `authToken`:

- **POST** `/processes/{processId}/check`
- **POST** `/processes/{processId}/weight`
- **POST** `/processes/{processId}/sign-info`

| Endpoint | SDK method | Answers |
| --- | --- | --- |
| `/check` | `client.elections.check` | The voter's status: `belongsToProcess`, `weight`, and per question `{ questionId, upstreamId, canVote, votableNow, reason, hasSigned, hasVoted }` (see [Why a question is not votable](#why-a-question-is-not-votable)). Ineligibility is `belongsToProcess: false` with a `200`, not an error. |
| `/weight` | `client.elections.weight` | The voter's vote weight. |
| `/sign-info` | `client.elections.signInfo` | The voter's receipts: per **voted** question its `{ questionId, upstreamId, address, nullifier, at }`. On an [anonymous census](/developers/docs/census#anonymous-voting) the entries omit `address` and `nullifier` - the CSP never learns them. |

:::code-tabs

```bash
curl -X POST "$B/processes/$PROCESS/check" -d '{ "authToken": "<authToken>" }'
# -> { "belongsToProcess": true, "weight": "1",
#      "questions": [ { "questionId": "...", "upstreamId": "...", "canVote": true, "votableNow": false,
#                       "reason": "not_started", "hasSigned": false, "hasVoted": false } ] }
```
```ts
const { belongsToProcess, weight, questions } = await client.elections.check(processId, { authToken })
const receipts = await client.elections.signInfo(processId, { authToken })
```
:::

`hasSigned` turns true once the CSP has signed the voter's ballot for the question. `hasVoted` turns
true only once the vote is found on chain, so it lags behind `hasSigned` until the vote is mined. On an
[anonymous census](/developers/docs/census#anonymous-voting) `hasVoted` is always `false`, because the
CSP never learns the nullifier: there, `hasSigned` is the only signal the backend has, and it shows the ballot was signed, not that
the vote reached the chain.

Looking up whether specific members voted is an admin task, not a voter one:

- **GET** `/processes/{processId}/participants`
- **GET** `/processes/{processId}/participants/{participantId}`

The list (`client.elections.participants()`) requires a manager/admin of the owning organization, or a
`voting:write` API key. It matches organization members by one field (`email`, `phone`,
`memberNumber` or `nationalId`) and reports each match's per-question voted status. The
single-participant endpoint is public, but a placeholder for now: it validates the ids and always
returns `null`.

### Why a question is not votable

Per question, `/check` answers two different things:

- `canVote` is **eligibility**: the voter is in the census, in the question's eligibility list, and the
  process has not ended. It ignores pause, start date, weight and signature budget, and it stays `true`
  after the voter has voted.
- `votableNow` is **availability**: a sign request made now with this token would pass every
  authorization check. When it is `false`, `reason` says why; `reason` is absent otherwise.

An absent `votableNow` means an older backend that does not report it, so test `votableNow !== false`,
as the snippets above do. When several reasons apply, the permanent one is reported first.

| `reason` | Meaning | Kind |
| --- | --- | --- |
| `not_in_census` | The voter is not in the process census. | Permanent |
| `not_eligible` | The question's eligibility list excludes the voter. | Permanent |
| `zero_weight` | The voter's weight in a weighted census is zero. | Permanent |
| `closed` | The question ended, or the process is past its end date. | Permanent |
| `canceled` | The question was canceled. | Permanent |
| `signature_limit_reached` | The voter spent the question's signature budget: 10 signatures per question, one in a blind census. | Permanent |
| `not_published` | The question is not on chain yet. | Temporary: wait |
| `not_started` | The process has not started. | Temporary: wait |
| `paused` | The question is not open (paused, or a status the server does not know). | Temporary: wait |
| `unavailable` | Anonymous voting is switched off on this server for now. | Temporary: wait |

`/check` never returns `unknown_election`; only sign refusals do.

### Sign refusals

`sign`, `sign-batch`, `blind-point` and `blind-sign` explain a refusal in the error's `data`, which
holds `reason` or `ballots`, never both:

- `data.reason` refuses the whole request: `not_in_census` (`401` code `40001`, or `404` code `40018`
  when the member is gone), `zero_weight` (`401`, code `40801`) or `unavailable` (`400`, code `40037`,
  anonymous voting off).
- `data.ballots` lists **every** refused ballot as `{ index, upstreamId, reason }` (`401`, code
  `40001`). `index` is the ballot's position in the request. The reasons are `not_eligible`, `closed`,
  `canceled`, `not_started`, `paused`, and `unknown_election` when the id names no question of this
  process. A single `sign` reports its one ballot at `index` 0.

```jsonc
// 401 from sign-batch with three ballots; the second and third are refused.
// The message names only the first refusal and its index; read `data` for the cause.
{ "code": 40001, "error": "authentication required: question is not open for voting: at index 1",
  "data": { "ballots": [
    { "index": 1, "upstreamId": "<upstreamId 2>", "reason": "paused" },
    { "index": 2, "upstreamId": "<upstreamId 3>", "reason": "not_eligible" } ] } }
```

A single `sign` returns the same message without the `: at index N` suffix.

A refused batch signs nothing and spends no signature. Drop the refused ballots and resend the rest;
a refusal that is temporary in the table above can be retried unchanged later.

With the SDK, `signRefusal(err)` from `@vocdoni/api-client` (2.11.0 on) reads that `data` from the
thrown error, whichever of the four calls it came from, and returns `undefined` when the error carries
none. Its result is typed as `SignRefusalData`, with `SignRefusal` entries and `SignRefusalReason`
reasons, all from `@vocdoni/api-types`:

```ts
import { signRefusal } from '@vocdoni/api-client'

try {
  await client.elections.signBatch(processId, { authToken, ballots })
} catch (err) {
  const refusal = signRefusal(err)
  if (!refusal) throw err
  if (refusal.reason) throw err // the whole request was refused
  const refused = new Set(refusal.ballots?.map((b) => b.upstreamId))
  // sign again without the ballots whose upstreamId is in `refused`
}
```

## Doing the signing yourself

Not using the SDK - a non-JS client, or you want to audit what goes on the wire? Everything above
reduces to the REST calls below plus building and signing the envelope: generate an ephemeral
secp256k1 keypair, build the protobuf `VoteEnvelope` carrying the CSP (CA) proof, and sign the
transaction with an EIP-191 `personal_sign` signature. The
[voting package source]({{SDK_URL}}) is the reference implementation.

```bash
# a) Authenticate (step 0) - send exactly the fields the census requires (authFields and/or the
#    email/phone used for the code). Here an auth-only census by memberNumber; a mail census would
#    send { "email": "voter@example.org" }, and a password census adds "password": "<client hash>".
#    Auth-only censuses are verified here and there is no code.
curl -X POST "$B/processes/$PROCESS/auth/0" \
  -H "Content-Type: application/json" \
  -d '{ "memberNumber": "A-101" }'
# -> { "authToken": "<authToken>" }

# 2FA censuses only: submit the emailed/SMS one-time code (authData[0] is the code).
# Need a new code? POST /processes/$PROCESS/auth/resend with the authToken.
curl -X POST "$B/processes/$PROCESS/auth/1" \
  -H "Content-Type: application/json" \
  -d '{ "authToken": "<authToken>", "authData": ["123456"] }'

# b) The CSP signs the ephemeral address for one question's election (electionId = its upstreamId).
#    Refused unless the voter is in that question's eligibility subset.
curl -X POST "$B/processes/$PROCESS/sign" \
  -H "Content-Type: application/json" \
  -d '{ "authToken": "<authToken>", "electionId": "<upstreamId>", "payload": "<hex ephemeral address>" }'
# -> { "signature": "<csp-signature>", "weight": "1" }

# c) Build + sign the protobuf Vote envelope locally (metadataHash = the question's metadataHash,
#    parentMetadataHash = the process's), hex-encode the SignedTx, then relay it (async).
#    409 code 40908: the ballot changed.
curl -X POST "$B/vote" \
  -H "Content-Type: application/json" \
  -d '{ "txPayload": "<hex of the signed Vote envelope>" }'
# -> 202 Accepted   { "jobId": "<jobId>" }

curl -s "$B/jobs/<jobId>"
# -> { "status": "completed",
#      "result": { "processId": "<upstreamId>", "nullifier": "<hex>", "voteID": "<nullifier>" } }
```

The job carries the target `processId` and the vote `nullifier` from creation - both derived from
the envelope, so they are readable while the job is still pending - and the chain-assigned `voteID`
once the vote is accepted.

Repeat steps **b** and **c** for every question the voter answered ([skip the rest](#abstaining)); the
auth token from step **a** is reused across all of them. For a multi-question process, prefer the batch endpoints - one
`POST /processes/{processId}/sign-batch` for step **b** and one `POST /votes` for step **c** - so
the questions are signed under a single authorization and relayed all or nothing (see
[the batch flow](#casting-a-multi-question-process-in-one-batch)).

> [!NOTE] What is in the envelope
> The vote package inside the envelope is `{"votes":[<choice>]}` - for example `{"votes":[1]}`. Building
> and signing the envelope is exactly what the SDK does for you above. See
> [Voting types](/developers/docs/voting-types) for how the choices array is shaped per ballot type.
>
> The envelope's `metadataHash` field (`VoteEnvelope.metadataHash`, from `@vocdoni/proto` 1.17.0 on)
> carries the raw 32 bytes of the question's [`metadataHash`](#the-ballot-metadata-hashes), and the
> chain rejects a vote unless it is byte-equal to the question election's current one. The process's
> hash goes in `parentMetadataHash`, which ships with the
> [parent elections](/developers/docs/voting-processes#the-on-chain-metadata) in an upcoming
> `@vocdoni/proto` release.
>
> A memo for an [open-value choice](#open-value-choices) is the envelope's own `memo` field
> (`VoteEnvelope.memo`, from `@vocdoni/proto` 1.15.13 on) - a sibling of the vote package, not part of
> it. The chain caps it at **256 bytes** and **rejects the entire vote** past that - the transaction is
> refused at mempool admission, so the ballot is lost, not just the note. The saas API relays the
> signed envelope without checking the memo, so the node is the only enforcement point: **validate the byte
> length client-side** to fail before the CSP signature is spent, exactly as the SDK does above. The
> field is opaque - the chain checks length only, not encoding - so measure the UTF-8 byte length, not
> the character count.

> [!NOTE] Encrypted (secret-until-the-end) questions
> For a question created with `secretUntilTheEnd`, seal the vote package with the question's
> **`encryptionKeys`** before building the envelope. Read them from the
> [question read](/developers/docs/voting-processes#reading-a-process): the field is **absent until the
> keykeepers publish the keys**, so poll the question until `encryptionKeys` is present, then encrypt
> with them.

### Relay ballot checks

The relay decodes an envelope to find its process, and forwards it without reading the ballot, with
one exception: on a `singlechoice` or `multichoice` question that is not `secretUntilTheEnd`,
`POST /vote` and `POST /votes` read the vote package and refuse a ballot that breaks the question's
rules with `400` (error code `40187`, `ApiErrorCode.InvalidBallot` in the SDK). Nothing is relayed.
The ballot is refused when:

- the vote package cannot be decoded;
- on `singlechoice`, it is not exactly one value, or that value is no choice of the question;
- on `multichoice`, a field is neither `0` nor `1`, or there are more fields than choices;
- on `multichoice`, it selects the [blank choice](/developers/docs/voting-types#blank-votes) together
  with another choice;
- on `multichoice`, it selects fewer than `minChoices` or more than `maxChoices`. A ballot that selects
  only the blank choice is exempt from `minChoices`.

Ballots of `secretUntilTheEnd` questions, of `ranked` and `cumulative` questions, and of questions
shaped by a raw `ballotProtocol` that matches no named type are not checked: only the chain's own
limits apply to them.
