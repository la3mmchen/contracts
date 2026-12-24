# Matcher

Finds the contract a Paperless document belongs to and puts the result into the
[review inbox](document-links.md#review-inbox). It never changes Paperless, and
never changes a contract or link without someone accepting it.

1. Look for a contract, customer or policy number of exactly one contract.
2. Ask Mistral.
3. If the two disagree, or two contracts are possible, flag the result.

## Configuration

| Variable | Default | |
|---|---|---|
| `MISTRAL_API_KEY` | | without it the matcher is off |
| `MISTRAL_MODEL` | `mistral-small-latest` | |
| `LANGUAGE` | `en` | `de`: new reasons and the built-in needs of the [overview](overview.md) are in German. Existing reasons stay as they are. |
| `MATCHER_AUTO` | `false` | `true`: match new documents automatically |
| `MATCHER_INTERVAL_MINUTES` | `60` | |
| `MATCHER_REQUIRED_TAG` | | only documents with this Paperless tag, e.g. one set when tagging is done |
| `MATCHER_DATA_DIR` | `<CONTRACTS_DATA_DIR>/matcher` | must be writable by the container user (uid 1001) |

It also needs `PAPERLESS_URL` and `PAPERLESS_API_TOKEN`.

## What is sent to Mistral

- Per document: title, date, correspondent, document type, first 6,000 characters
- For all contracts: name, company, category, reference, person, status, start
  and end date

Amounts, notes and contact details of contracts are not sent.

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /api/matcher/status` | configuration, running and last run, counts, cost, failures |
| `POST /api/matcher/runs` | start a run in the background (`202`, or `409` if one is active) |
| `POST /api/matcher/runs/stop` | stop after the current document |
| `POST /api/matcher/import-tags` | turn contract tags into links; `{ "dryRun": true }` is the default |
| `GET /api/matcher/documents/:documentId` | result and history of one document |

A run is `{ "scope": "...", "model": "..." }`; `model` is optional:

| `scope` | Documents |
|---|---|
| `new` | what an automatic run does, see below |
| `backlog` | everything without a result and without a link |
| `failed` | failed ones |
| `outdated` | results from another model or an older matcher version |
| `contract` | matched or linked to `contractId` |
| `document` | `documentId` |

Documents that existed before `MATCHER_AUTO` was first switched on are only
processed by `backlog`. An automatic run takes:

- documents added since then
- documents whose text changed
- failed ones, up to 5 attempts
- "unrelated" ones that mention the company of a contract added later

Reprocessing never removes or changes a confirmed link. A `backlog` or
`outdated` run continues after a restart. A run stops by itself if Mistral
refuses the key, or after 5 failures in a row.

The cost is an estimate from list prices built into the code.

## Log

Lines start with `[matcher]` and contain ids only, no titles, names or text.
