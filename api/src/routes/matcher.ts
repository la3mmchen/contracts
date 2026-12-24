import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { Matcher, MatcherError } from '../matcher/matcher';
import { MatchRecord, RUN_SCOPES } from '../matcher/types';
import { paperlessService } from '../services/paperlessService';
import { DOCUMENT_ROLES } from '../types/contract';

const suggestionId = z.uuid();
const documentId = z.coerce.number().int().positive();
export const contractIdSchema = z.string().min(1).max(200); // contractService checks the format

export const modelSchema = z.string().regex(/^(mistral|ministral|magistral)-[a-z0-9.-]{1,60}$/);

const acceptSchema = z.object({
  contractId: contractIdSchema.optional(),
  role: z.enum(DOCUMENT_ROLES).optional(),
  fields: z.array(z.string()).max(50).optional(),
});
const acceptManySchema = z.object({ ids: z.array(suggestionId).min(1).max(500) });
const listSchema = z.object({ status: z.enum(['open', 'accepted', 'rejected', 'unrelated']).default('open') });
const importSchema = z.object({ dryRun: z.boolean().default(true) });
const runSchema = z
  .object({
    scope: z.enum(RUN_SCOPES),
    documentId: z.number().int().positive().optional(),
    contractId: contractIdSchema.optional(),
    model: modelSchema.optional(),
  })
  .refine((run) => run.scope !== 'document' || run.documentId !== undefined, 'documentId is required')
  .refine((run) => run.scope !== 'contract' || run.contractId !== undefined, 'contractId is required');

type Handler = (req: Request<{ id: string }>, res: Response) => Promise<unknown>;

export const handle = (fn: Handler) => async (req: Request<{ id: string }>, res: Response, _next: NextFunction) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error instanceof MatcherError) return void res.status(error.status).json({ error: error.message });
    if (error instanceof z.ZodError) {
      return void res.status(400).json({ error: error.issues.map((issue) => issue.message).join(', ') });
    }
    console.error('Matcher request failed:', error instanceof Error ? error.message : error);
    res.status(500).json({ error: 'Matcher request failed' });
  }
};

const toSuggestion = (record: MatchRecord) => ({
  id: record.suggestionId!,
  documentId: record.documentId,
  document: { id: record.documentId, ...record.document, ...paperlessService.documentUrls(record.documentId) },
  ...record.result!,
  proposedFields: record.proposedFields,
  status: record.status!,
  createdAt: record.matchedAt!,
});

export function createSuggestionRoutes(matcher: Matcher): Router {
  const routes = Router();

  routes.get('/', handle(async (req, res) => {
    const { status } = listSchema.parse(req.query);
    const suggestions = (await matcher.list(status)).map(toSuggestion);
    res.json({ suggestions, count: suggestions.length });
  }));

  routes.post('/accept', handle(async (req, res) => {
    res.json(await matcher.acceptMany(acceptManySchema.parse(req.body).ids));
  }));

  routes.post('/:id/accept', handle(async (req, res) => {
    const options = acceptSchema.parse(req.body ?? {});
    const { record, contract } = await matcher.accept(suggestionId.parse(req.params.id), options);
    res.json({ suggestion: toSuggestion(record), contract });
  }));

  routes.post('/:id/reject', handle(async (req, res) => {
    res.json({ suggestion: toSuggestion(await matcher.reject(suggestionId.parse(req.params.id))) });
  }));

  routes.post('/:id/reopen', handle(async (req, res) => {
    res.json({ suggestion: toSuggestion(await matcher.reopen(suggestionId.parse(req.params.id))) });
  }));

  return routes;
}

export function createMatcherRoutes(matcher: Matcher): Router {
  const routes = Router();

  routes.get('/status', handle(async (_req, res) => {
    res.json(await matcher.status());
  }));

  routes.post('/runs', handle(async (req, res) => {
    res.status(202).json(await matcher.start(runSchema.parse(req.body)));
  }));

  routes.post('/runs/stop', handle(async (_req, res) => {
    await matcher.stop();
    res.json(await matcher.status());
  }));

  routes.post('/import-tags', handle(async (req, res) => {
    res.json(await matcher.importTags(importSchema.parse(req.body ?? {}).dryRun));
  }));

  routes.get('/documents/:id', handle(async (req, res) => {
    res.json(await matcher.getRecord(documentId.parse(req.params.id)));
  }));

  return routes;
}
