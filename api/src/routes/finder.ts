import { Router } from 'express';
import { z } from 'zod';
import { Finder } from '../finder/finder';
import { Candidate } from '../finder/types';
import { paperlessService } from '../services/paperlessService';
import { contractIdSchema, handle, modelSchema } from './matcher';

const candidateId = z.string().regex(/^[0-9a-f]{16}$/);
const documentIds = z.array(z.number().int().positive()).min(1).max(1000);
const text = z.string().trim().max(200).optional();
const listSchema = z.object({ status: z.enum(['open', 'dismissed', 'ended']).default('open') });
const runSchema = z.object({
  scope: z.enum(['new', 'failed', 'outdated']).default('new'),
  months: z.number().int().min(1).max(1200).optional(),
  model: modelSchema.optional(),
});
const createSchema = z.object({ documentIds, name: text, company: text, category: text });
const linkSchema = z.object({ documentIds, contractId: contractIdSchema });
const decideSchema = z.object({ status: z.enum(['open', 'dismissed', 'ended']) });

const withUrls = (candidate: Candidate) => ({
  ...candidate,
  documents: candidate.documents.map((doc) => ({ ...doc, paperlessUrl: paperlessService.documentUrls(doc.documentId).paperlessUrl })),
});

export function createFinderRoutes(finder: Finder): Router {
  const routes = Router();

  routes.get('/status', handle(async (_req, res) => {
    res.json(await finder.status());
  }));

  routes.post('/runs', handle(async (req, res) => {
    res.status(202).json(await finder.start(runSchema.parse(req.body ?? {})));
  }));

  routes.post('/runs/stop', handle(async (_req, res) => {
    await finder.stop();
    res.json(await finder.status());
  }));

  routes.get('/candidates', handle(async (req, res) => {
    const candidates = (await finder.list(listSchema.parse(req.query).status)).map(withUrls);
    res.json({ candidates, count: candidates.length });
  }));

  routes.post('/candidates/:id/create', handle(async (req, res) => {
    res.status(201).json({ contract: await finder.createContract(candidateId.parse(req.params.id), createSchema.parse(req.body)) });
  }));

  routes.post('/candidates/:id/link', handle(async (req, res) => {
    const body = linkSchema.parse(req.body);
    res.json({ contract: await finder.linkToContract(candidateId.parse(req.params.id), body.contractId, body.documentIds) });
  }));

  routes.post('/candidates/:id/status', handle(async (req, res) => {
    const { status } = decideSchema.parse(req.body);
    res.json({ candidate: withUrls(await finder.decide(candidateId.parse(req.params.id), status)) });
  }));

  return routes;
}
