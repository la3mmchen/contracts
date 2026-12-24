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

## Review inbox (planned, not implemented)

```ts
interface Suggestion {
  id: string;
  documentId: number;
  document: ContractDocument | null; // same shape as above
  kind: 'link' | 'new-contract' | 'unrelated';
  contractId?: string; // internal id (UUID), for kind 'link'
  role?: DocumentRole;
  source: 'rule' | 'ai';
  confidence: number; // 0..1
  reason: string;
  proposedFields?: Partial<Contract>;
  status: 'open' | 'accepted' | 'rejected';
  createdAt: string;
}
```

| Endpoint | Purpose |
|---|---|
| `GET /api/suggestions?status=open` | `{ "suggestions": [], "count": 0 }`, `count` feeds the menu counter |
| `POST /api/suggestions/:id/accept` | apply it; returns `{ suggestion, contract }` |
| `POST /api/suggestions/:id/reject` | the same match is not suggested again, unless reopened |
| `POST /api/suggestions/:id/reopen` | undo a reject, back to `open`; returns `{ suggestion }` |

Accept body, all optional: `contractId` and `role` correct the suggestion,
`fields` lists the names from `proposedFields` to apply. Without `fields`, a
`link` changes nothing but the link, and `new-contract` creates a draft from all
proposed fields. `unrelated` only closes the suggestion.

`new-contract` with a `contractId` never creates a contract: it links the
document to that existing one. The UI uses this after saving its own form.

Only `open` suggestions can be accepted or rejected, and only `rejected` ones
can be reopened; anything else returns `409`. To undo an accept, remove the link.
