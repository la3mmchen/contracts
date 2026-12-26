import { Router } from 'express';
import { z } from 'zod';
import { AttentionItem } from '../overview/overview';
import { Overview } from '../overview/service';
import { PERSON_TYPES, Proposal } from '../overview/types';
import { paperlessService } from '../services/paperlessService';
import { Contract, DIRECTIONS, NOTICE_TARGETS, NOTICE_UNITS } from '../types/contract';
import { contractIdSchema, handle, modelSchema } from './matcher';

const id = z.string().regex(/^[0-9a-f]{16}$/);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/);
const name = z.string().trim().min(1).max(100);
const isUnique = (values: string[]) => new Set(values.map((value) => value.toLowerCase())).size === values.length;

const runSchema = z.object({ scope: z.enum(['new', 'failed', 'outdated']).default('new'), model: modelSchema.optional() });
const acceptSchema = z
  .strictObject({
    amount: z.number().positive().max(1e9),
    currency: z.string().regex(/^[A-Z]{3}$/),
    frequency: z.enum(['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly']),
    endDate: z.iso.date(),
    status: z.enum(['cancelled', 'terminated', 'closed', 'expired']),
    terms: z.strictObject({
      termEnd: z.iso.date().optional(),
      noticeValue: z.number().int().min(0).max(400).optional(),
      noticeUnit: z.enum(NOTICE_UNITS).optional(),
      noticeTo: z.enum(NOTICE_TARGETS).optional(),
      renewalMonths: z.number().int().min(0).max(400).optional(),
    }),
  })
  .partial();
const classifySchema = z.object({
  items: z.array(z.object({
    contractId: contractIdSchema,
    needs: z.array(slug).max(20),
    coveredPersons: z.array(name).max(30).optional(),
    direction: z.enum(DIRECTIONS).optional(),
  })).min(1).max(500),
});
const markSchema = z.object({ needId: slug, person: name.nullable(), mark: z.enum(['not-needed', 'elsewhere']).nullable() });
const settingsSchema = z.object({
  needs: z.array(z.object({
    id: slug, label: name, group: name,
    scope: z.enum(['person', 'household']),
    importance: z.enum(['essential', 'recommended', 'optional']),
    hint: z.string().trim().max(200).optional(),
  })).min(1).max(100).refine((needs) => isUnique(needs.map((need) => need.id)), 'Need ids must be unique').nullable().optional(),
  people: z.array(z.object({ name, shared: z.boolean(), type: z.enum(PERSON_TYPES).optional() })).max(30)
    .refine((people) => isUnique(people.map((person) => person.name)), 'Names must be unique').optional(),
});

const urlOf = (documentId: number) => paperlessService.documentUrls(documentId).paperlessUrl;
const withUrl = (proposal: Proposal) => ({ ...proposal, paperlessUrl: urlOf(proposal.documentId) });
const toItem = (item: AttentionItem) => ({
  ...item,
  ...(item.documentId && { paperlessUrl: urlOf(item.documentId) }),
  ...(item.proposal && { proposal: withUrl(item.proposal) }),
});

export function createOverviewRoutes(overview: Overview): Router {
  const routes = Router();
  const respond = async () => {
    const { proposals: _proposals, ...result } = await overview.get(); // they are part of the attention list
    return { ...result, attention: result.attention.map(toItem), dismissed: result.dismissed.map(toItem) };
  };

  routes.get('/', handle(async (_req, res) => {
    res.json(await respond());
  }));

  routes.post('/runs', handle(async (req, res) => {
    res.status(202).json(await overview.start(runSchema.parse(req.body ?? {})));
  }));

  routes.post('/runs/stop', handle(async (_req, res) => {
    await overview.stop();
    res.json(await respond());
  }));

  routes.post('/proposals/:id/accept', handle(async (req, res) => {
    const corrected = acceptSchema.parse(req.body ?? {}) as Partial<Contract>;
    res.json({ contract: await overview.accept(id.parse(req.params.id), corrected) });
  }));

  routes.post('/proposals/:id/reject', handle(async (req, res) => {
    await overview.reject(id.parse(req.params.id));
    res.status(204).end();
  }));

  routes.post('/attention/:id/dismiss', handle(async (req, res) => {
    const { dismissed } = z.object({ dismissed: z.boolean().default(true) }).parse(req.body ?? {});
    await overview.dismiss(id.parse(req.params.id), dismissed);
    res.status(204).end();
  }));

  routes.post('/classify', handle(async (req, res) => {
    res.json(await overview.classify(classifySchema.parse(req.body).items));
  }));

  routes.post('/marks', handle(async (req, res) => {
    const { needId, person, mark } = markSchema.parse(req.body);
    await overview.mark(needId, person, mark);
    res.status(204).end();
  }));

  routes.put('/settings', handle(async (req, res) => {
    await overview.configure(settingsSchema.parse(req.body));
    res.json(await respond());
  }));

  return routes;
}
