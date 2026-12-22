---
title: Billing and limits
lead: Every voting process is paid when it is published, from a prepaid credit wallet. Read how a process is priced, how the wallet works, the fixed limits every organization has, and what your integrator account can see and cap.
group: integrator_platform
order: 30
---

There are no plans or subscriptions. Every organization pays **per process**: a process is priced
from its census size and its add-ons, and the price is debited from a prepaid **wallet** when you
publish it (1 credit = €1, VAT excluded). As an integrator you pay for your managed organizations from
**your own wallet**: a managed organization has no wallet of its own.

## Fixed limits

Every organization, managed ones included, has the same restrictions. Each managed organization counts
on its own; nothing is pooled with its integrator.

| Limit | Value | When exceeded |
| --- | --- | --- |
| Admins and managers per organization (pending invitations included) | 5 | `400` (error code `40182`) |
| Members in the memberbase | 50 000 | `401` (error code `40145`): a limit, not an authentication failure |
| Drafts per organization | 20 | `400` (error code `40031`) |
| Questions per process | 15 | `400` |
| Process duration, from start to end | 90 days | `400` |

## How a process is priced

The price is a base on graduated bands of the census size plus the add-ons the process selects. A
census of up to **25 voters** has a free base price; add-ons are charged even then. A priced total
below €1 is raised to €1. Above **15 000 voters** a custom quote is recommended (`quoteRecommended`);
above **50 000** the process is quote-only (`quoteRequired`, no lines and a `totalCents` of `0`, which
is not free), and publishing it answers `422` (error code `40176`).

| Add-on | How it is selected | Charged |
| --- | --- | --- |
| SMS 2FA | `phone` in the census `twoFaFields` | Per eligible voter. |
| Email 2FA | `email` in the census `twoFaFields` | Per eligible voter, for managed organizations only. |
| Signed results certificate | `addOns.signedCertificate` on a draft, or [bought after publishing](/developers/docs/voting-processes#buying-the-signed-certificate-after-publishing) | Per process, a flat price. |
| Custom URL | `addOns.customUrl` | Once per organization. |
| Branding | `addOns.branding` | Once per organization. |

Quote a draft with `GET /processes/{processId}/price` (see
[Price and add-ons](/developers/docs/voting-processes#price-and-add-ons)), or any census size with the
public calculator `GET /pricing?voters=N`, which takes the add-ons as boolean query parameters and
needs no authentication.

## The wallet

Each standard organization and each integrator has a wallet. Read its balance and its history, newest
first and [paginated](/developers/docs/api-conventions#pagination). It needs an Admin or Manager, or a
`quota:read` key of that same organization. A managed organization has no wallet: `403` (error code
`40181`).

- **GET** `/organizations/{address}/wallet`

:::code-tabs[read the wallet]

```bash
# $INTEGRATOR: your integrator organization's address
curl "${auth[@]}" "$B/organizations/$INTEGRATOR/wallet?page=1&limit=20"
```
```ts
const { balanceCents, history } = await client.organizations.getWallet(integrator) // needs quota:read
```
:::

```jsonc
{ "balanceCents": 4210, "currency": "eur",
  "history": [
    { "id": "6650...", "kind": "payment", "amountCents": -790, "processId": "664f...",
      "processOrgAddress": "0x4a3b...", "createdAt": "2026-11-02T10:00:00Z" },
    { "id": "664e...", "kind": "topup", "amountCents": 5000, "createdAt": "2026-11-01T09:00:00Z" } ],
  "pagination": { "currentPage": 1, "lastPage": 1, "totalItems": 2 } }
```

`amountCents` is signed. The history kinds are:

- `topup` - credit bought through Stripe. Its invoice downloads as a PDF from
  `GET /organizations/{address}/wallet/history/{entryId}/invoice` once Stripe has issued it (`404`,
  error code `40185`, until then).
- `payment` - a process published, or census growth paid. `processOrgAddress` names the managed
  organization that spent it.
- `creditBack` - a paid draft deleted, a publish that failed for good, or a deleted organization's
  add-on that no process received: the price returns to the wallet, never to the card.
- `refund` - a top-up refunded through Stripe. It can leave the balance negative when that credit was
  already spent; the next top-up pays the difference first.

### Topping up

A top-up opens a one-time Stripe checkout for an amount between €1 and €100 000 (`amountCents`, VAT
excluded; Stripe adds VAT at checkout). It needs an Admin **user session**: an API key cannot top up.
The response carries the embedded checkout's `clientSecret` and `sessionId`.

- **POST** `/organizations/{address}/wallet/topup`

:::code-tabs

```bash
# $SESSION: the token returned by POST /auth/login for an admin user
curl -H "Authorization: Bearer $SESSION" -H "Content-Type: application/json" \
  -X POST "$B/organizations/$INTEGRATOR/wallet/topup" \
  -d '{"amountCents":5000,"returnURL":"https://example.org/billing"}'
```
```ts
// a client authenticated with an admin's session token, not an API key
const { clientSecret, sessionId } = await session.organizations.topUpWallet(integrator, {
  amountCents: 5000,
  returnURL: 'https://example.org/billing', // Stripe appends the session id
})
```
:::

The balance moves only when Stripe confirms the payment: poll the wallet until the `topup` row
appears. A delayed payment method (SEPA) shows nothing until it is paid, and one that fails or expires
never shows a row. Most integrators top up from the [API Dashboard]({{PRODUCTION_DASHBOARD_URL}}).

## Integrator status and usage

`GET /integrator` tells whether your organization is an integrator and sums what was sent on behalf of
your managed organizations. It needs the `quota:read` scope.

- **GET** `/integrator`

:::code-tabs[read your integrator status]

```bash
curl "${auth[@]}" "$B/integrator"
```
```ts
const info = await client.organizations.getIntegratorInfo()
// canCreateManagedOrg is not in the SDK types yet; the client returns it as is
const { canCreateManagedOrg } = info as typeof info & { canCreateManagedOrg: boolean }
```
```csharp
var info = await Get("/integrator");
bool canCreate = info.GetProperty("canCreateManagedOrg").GetBoolean();
```
```python
info = get("/integrator").json()
can_create = info["canCreateManagedOrg"]
```
:::

```jsonc
{ "enabled": true,
  "managedOrgsCreated": 1, "netTopUpCents": 5000, "canCreateManagedOrg": true,
  "usage": { "managedOrgs": 1, "sentVotes": 134, "sentEmails": 87, "sentSMS": 12 } }
```

| Field | Description |
| --- | --- |
| `enabled` | Whether the organization is an integrator. It is set when the organization is [created](/developers/docs/organizations#creating-an-organization) with `integrator: true`. |
| `managedOrgsCreated` | Managed organizations ever created, deleted ones included. |
| `netTopUpCents` | What the wallet kept from top-ups, after refunds and disputes. |
| `canCreateManagedOrg` | Whether one more managed organization would be allowed now. |
| `usage` | Managed organizations you have now, and votes relayed and OTP emails and SMS sent across them. Counters only: none of them is limited. |

**Until your wallet keeps a top-up** (`netTopUpCents` is `0`), you can create **one** managed
organization, and deleting it does not free the slot: the next creation answers `402` (error code
`40184`). After your first top-up there is no limit on how many you manage, whatever the balance.

To keep one customer from spending your whole balance, set a **spend cap** per managed organization -
see [Spend caps](/developers/docs/managed-organizations#spend-caps).

## Billing errors

| Status | Code | Meaning |
| --- | --- | --- |
| `402` | `40178` | The organization's wallet does not cover the price, the census growth or a signed certificate bought after publishing. `data` carries the quote, `balanceCents` and `shortfallCents`. |
| `402` | `40175` | Your integrator wallet does not cover a managed organization's debit (`data`: `requiredCents`, `availableCents`). |
| `402` | `40183` | The debit would take a managed organization past its spend cap (`data`: `capCents`, `spentCents`, `requiredCents`). |
| `402` | `40184` | Top up your wallet before creating another managed organization. |
| `403` | `40174` | Your integrator organization cannot own processes; use a managed organization. |
| `403` | `40181` | A managed organization has no wallet; its integrator pays. |
| `409` | `40177` | The process's payment is in a state the request cannot act on: a checkout is open, another draft holds an add-on it selects, or the process was refunded. |
| `409` | `40910` | `POST /processes/{processId}/signed-certificate` was called on a draft. Select `addOns.signedCertificate` on the draft instead. |
| `422` | `40176` | The census is above 50 000 voters and needs a custom quote. |

> [!TIP] Check before your customer acts
> Read `GET /processes/{processId}/price` and your wallet balance before publishing, so a
> customer-facing publish never fails on a `402` you could have seen coming.
