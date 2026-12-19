import {Router,type ErrorRequestHandler} from 'express';
import {ROLES} from '../../auth/domain/User.js';
import {currentAuthUser,requirePermission,requireRole} from '../../auth/infrastructure/http/authRoutes.js';
import {domainErrorHandler} from '../../../shared/http/routeHelpers.js';
import {InventoryError} from '../domain/InventoryMovement.js';
import type {InventoryControlService} from '../application/InventoryControlService.js';

export function createInventoryControlRouter(service:()=>InventoryControlService){
  const router=Router(),roles=requireRole(ROLES.ADMINISTRADOR,ROLES.ALMACENERO);
  const read=[roles,requirePermission('inventory:read')];
  const write=[...read,requirePermission('inventory:write')];
  router.get('/workspace/inventory/movements/catalog',...write,async(req,res)=>
    res.set('Cache-Control','no-store').json(await service().catalog(currentAuthUser(res),typeof req.query.q==='string'?req.query.q:'')));
  router.get('/workspace/inventory/:productId/control',...read,async(req,res)=>
    res.set('Cache-Control','no-store').json(await service().detail(currentAuthUser(res),String(req.params.productId),typeof req.query.before==='string'?req.query.before:undefined)));
  router.post('/workspace/inventory/movements/preview',...write,async(req,res)=>
    res.set('Cache-Control','no-store').json(await service().preview(currentAuthUser(res),req.body)));
  router.post('/workspace/inventory/movements',...write,async(req,res)=>
    res.status(201).json(await service().apply(currentAuthUser(res),req.body)));
  return router;
}
export const inventoryControlErrorHandler:ErrorRequestHandler=domainErrorHandler(InventoryError);
