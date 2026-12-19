import { type ErrorRequestHandler, Router } from 'express';
import { ROLES } from '../../../auth/domain/User.js';
import { requirePermission, requireRole } from '../../../auth/infrastructure/http/authRoutes.js';
import { domainErrorHandler, parsePagination } from '../../../../shared/http/routeHelpers.js';
import { CatalogService } from '../../application/use-cases/CatalogService.js';
import { DomainError } from '../../domain/Product.js';
import type { CatalogRepository } from '../../application/ports/CatalogRepository.js';

// ADAPTADOR DE ENTRADA: transforma solicitudes HTTP en llamadas a CatalogService.
// Express 5 propaga automáticamente las excepciones y promesas rechazadas.
export function createCatalogRouter(repo: CatalogRepository): Router {
  const router = Router();
  const service = new CatalogService(repo);
  const read = requirePermission('catalog:read');
  const categoryWrite = [requireRole(ROLES.ADMINISTRADOR, ROLES.ALMACENERO), read, requirePermission('catalog:categories:write')];
  const write = [requireRole(ROLES.ADMINISTRADOR), requirePermission('catalog:write')];

  router.get('/categories', read, async (_req, res) => {
    res.json(await service.categories());
  });
  router.get('/categories/:id', read, async (req, res) => {
    res.json(await service.getCategory(String(req.params.id)));
  });
  router.post('/categories', ...categoryWrite, async (req, res) => {
    res.status(201).json(await service.createCategory(req.body));
  });
  router.put('/categories/:id', ...categoryWrite, async (req, res) => {
    res.json(await service.updateCategory(String(req.params.id), req.body));
  });
  router.get('/products', read, async (req, res) => {
    const text = (key: string) => String(req.query[key] ?? '');
    res.json(await service.list({
      q: text('q'),
      categoryId: text('categoryId'),
      status: text('status') || 'ACTIVO',
      ...parsePagination(text),
    }));
  });
  router.get('/products/:id', read, async (req, res) => {
    res.json(await service.get(String(req.params.id)));
  });
  router.post('/products', ...write, async (req, res) => {
    res.status(201).json(await service.create(req.body));
  });
  router.put('/products/:id', ...write, async (req, res) => {
    res.json(await service.update(String(req.params.id), req.body));
  });
  router.delete('/products/:id', ...write, async (req, res) => {
    res.json(await service.delete(String(req.params.id)));
  });
  router.patch('/products/:id/status', ...write, async (req, res) => {
    res.json(await service.setStatus(String(req.params.id), req.body?.status));
  });
  return router;
}

export const catalogErrorHandler: ErrorRequestHandler = domainErrorHandler(DomainError);
