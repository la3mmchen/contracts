# Document links and review inbox

Contracts owns the links, Paperless-ngx owns the documents. A document can be
linked to several contracts.

## Document links (implemented)

Stored on the contract as `documents`:

```ts
interface DocumentLink {
  documentId: number; // Paperless document id
  role: 'contract' | 'invoice' | 'price-change' | 'cancellation' | 'other';
  source: 'manual' | 'rule' | 'ai';
  linkedAt: string; // ISO 8601
}
```

`:id` is the contract's internal `id` (UUID), not `contractId`.

### `GET /api/contracts/:id/documents`

```json
{
  "links": [
    {
      "documentId": 101,
      "role": "invoice",
      "source": "manual",
      "linkedAt": "2026-01-15T10:00:00.000Z",
      "state": "ok",
      "document": {
        "id": 101,
        "title": "Invoice January",
        "created": "2026-01-10",
        "correspondent": "Example Energy",
        "documentType": "Invoice",
        "paperlessUrl": "https://paperless.example.com/documents/101/details",
        "downloadUrl": "http://paperless:8000/api/documents/101/download/"
      }
    }
  ],
  "count": 1
}
```

| `state` | Meaning | `document` |
|---|---|---|
| `ok` | exists in Paperless | set |
| `missing` | deleted in Paperless, or not visible to the API token | `null` |
| `unknown` | Paperless not configured or unreachable | `null` |

### `PUT /api/contracts/:id/documents/:documentId`

Body: `{ "role": "invoice" }`. Creates the link (`201`) or changes its role
(`200`), and returns the `DocumentLink`. `source` is always `manual` here.

Errors: `400` invalid id or role, `404` contract or document not found, `503`
Paperless not available (new links only).

### `DELETE /api/contracts/:id/documents/:documentId`

`204`, or `404` if there is no such link. The document itself is untouched.

### Behaviour to know

- `PUT /api/contracts/:id` ignores `documents`, so saving an old form can't
  overwrite links.
- `POST /api/contracts` accepts `documents`, for restoring backups.
- Link changes don't touch the contract's `updatedAt`.
- `GET /api/paperless/discover/:id` leaves out documents that are already linked.
- `GET /api/paperless/documents/:id` still returns the live tag/correspondent
  matches. They are not stored links.

## Review inbox

Suggestions come from the [matcher](matcher.md).

```ts
interface Suggestion {
  id: string; // new for every result: an old id returns 404 after reprocessing
  documentId: number;
  document: ContractDocument; // as seen when it was matched
  kind: 'link' | 'new-contract' | 'unrelated';
  contractId?: string; // internal id (UUID), for kind 'link'
  role?: DocumentRole;
  source: 'rule' | 'ai'; // rule: number found and the AI agrees
  confidence: number; // claimed by the model, not reliable; don't sort or filter by it
  reason: string;
  check?: 'number-and-ai-disagree' | 'two-contracts-possible' | 'differs-from-link';
  alternativeContractId?: string; // the other candidate, if there is one
  proposedFields?: Partial<Contract>; // so far only for 'new-contract': name, company
  status: 'open' | 'accepted' | 'rejected' | 'unrelated';
  createdAt: string;
}
```

| Endpoint | Purpose |
|---|---|
| `GET /api/suggestions?status=open` | `{ suggestions, count }`; `count` feeds the menu counter |
| `POST /api/suggestions/:id/accept` | apply it; returns `{ suggestion, contract }` |
| `POST /api/suggestions/:id/reject` | returns `{ suggestion }`; this contract is not suggested again for the document |
| `POST /api/suggestions/:id/reopen` | undo a reject; returns `{ suggestion }` |
| `POST /api/suggestions/accept` | `{ ids }` (up to 500); returns `{ accepted: [id], skipped: [{ id, reason }] }` |

**Accept** body, all optional: `contractId` and `role` correct the suggestion,
`fields` lists the names from `proposedFields` to apply.

- `link` changes nothing but the link, unless `fields` is given.
- `new-contract` creates a draft from the proposed fields. With a `contractId`
  it never creates a contract, only links the document to the existing one.
- `unrelated` only closes the suggestion.

**Bulk accept** only takes unflagged links. Anything with `check`, and every
`new-contract`, is skipped and has to be decided one by one.

**`differs-from-link`**: the document is already linked, but the matcher now
says something else. The existing link stays. Accepting adds the suggested link;
remove the old one separately if it was wrong.

Status codes: `400` invalid input, `404` unknown or replaced suggestion, `409`
not `open` (or not `rejected` for reopen), or the contract no longer exists,
`503` matcher data folder not usable. To undo an accept, remove the link.

Documents matched as "unrelated" are not in the inbox. List them with
`?status=unrelated`.
