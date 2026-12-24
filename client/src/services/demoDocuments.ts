import type { DocumentLink } from '@/types/contract';
import type { PaperlessDocument } from './paperlessApi';
import type { Suggestion } from './reviewService';

// Invented documents and suggestions. Used in demo mode only.
const doc = (id: number, title: string, created: string, correspondent: string, documentType: string): PaperlessDocument => ({
  id,
  title,
  created,
  correspondent,
  documentType,
  paperlessUrl: '#demo',
  downloadUrl: '#demo',
});

/** What "Find related documents" returns, per contract. */
export const demoDiscovery: Record<string, PaperlessDocument[]> = {
  'demo-netflix': [doc(1101, 'Streaming invoice November', '2026-11-02', 'Netflix, Inc.', 'Invoice')],
  'demo-gym': [
    doc(1201, 'Membership agreement (signed)', '2024-01-01', 'Fitness First International', 'Contract'),
    doc(1202, 'Studio opening hours over the holidays', '2026-12-01', 'Fitness First International', 'Letter'),
  ],
  'demo-internet': [doc(1301, 'Router return label', '2024-01-08', 'Deutsche Telekom AG', 'Other')],
};

export interface DemoLink extends DocumentLink {
  document: PaperlessDocument | null;
  state: 'ok' | 'missing' | 'unknown';
}

/** Stored links the demo starts with; one of each state. */
export const demoLinks: Record<string, DemoLink[]> = {
  'demo-internet': [
    {
      documentId: 1311,
      role: 'contract',
      source: 'manual',
      linkedAt: '2024-01-02T09:00:00.000Z',
      state: 'ok',
      document: doc(1311, 'Fiber order confirmation', '2024-01-01', 'Deutsche Telekom AG', 'Contract'),
    },
    {
      documentId: 1312,
      role: 'invoice',
      source: 'rule',
      linkedAt: '2026-11-05T06:00:00.000Z',
      state: 'ok',
      document: doc(1312, 'Internet invoice October', '2026-11-03', 'Deutsche Telekom AG', 'Invoice'),
    },
    { documentId: 1313, role: 'other', source: 'manual', linkedAt: '2024-05-12T09:00:00.000Z', state: 'missing', document: null },
    { documentId: 1314, role: 'invoice', source: 'ai', linkedAt: '2026-12-04T06:00:00.000Z', state: 'unknown', document: null },
  ],
};

export const upsertDemoLink = (contractId: string, link: DemoLink) => {
  const others = (demoLinks[contractId] ?? []).filter((l) => l.documentId !== link.documentId);
  demoLinks[contractId] = [...others, link];
};

type DemoMatch = Pick<Suggestion, 'kind' | 'source' | 'reason'> &
  Partial<Pick<Suggestion, 'contractId' | 'role' | 'check' | 'alternativeContractId' | 'proposedFields' | 'status'>>;

const suggest = (document: PaperlessDocument, createdAt: string, match: DemoMatch): Suggestion => ({
  id: `demo-s${document.id}`,
  documentId: document.id,
  document,
  confidence: 1,
  status: 'open',
  createdAt,
  ...match,
});

const telekom = (id: number, title: string, created: string) => doc(id, title, created, 'Deutsche Telekom AG', 'Invoice');
const internetInvoice = (id: number, month: string, created: string, source: Suggestion['source']) =>
  suggest(telekom(id, `Internet invoice ${month}`, created), `${created}T05:00:00.000Z`, {
    kind: 'link',
    contractId: 'demo-internet',
    role: 'invoice',
    source,
    reason: source === 'rule' ? 'Number found. Monthly invoice for the fiber line.' : 'Monthly invoice from the same company.',
  });

export const demoSuggestions: Suggestion[] = [
  suggest(doc(1404, 'Your family plan has been cancelled', '2026-12-15', 'Spotify Technology S.A.', 'Letter'), '2026-12-16T05:00:00.000Z', {
    kind: 'link',
    contractId: 'demo-spotify',
    alternativeContractId: 'demo-netflix',
    role: 'cancellation',
    source: 'ai',
    check: 'two-contracts-possible',
    reason: 'The letter mentions a family plan ending on 31 January, but gives no customer number.',
  }),
  suggest(doc(1406, 'Adjustment of your monthly fee', '2026-12-12', 'Example Payments', 'Letter'), '2026-12-13T05:00:00.000Z', {
    kind: 'link',
    contractId: 'demo-gym',
    alternativeContractId: 'demo-internet',
    role: 'price-change',
    source: 'rule',
    check: 'number-and-ai-disagree',
    reason: 'Membership number found, but the AI says another contract: the letter is about a fiber line.',
  }),
  suggest(telekom(1312, 'Internet invoice October', '2026-11-03'), '2026-12-11T05:00:00.000Z', {
    kind: 'unrelated',
    source: 'ai',
    check: 'differs-from-link',
    reason: 'Reads like a one-off installation bill.',
  }),
  internetInvoice(1402, 'December', '2026-12-03', 'rule'),
  internetInvoice(1407, 'September', '2026-09-03', 'rule'),
  internetInvoice(1408, 'August', '2026-08-03', 'rule'),
  internetInvoice(1409, 'July', '2026-07-03', 'ai'),
  suggest(telekom(1410, 'Mobile phone invoice July', '2026-07-05'), '2026-07-06T05:00:00.000Z', {
    kind: 'link',
    contractId: 'demo-internet',
    role: 'invoice',
    source: 'ai',
    reason: 'Invoice from the same company.',
  }),
  suggest(
    doc(1401, 'Notice: your membership fee from January', '2026-12-10', 'Fitness First International', 'Letter'),
    '2026-12-11T05:00:00.000Z',
    {
      kind: 'link',
      contractId: 'demo-gym',
      role: 'price-change',
      source: 'ai',
      reason: 'The sender matches the contract, and the letter announces a new monthly fee.',
    },
  ),
  suggest(doc(1403, 'Welcome to your bicycle insurance', '2026-12-08', 'Example Insurance', 'Policy'), '2026-12-09T05:00:00.000Z', {
    kind: 'new-contract',
    source: 'ai',
    reason: 'A policy with a start date and a yearly premium. No existing contract has this sender.',
    proposedFields: { name: 'Welcome to your bicycle insurance', company: 'Example Insurance' },
  }),
  suggest(doc(1405, 'Receipt: garden chairs', '2026-12-05', 'Example Furniture', 'Receipt'), '2026-12-06T05:00:00.000Z', {
    kind: 'unrelated',
    status: 'unrelated',
    source: 'ai',
    reason: 'A one-off purchase without a term or a recurring payment.',
  }),
];

/** Not matched yet; a demo backlog run turns them into suggestions one by one. */
export const demoBacklog: Suggestion[] = [
  internetInvoice(1421, 'June', '2026-06-03', 'rule'),
  internetInvoice(1422, 'May', '2026-05-03', 'rule'),
  internetInvoice(1423, 'April', '2026-04-03', 'ai'),
  suggest(doc(1424, 'Streaming invoice October', '2026-10-02', 'Netflix, Inc.', 'Invoice'), '2026-10-03T05:00:00.000Z', {
    kind: 'link',
    contractId: 'demo-netflix',
    role: 'invoice',
    source: 'ai',
    reason: 'Monthly invoice for the streaming plan.',
  }),
  suggest(doc(1425, 'Receipt: desk lamp', '2026-10-09', 'Example Furniture', 'Receipt'), '2026-10-10T05:00:00.000Z', {
    kind: 'unrelated',
    status: 'unrelated',
    source: 'ai',
    reason: 'A one-off purchase.',
  }),
];

/** Could not be matched; a demo retry succeeds. */
export const demoFailed: Suggestion[] = [
  suggest(doc(1431, 'Studio membership card', '2026-11-20', 'Fitness First International', 'Letter'), '2026-11-21T05:00:00.000Z', {
    kind: 'link',
    contractId: 'demo-gym',
    role: 'other',
    source: 'ai',
    reason: 'Names the membership of the contract.',
  }),
];
