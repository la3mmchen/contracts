import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { contractService } from '../services/contractService';
import { paperlessService } from '../services/paperlessService';
import { DOCUMENT_LINK_SOURCES, DOCUMENT_ROLES } from '../types/contract';

// Mounted at /api/contracts/:id/documents
export const documentLinkRoutes = Router({ mergeParams: true });

const documentIdSchema = z.coerce.number().int().positive();
const linkBodySchema = z.object({ role: z.enum(DOCUMENT_ROLES) });

export const documentLinksSchema = z
  .array(
    z.object({
      documentId: z.number().int().positive(),
      role: z.enum(DOCUMENT_ROLES),
      source: z.enum(DOCUMENT_LINK_SOURCES),
      linkedAt: z.iso.datetime(),
    })
  )
  .refine((links) => new Set(links.map((link) => link.documentId)).size === links.length, {
    message: 'documentId must be unique',
  });

// GET / - Stored links, enriched with the current Paperless data
documentLinkRoutes.get('/', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const contract = await contractService.getContractById(req.params.id);
    if (!contract) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    const links = await paperlessService.resolveLinks(contract.documents ?? []);
    res.json({ links, count: links.length });
  } catch (error) {
    console.error('Error fetching document links:', error);
    res.status(500).json({ error: 'Failed to fetch document links' });
  }
});

// PUT /:documentId - Link a document, or change the role of an existing link
documentLinkRoutes.put('/:documentId', async (req: Request<{ id: string; documentId: string }>, res: Response) => {
  const documentId = documentIdSchema.safeParse(req.params.documentId);
  const body = linkBodySchema.safeParse(req.body);
  if (!documentId.success) {
    return res.status(400).json({ error: 'documentId must be a positive integer' });
  }
  if (!body.success) {
    return res.status(400).json({ error: `role must be one of: ${DOCUMENT_ROLES.join(', ')}` });
  }

  try {
    const contract = await contractService.getContractById(req.params.id);
    if (!contract) {
      return res.status(404).json({ error: 'Contract not found' });
    }

    // Only new links need the document to exist; the role of a link can be
    // changed while Paperless is down.
    const isLinked = contract.documents?.some((link) => link.documentId === documentId.data);
    if (!isLinked) {
      let found;
      try {
        found = await paperlessService.getDocumentsByIds([documentId.data]);
      } catch {
        return res.status(503).json({ error: 'Paperless is not available' });
      }
      if (found.length === 0) {
        return res.status(404).json({ error: 'Document not found in Paperless' });
      }
    }

    const result = await contractService.linkDocument(req.params.id, documentId.data, body.data.role, 'manual');
    if (!result) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    res.status(result.created ? 201 : 200).json(result.link);
  } catch (error) {
    console.error('Error linking document:', error);
    res.status(500).json({ error: 'Failed to link document' });
  }
});

// DELETE /:documentId - Remove a link (the document in Paperless is untouched)
documentLinkRoutes.delete('/:documentId', async (req: Request<{ id: string; documentId: string }>, res: Response) => {
  const documentId = documentIdSchema.safeParse(req.params.documentId);
  if (!documentId.success) {
    return res.status(400).json({ error: 'documentId must be a positive integer' });
  }
  try {
    const removed = await contractService.unlinkDocument(req.params.id, documentId.data);
    if (!removed) {
      return res.status(404).json({ error: 'Link not found' });
    }
    res.status(204).send();
  } catch (error) {
    console.error('Error removing document link:', error);
    res.status(500).json({ error: 'Failed to remove document link' });
  }
});
