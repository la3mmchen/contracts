# Matcher dry run

Tries the document matcher on a sample and writes a report. It only reads from
Paperless and contracts, and changes nothing in either.

## Setup

Create an env file **outside the repo** and make it private (`chmod 600`):

```bash
PAPERLESS_URL=https://paperless.example.com
PAPERLESS_API_TOKEN=
CONTRACTS_API_URL=https://contracts.example.com/api
CONTRACTS_API_TOKEN=
MISTRAL_API_KEY=
# optional
# MISTRAL_MODEL=mistral-small-latest
```

## Run

```bash
cd api
npm run match:dry-run -- --env ~/.config/contracts-dry-run.env --limit 5
```

| Option | Default | |
|---|---|---|
| `--limit` | 100 | number of documents |
| `--seed` | 1 | same seed, same documents; change it for a new sample |
| `--out` | temp folder | path of the report |

## How it works

1. **Numbers:** if a contract, customer or policy number of exactly one contract
   is in the text, that contract is the match. Nothing goes to Mistral.
2. **Mistral** decides the rest.

Up to half of the sample are documents that carry a contract's Paperless tag.
The tag is the expected answer and is not shown to the matcher. If tags were set
automatically, check a few first: wrong tags make the result look worse.

The terminal shows numbers only. The HTML report lists every document for
checking by hand. It contains personal data, so delete it afterwards.

## What is sent to Mistral

- Per document: title, date, correspondent, document type, first 6,000 characters
- For all contracts: name, company, category, reference, person, status

Amounts, notes and contact details of contracts are not sent.
