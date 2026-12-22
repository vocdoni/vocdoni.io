---
title: Managed organizations
lead: As an integrator you can provision sub-organizations on behalf of your own customers, each isolated with its own address, members and elections, all under your integrator account.
group: integrator_platform
order: 40
---

> [!NOTE] Builds on Organizations
> A managed organization is a full [organization](/developers/docs/organizations) - its anatomy,
> reading and updating, and metadata all work exactly as described there. This page covers only what's
> specific to provisioning and operating them as an integrator.

As an integrator you provision a **managed organization** for each of your customers. Each one is an
isolated tenant - its own address, members, censuses, and elections - created and operated entirely
with your **integrator API key**, so your customers never need a Vocdoni account.

## The multi-tenant model

Your **integrator organization** is the parent account. Every managed org sits beneath it with no data
mixing, and your key acts as that org's admin. Because the integrator is resolved from the key, the
integrator endpoints are **path-less** - you never pass your own address in a URL.

The election lifecycle inside a managed org ([members](/developers/docs/members-and-groups),
[census](/developers/docs/census), [processes](/developers/docs/voting-processes)) is authorized
by your key acting as that org's admin, and the key still needs the
[scope](/developers/docs/api-keys#scopes) of each endpoint: `members:write` for members and groups,
`voting:write` for processes and their censuses. Without it the call answers `403` (error code
`40158`).

> [!WARNING] Run elections in managed orgs only
> Your integrator organization is a management shell: it cannot own processes. Creating one there
> fails with `403` (error code `40174`), so every election - including your own tests - goes in a
> managed organization, which your integrator wallet pays for (see [Billing](#billing)).

## Creating a managed organization

The on-chain account is provisioned eagerly; carry forward the returned `address`. The optional
`ownerEmail` assigns an existing user as the managed org's admin (it defaults to your key's user), and
the optional `defaultLang` sets the language of the codes and emails its voters receive (see
[Notification language](/developers/docs/organizations#notification-language)).
Requires the `managed:write` [scope](/developers/docs/api-keys). Until your wallet keeps a top-up you
can create only one managed organization, deleted ones included: the next answers `402` (error code
`40184`). See [Billing and limits](/developers/docs/quotas-and-subscriptions#integrator-status-and-usage).

- **POST** `/integrator/organizations`

:::code-tabs[create a managed org]

```bash
ORG=$(curl -s "${auth[@]}" -X POST "$B/integrator/organizations" \
  -d '{"type":"association","meta":{"name":"Maple Street HOA"}}' | jq -r .address)
```
```ts
const { address: org } = await client.organizations.createManaged({
  name: 'Maple Street HOA',
  type: 'association',
})
```
```csharp
var org = (await Post("/integrator/organizations",
    new { type = "association", meta = new { name = "Maple Street HOA" } })).GetProperty("address").GetString();
```
```python
org = post("/integrator/organizations",
           {"type": "association", "meta": {"name": "Maple Street HOA"}}).json()["address"]
```
:::

```jsonc
// carry forward: address (hex string)
{ "address": "0x4a3b...", "type": "association", "name": { "default": "Maple Street HOA" },
  "meta": { "name": { "default": "Maple Street HOA" } } }
```

## Listing managed organizations

Paginated (see [Pagination](/developers/docs/api-conventions#pagination)); requires the `managed:read`
scope. Each item also carries its [spend cap](#spend-caps) (`spendCapCents`, `null` when unlimited),
what its processes hold debited from your wallet (`spentCents`), and `counters` of the processes,
relayed votes, emails and SMS sent on its behalf.

- **GET** `/integrator/organizations`

:::code-tabs

```bash
curl "${auth[@]}" "$B/integrator/organizations?page=1&limit=10"
```
```ts
const { organizations, pagination } = await client.organizations.listManaged(1)
```
:::

```jsonc
{ "organizations": [ { "address": "0x4a3b...", "name": { "default": "Maple Street HOA" },
  "meta": { "name": { "default": "Maple Street HOA" } }, "spendCapCents": null, "spentCents": 790,
  "counters": { "processes": 1, "sentVotes": 134, "sentEmails": 87, "sentSMS": 12 } } ],
  "pagination": { "currentPage": 1, "lastPage": 1, "totalItems": 1 } }
```

## Deleting a managed organization

Deletion **cascades**: it removes the managed org and all its off-chain data (members, groups,
processes, CSP tokens, jobs, invites). Each paid draft is credited back to your wallet before it goes
(a `creditBack` row in the wallet history), and so is any once-per-organization add-on that no
published process received. Deleting does not free the one managed organization allowed before your
first top-up.

- **DELETE** `/integrator/organizations/{orgAddress}`

:::code-tabs

```bash
curl "${auth[@]}" -X DELETE "$B/integrator/organizations/$ORG"
```
```ts
await client.organizations.deleteManaged(org)
```
:::

```jsonc
{ "address": "0x4a3b..." }   // 200 OK
```

> [!WARNING] 409 if questions are still active
> Deletion is blocked while any of the org's published questions is `READY` or `PAUSED` on-chain - end
> them first (`PUT /processes/{id}/questions/status` -> `ENDED`). It is also a `409` when a draft cannot be
> deleted yet (a publish holds it): nothing is removed, and the error names the draft; retry once it
> settles. While the deletion runs, draft creation, publish and wallet debits for the org answer `409`
> (error code `40901`). A `404` means the org is already gone
> (safe to treat as success). On-chain accounts and published elections are immutable on the Vochain and
> are **not** removed - only the off-chain data is.

## Billing

A managed organization has no wallet of its own: every process it publishes, and every census growth it
buys, is debited from **your integrator wallet** (its wallet endpoints answer `403`, error code
`40181`). A publish your wallet cannot cover answers `402` (error code `40175`, with `requiredCents`
and `availableCents` in `data`); top up and publish again. See
[Billing and limits](/developers/docs/quotas-and-subscriptions) for pricing, the wallet and
`GET /integrator`.

### Spend caps

Cap what one managed organization may spend from your wallet: the most its processes may hold debited
at once, in EUR cents. Organizations start unlimited. A publish or census growth that would pass the
cap is refused with `402` (error code `40183`, with `capCents`, `spentCents` and `requiredCents` in
`data`) and charges nothing. Drafts deleted and publishes credited back free their amount again; a cap
below what is already spent only refuses further debits. Requires the `managed:write` scope.

- **PUT** `/integrator/organizations/{orgAddress}`

The body must hold exactly `spendCapCents`: `null` lifts the cap, and a missing key or any other key is
a `400`, so a typo never lifts it.

:::code-tabs

```bash
curl "${auth[@]}" -X PUT "$B/integrator/organizations/$ORG" -d '{"spendCapCents":20000}'
```
```ts
const { spendCapCents, spentCents } = await client.organizations.updateManaged(org, { spendCapCents: 20000 })
```
:::
