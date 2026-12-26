# Overview

Data for the start page: what needs attention, what contracts cost and bring
in, who is covered for what, and when contracts can be cancelled.

Nothing is changed without someone confirming it. Mistral reads and suggests;
what a household needs is a fixed list that can be edited.

## New contract fields

All optional. `PUT /api/contracts/:id` accepts them too.

| Field | |
|---|---|
| `direction` | `expense` (also if not set) or `income`. The amount stays positive. |
| `needs` | ids of the needs it covers. Not set: not confirmed yet. Empty: none. |
| `coveredPersons` | who is covered besides `familyMember` |
| `terms` | `{ termEnd?, noticeValue?, noticeUnit?, noticeTo?, renewalMonths? }`; `renewalMonths: 0` runs on without a new fixed term |

## Analysis

A run is started by hand (`POST /api/overview/runs`). With `MATCHER_AUTO=true`
it repeats every `MATCHER_INTERVAL_MINUTES` after that. It uses the settings of
the [matcher](matcher.md) and needs its results.

1. **Contracts**: which needs do they cover, do they cost or bring money?
   Mistral gets name, company and category of active contracts.
2. **Documents**: term, notice period, price, cancellation. Read are the newest
   per active contract: 3 contracts, 2 price changes, 1 invoice, 1
   cancellation. Linked documents and unflagged suggestions count. Mistral gets
   the title, date, type and text (up to 14,000 characters: the beginning and
   passages about term and notice), and the contract's name, company, category
   and reference.

Data is in `<matcher folder>/overview/state.json`. The log contains ids only.

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /api/overview` | everything below in one response |
| `POST /api/overview/runs` | `{ scope?, model? }`: `new` (default), `failed`, `outdated`; `202`, `409` if one is active |
| `POST /api/overview/runs/stop` | stop after the current document |
| `POST /api/overview/proposals/:id/accept` | apply; the body can correct values: `amount`, `currency`, `frequency`, `terms`, `endDate`, `status`, if they are part of the proposal. Returns `{ contract }` |
| `POST /api/overview/proposals/:id/reject` | never suggest it from this document again |
| `POST /api/overview/attention/:id/dismiss` | hide an entry; `{ "dismissed": false }` brings it back |
| `POST /api/overview/classify` | confirm: `{ items: [{ contractId, needs, coveredPersons?, direction? }] }`; returns `{ saved, missing }` |
| `POST /api/overview/marks` | `{ needId, person, mark }`: `not-needed`, `elsewhere` or `null`; `person` is `null` for household needs |
| `PUT /api/overview/settings` | `{ needs?, people? }`, each replaces the whole list; `needs: null` restores the default. People are `{ name, shared, type? }`; `type` is `adult` (default), `child` (no gap for disability and retirement) or `pet` (never a gap) |

Status codes: `400` invalid input, `404` entry no longer exists, `409` contract
changed or run active, `503` not configured or data folder not usable.

## Response of `GET /api/overview`

Types: `buildOverview` in `api/src/overview/overview.ts` and
`api/src/overview/types.ts`.

**`attention`**, most important first; `dismissed` has the hidden ones:

| `type` | Meaning |
|---|---|
| `missing-contracts` | open entries in the [contract finder](contract-finder.md) (`count`) |
| `cancel-soon` | last day to cancel (`date`) is within 90 days |
| `price`, `ended`, `terms` | a document says something else than the contract, see `proposal` |
| `mail-after-end` | an ended contract got mail in the last 12 months |
| `silent` | active, but the newest document is older than 18 months |
| `no-documents` | active, but without any document |
| `incomplete` | draft, or marked as "needs more info" |

A `proposal` has `current` and `proposed` values, the source document and a
`quote`. `quoteFound: false`: the quote is not in the document word for word, so
look closely. `linkConfirmed: false`: accepting also links the document.

**`money`**: monthly `totals`, `byCategory` and `byPerson`, with `expenses` and
`income` apart; `withoutAmount`. Includes drafts, like the contracts page.

**`coverage`**: per need one cell per person, or a single one for household needs:

| `status` | |
|---|---|
| `covered` | by an own contract |
| `shared` | by a contract of someone else or for everyone |
| `to-confirm` | only a suggestion or a draft covers it |
| `elsewhere`, `not-needed` | marked by hand |
| `gap` | nothing, although essential or recommended |
| `none` | nothing, but optional |

`missingCandidateIds`: entries of the contract finder that could fill it.
`otherContractIds`: active contracts that cover none of the needs.

**`assignments`**: active contracts whose needs are not confirmed, with the
suggestion. `analysed: false`: not looked at yet.

**`deadlines`**: `cancelBy` and `endsOn` of the next chance to cancel;
`anyTime`: only the notice period counts; `overdue`: the known term is over and
it is not known how it was renewed.

**`analysis`**: status, `pending` documents, cost and failures.
