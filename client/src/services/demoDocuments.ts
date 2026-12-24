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

export const demoSuggestions: Suggestion[] = [
  {
    id: 'demo-s1',
    documentId: 1401,
    document: doc(1401, 'Notice: your membership fee from January', '2026-12-10', 'Fitness First International', 'Letter'),
    kind: 'link',
    contractId: 'demo-gym',
    role: 'price-change',
    source: 'ai',
    confidence: 0.92,
    reason: 'The sender matches the contract, and the letter announces a new monthly fee and a renewed term.',
    proposedFields: { amount: 94.99, endDate: '2027-12-31' },
    status: 'open',
    createdAt: '2026-12-11T05:00:00.000Z',
  },
  {
    id: 'demo-s2',
    documentId: 1402,
    document: doc(1402, 'Internet invoice December', '2026-12-03', 'Deutsche Telekom AG', 'Invoice'),
    kind: 'link',
    contractId: 'demo-internet',
    role: 'invoice',
    source: 'rule',
    confidence: 0.99,
    reason: 'Same correspondent as the contract, and the amount matches 59.99 EUR.',
    status: 'open',
    createdAt: '2026-12-04T05:00:00.000Z',
  },
  {
    id: 'demo-s3',
    documentId: 1403,
    document: doc(1403, 'Welcome to your bicycle insurance', '2026-12-08', 'Example Insurance', 'Policy'),
    kind: 'new-contract',
    role: 'contract',
    source: 'ai',
    confidence: 0.84,
    reason: 'A policy document with a start date and a yearly premium. No existing contract has this sender.',
    proposedFields: {
      contractId: 'BIKE-2026-001',
      name: 'Bicycle insurance',
      company: 'Example Insurance',
      reference: 'EX-000123',
      startDate: '2026-12-15',
      endDate: '2027-12-14',
      amount: 79,
      currency: 'EUR',
      frequency: 'yearly',
      category: 'insurance',
    },
    status: 'open',
    createdAt: '2026-12-09T05:00:00.000Z',
  },
  {
    id: 'demo-s4',
    documentId: 1404,
    document: doc(1404, 'Your family plan has been cancelled', '2026-12-15', 'Spotify Technology S.A.', 'Letter'),
    kind: 'link',
    contractId: 'demo-spotify',
    role: 'cancellation',
    source: 'ai',
    confidence: 0.58,
    reason: 'The letter mentions a family plan ending on 31 January, but gives no customer number.',
    proposedFields: { status: 'cancelled', endDate: '2027-01-31' },
    status: 'open',
    createdAt: '2026-12-16T05:00:00.000Z',
  },
  {
    id: 'demo-s5',
    documentId: 1405,
    document: doc(1405, 'Receipt: garden chairs', '2026-12-05', 'Example Furniture', 'Receipt'),
    kind: 'unrelated',
    source: 'ai',
    confidence: 0.95,
    reason: 'A one-off purchase without a term or a recurring payment.',
    status: 'open',
    createdAt: '2026-12-06T05:00:00.000Z',
  },
];
