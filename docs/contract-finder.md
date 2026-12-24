# Contract finder

Finds contracts that are not in the app yet. It looks at documents the
[matcher](matcher.md) found no contract for, so run the matcher first.

1. **Per document**, Mistral says whether it points to an ongoing contract, and
   if so: provider, subject, payment, reference number.
2. Findings are **grouped** by provider and category into suspected contracts.
3. You create a contract, link the documents to an existing one, or put the
   entry aside. Nothing is created without that.

By default it only looks at documents dated within the last 6 months. **Yearly
contracts only show up with 14 months or more.**

Bank and card statements are recognized and counted. Their bookings are not
looked at yet.

## Configuration

It uses the settings of the matcher, plus:

| Variable | Default | |
|---|---|---|
| `FINDER_MONTHS` | `6` | age limit until a run sets another one |

With `MATCHER_AUTO=true` new documents are analysed automatically, but only
after a first run was started by hand. Data is in `<matcher folder>/finder`.

Mistral gets title, date, correspondent, document type and the first 6,000
characters of each document. It gets no contract data.

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /api/finder/status` | running and last run, age limit, counts, cost, failures |
| `POST /api/finder/runs` | `{ scope?, months?, model? }`; `202`, or `409` if one is active |
| `POST /api/finder/runs/stop` | stop after the current document |
| `GET /api/finder/candidates?status=open` | `{ candidates, count }`, the most relevant first |
| `POST /api/finder/candidates/:id/create` | `{ documentIds, name?, company?, category? }`; draft contract with links, returns `{ contract }` |
| `POST /api/finder/candidates/:id/link` | `{ documentIds, contractId }`; link to an existing contract, returns `{ contract }` |
| `POST /api/finder/candidates/:id/status` | `{ status }`: `dismissed`, `ended` or `open`; returns `{ candidate }` |

`scope` is `new` (default: not analysed yet, or text changed), `failed` or
`outdated` (other model or older version). `months` only applies to `new` and
is kept for later runs. `counts.pending` is what a `new` run would do now.

The candidate format is `Candidate` in `api/src/finder/types.ts`, plus a
`paperlessUrl` per document.

- `activity`: `active` (last document within 18 months), `unclear` (within 36),
  `old`, or `terminated` (the last document is a cancellation)
- `strength`: `weak` is a single document without a clear sign of a contract
- `subjects`: more than one can mean several contracts with one provider. Create
  them one after the other by picking documents; the rest stays in the list.
- `similarContractIds`: contracts with the same company, maybe it is one of them

`dismissed` is for good. `ended` comes back when a newer document arrives. If a
created contract is deleted again, its documents return to the list.

Status codes: `400` invalid input, `404` entry no longer exists, `409` documents
or contract changed, or a contract with that name and company exists, `503` not
configured or data folder not usable.

The log lines start with `[finder]` and contain ids only.
