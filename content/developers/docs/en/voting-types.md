---
title: Voting types
lead: How to shape a question's ballot - four named types out of the box, and anything else through a raw override. Each question in a process picks its own type, so one process can mix them.
group: core_concepts
order: 42
---

Each **question** in a [process](/developers/docs/voting-processes) shapes its own ballot. You pick a
named `type` and tune it with `typeSetup`, or drop to a raw `ballotProtocol` override for shapes that
do not have a named preset yet. Because the type is per question, one process can mix a single-choice
question with a multichoice question.

## Named types

Set `type` and, optionally, `typeSetup` on the question:

| `type` | Ballot | `typeSetup` |
| --- | --- | --- |
| `singlechoice` | Pick one of N options - the ballot is `[chosenValue]`. | - |
| `multichoice` | Approve a subset of N options - the ballot is `[0/1 per option]`. | `maxChoices` (required) caps how many may be selected; `minChoices` sets the fewest. |
| `ranked` | Rank every option, each rank used once - the ballot is one field per option holding its rank `0..N-1`, highest wins. Needs at least 2 choices. | - |
| `cumulative` | Spread a credit budget across the options - the ballot is one field per option holding the credits it received. | `budget` (required) is the total credits; `costExponent` (required) is `1` for a linear budget or `2` for quadratic. |

```jsonc
// single choice: pick one of the choices
{ "type": "singlechoice",
  "choices": [ { "title": { "default": "Ada Lovelace" }, "value": 0 },
               { "title": { "default": "Alan Turing" }, "value": 1 } ] }

// multichoice: approve up to 2 of the choices
{ "type": "multichoice",
  "typeSetup": { "maxChoices": 2 },
  "choices": [ /* N options */ ] }

// ranked: rank all the choices, each rank used once
{ "type": "ranked",
  "choices": [ /* N options to rank */ ] }

// cumulative: split 100 credits across the choices, quadratic cost
{ "type": "cumulative",
  "typeSetup": { "budget": 100, "costExponent": 2 },
  "choices": [ /* N options to fund */ ] }
```

`typeSetup` fields:

| Field | Type | Description |
| --- | --- | --- |
| `maxChoices` | integer | Maximum selections for `multichoice`. Required for that type, between 1 and the number of choices. |
| `budget` | integer | Total credits a voter distributes in a `cumulative` ballot. Required and greater than zero for that type. |
| `costExponent` | integer | Cost curve for `cumulative`: `1` linear, `2` quadratic. Required for that type; no other value is accepted. |
| `minChoices` | integer | Minimum selections for `multichoice`, at most `maxChoices`. Enforced on chain, except with a [blank choice](#blank-votes), where the chain enforces at most `1` and the vote relay the rest - see [Ballot minimums](#ballot-minimums). |
| `uniqueChoices` | boolean | **Not a named-type input.** `ranked` derives distinct values from its type, and the other named types have nothing for it to bind to. `multichoice` in particular **rejects** it: on that layout no ballot could satisfy it and the question would tally to zero. Use `uniqueValues` in a raw override if you really need the flag. |

## Raw ballot override

The four named types above are presets over the same on-chain parameters. For a shape none of them
expresses - or to reach a knob `typeSetup` has no field for, such as `maxVoteOverwrites` or
`costFromWeight` - set `ballotProtocol` on the question instead. When present it **takes priority**
over `type`/`typeSetup`, except for the [minimums](#ballot-minimums), and maps directly onto the
on-chain election parameters. Note the field names differ from `typeSetup`: the raw override uses
`maxCount`/`maxValue`/`uniqueValues` (protocol names), where `typeSetup` uses
`maxChoices`/`uniqueChoices`.

| Field | Type | Description |
| --- | --- | --- |
| `maxCount` | integer | Number of fields in the ballot. |
| `maxValue` | integer | Largest value any field may take (`0` = values are amounts to aggregate). |
| `uniqueValues` | boolean | Require distinct values across fields (ranked). |
| `costExponent` | integer | Exponent applied per value when computing ballot cost (quadratic uses a squared cost). |
| `maxTotalCost` | integer | Cap on the summed cost across the ballot (e.g. the number of approvals, or a credit budget). |
| `minValue` | integer | Smallest value any field may take (`0` = no minimum). |
| `minTotalCost` | integer | Floor on the summed cost across the ballot (`0` = no minimum). With `costExponent: 0` every field costs 1, so it counts fields. |
| `costFromWeight` | boolean | Use each voter's census weight as their credit budget. |
| `maxVoteOverwrites` | integer | How many times a voter may change their vote. |

Each named type is exactly one point in this space, so the table doubles as a map of what they emit
over `N` choices:

| `type` | Equivalent `ballotProtocol` |
| --- | --- |
| `singlechoice` | `maxCount: 1`, `maxValue` = the highest `value` among the choices, `minTotalCost: 1`. |
| `multichoice` | `maxCount: N`, `maxValue: 1`, `costExponent: 1`, `maxTotalCost` = `maxChoices`, `minTotalCost` = `minChoices` (at most `1` with a single [blank choice](#blank-votes)). |
| `ranked` | `maxCount: N`, `maxValue: N - 1`, `uniqueValues: true`. |
| `cumulative` | `maxCount: N`, `maxValue: 0`, `costExponent` = `costExponent` (1 or 2), `maxTotalCost` = `budget`. |

So reach for the override when you need something off that map - a vote a voter may change, or a
budget taken from each voter's census weight rather than a fixed number:

```jsonc
// budget derived from each voter's census weight, and votes may be changed twice
{ "ballotProtocol": {
    "maxCount": 4, "maxValue": 0,
    "costExponent": 2, "costFromWeight": true,
    "maxVoteOverwrites": 2
  },
  "choices": [ /* 4 options to fund */ ] }
```

> [!WARNING] Exact encoding
> `ballotProtocol` is the raw protocol contract - the precise numeric encoding (including any cost
> scaling) is defined by the ballot protocol, not the SaaS. Confirm values against the
> [OpenAPI specification]({{SWAGGER_URL}}) and the
> [vocdoni-ballot-protocol skill](/developers/docs/sdk-quickstart#ai-agent-skills) before relying on a
> particular curve.

> [!NOTE] Secret results
> Set `"secretUntilTheEnd": true` on a question to keep its tally encrypted until it ends. Voters seal
> their ballots with the question's on-chain encryption keys - see
> [Casting votes](/developers/docs/casting-votes). Note this seals the **ballot**, not an
> [open-value choice's](#open-value-choices) free text, which stays readable.

## Ballot minimums

`typeSetup.minChoices` is enforced on chain, as the question's `minTotalCost`:

- `multichoice` - the fewest options a ballot may select. To require exactly K selections, set
  `minChoices` and `maxChoices` both to K. With a single [blank choice](#blank-votes) the chain
  enforces a minimum of at most `1`, the cost of a blank vote, and only the vote relay checks the rest
  of `minChoices`. A signed envelope sent to the chain without the relay skips that check.
- `singlechoice` - always `1` when the question is authored through its `type`, so the empty ballot
  `[]` is not counted.
- `ranked` and `cumulative` take no minimum; sending `minChoices` on either is a `400`.

A raw `ballotProtocol` states the same floor as `minTotalCost`, and a per-field floor as `minValue`.
`@vocdoni/ballot` (1.7.0 on) and `@vocdoni/api-types` (2.10.0 on) carry both fields, and
`encodeBallot`, `encodeQuestionBallot` and `validateSelections` throw a `BallotMinimumError` for a
ballot below them.

Creating or updating a question is refused with `400` (error code `40037`) when:

- `minChoices` is greater than `maxChoices`;
- `minValue` is greater than `maxValue`, or `minTotalCost` greater than `maxTotalCost`, when that
  maximum is set;
- `minTotalCost` is above the most a ballot can cost, `maxCount * maxValue^costExponent`, when
  `maxValue` is set;
- `costExponent` is above `8` on a protocol that sets `minTotalCost`;
- a `ballotProtocol` states minimums that differ from the ones `typeSetup` states, `minChoices: 0`
  in a filled-in `typeSetup` included. Omit `ballotProtocol` to author the question through
  `typeSetup`; a `ballotProtocol` that states no minimum takes them from `typeSetup`.

The vote relay also checks plaintext `singlechoice` and `multichoice` ballots against these limits -
see [Relay ballot checks](/developers/docs/casting-votes#relay-ballot-checks). That is why a
`singlechoice` question that accepts the empty ballot works only with `secretUntilTheEnd`: it needs a
raw `ballotProtocol` with `minTotalCost: 0`, and the relay still refuses an empty plaintext ballot. To
let voters decline to choose, give the question a [blank choice](#blank-votes) instead.

## Open-value choices

Mark one choice with `"openValue": true` to make it the question's **open** option - the classic
"Other: \_\_\_\_" answer. A voter who picks it can attach a short free-text **memo** to their ballot,
and organizers read those memos back with the results.

```jsonc
// "Other" collects free text; the other choices do not
{ "type": "singlechoice",
  "choices": [
    { "title": { "default": "Ada Lovelace" }, "value": 0 },
    { "title": { "default": "Alan Turing" }, "value": 1 },
    { "title": { "default": "Other" }, "value": 2, "openValue": true }
  ] }
```

The flag is only a marker on the choice - it does not change the ballot shape, the tally, or the
protocol parameters. It declares where a memo belongs, so that the API can tell which memos answered
this question and which came from voters who picked something else.

Rules:

- **At most one choice per question** may set it. Two is a `400`.
- Supported on `singlechoice`, `multichoice` and `cumulative`. **Not** on `ranked`, and not on a
  question shaped only by a raw `ballotProtocol` that matches no named type - both are a `400`. A memo
  is reported only when the ballot *selected* the open choice, and a ranked ballot ranks every choice,
  so there is nothing to select.
- `openValue` comes back on the **public** process and question reads, so a voter app can find the
  open choice and render a text input next to it without authenticating.

Voters attach the memo when they cast - see
[Casting votes](/developers/docs/casting-votes#open-value-choices). Organizers read them back from the
results, and the results API returns them **only** to organizers - see
[Voter memos](/developers/docs/results#voter-memos).

> [!WARNING] A memo is not secret
> The memo travels on the vote envelope in cleartext, outside the encrypted ballot, so it is readable
> on chain even on a `secretUntilTheEnd` question. Free text can also identify whoever wrote it. Label
> the input accordingly and never invite sensitive detail into it. If a memo must stay confidential,
> encrypt it client-side before casting - see
> [Casting votes](/developers/docs/casting-votes#open-value-choices).

## Blank votes

Mark one choice with `"blank": true` to make it the question's **blank vote**. It is an ordinary
choice on chain, so a blank vote is an active vote that counts towards `voteCount` and has its own
tally - not an empty ballot, and not an
[abstention](/developers/docs/casting-votes#abstaining).

```jsonc
// "Blank" is a choice like the others; a ballot selects it alone
{ "type": "multichoice",
  "typeSetup": { "minChoices": 2, "maxChoices": 2 },
  "choices": [
    { "title": { "default": "Ada Lovelace" }, "value": 0 },
    { "title": { "default": "Alan Turing" }, "value": 1 },
    { "title": { "default": "Grace Hopper" }, "value": 2 },
    { "title": { "default": "Blank" }, "value": 3, "blank": true }
  ] }
```

A ballot that selects the blank choice selects nothing else, and it is exempt from `minChoices`: the
question above takes either two candidates or the blank choice alone. On a multichoice question with a
blank choice the chain enforces a minimum of at most 1 and the
[vote relay](/developers/docs/casting-votes#relay-ballot-checks) enforces the rest.

Rules, each a `400` (error code `40037`) on create or update:

- Supported on `singlechoice` and `multichoice` only.
- **At most one blank choice per question**, except on a
  [secret multichoice](#blank-votes-on-secret-multichoice-questions) question.
- The blank choice cannot also be the [`openValue`](#open-value-choices) choice, and its `value`
  cannot repeat another choice's.
- The question needs at least one choice that is not blank.
- On `multichoice`, `maxChoices` cannot exceed the number of non-blank choices.

The API accepts a single blank choice at any position; put it last, which is where a secret
multichoice question requires it. `blank` comes back on the **public** process and question reads, so a
voter app can render it without authenticating.

`Choice.blank` is typed from `@vocdoni/api-types` 2.8.0, and `client.elections.create()` and
`update()` (from `@vocdoni/api-client` 2.10.0) reject a misplaced blank choice before sending it.

Voters cast it like any other choice - see
[Casting votes](/developers/docs/casting-votes#blank-votes) for the ballot each type sends. Its tally
comes back as `blankVotes` - see [Results](/developers/docs/results#reading-results).

### Blank votes on secret multichoice questions

The relay cannot read an encrypted ballot, so it cannot exempt a blank vote from `minChoices` on a
`secretUntilTheEnd` multichoice question. There the blank is stored as a **group** of
`K = max(minChoices, 1)` blank choices, and a blank vote selects all K, which meets the minimum:

- The group is the **last K choices** of the question, each with its own `value`. Blank choices in any
  other number or position are a `400` (error code `40037`).
- Reads return all K choices. Show them to the voter as one option.
- When an update changes `minChoices`, send the group again at its new size.
- Nothing stops an encrypted ballot from selecting only some of the group, or mixing it with other
  choices, so the blank tally of such a question is approximate.

`client.elections.create()` and `update()` (from `@vocdoni/api-client` 2.11.0) build the group from the
one blank choice you send, and drop that question's `ballotProtocol` when `type` and `typeSetup`
already derive it. A secret `singlechoice` question needs no group: its blank is one ordinary choice.

## Reading the results

Whatever the type, a question's results come back as `results[field][value]`. Single choice reads
discretely; multichoice reads the per-option `results[i][1]`; ranked reads index-weighted; cumulative
sums each option's credits into `results[i][0]`. See [Results](/developers/docs/results) for the response shape and the reading each
type uses.

For the complete, machine-readable contract, see the [OpenAPI specification]({{SWAGGER_URL}}).
