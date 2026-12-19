import {Router,type ErrorRequestHandler,type RequestHandler} from 'express';
import {ROLES} from '../../../auth/domain/User.js';
import {currentAuthUser,requirePermission,requireRole} from '../../../auth/infrastructure/http/authRoutes.js';
import {domainErrorHandler,parsePagination} from '../../../../shared/http/routeHelpers.js';
import type {SupplierService} from '../../application/use-cases/SupplierService.js';
import {SupplierError} from '../../domain/Supplier.js';

export function createSupplierRouter(getService:()=>SupplierService) {
  const router=Router();
  const singleBusiness:RequestHandler=async(_req,res,next)=>{
    await getService().assertScope(currentAuthUser(res).branchId);
    next();
  };
  const guard=[requireRole(ROLES.ALMACENERO,ROLES.ADMINISTRADOR),requirePermission('procurement:manage'),singleBusiness];
  router.get('/suppliers',...guard,async(req,res)=>{
    const text=(key:string)=>typeof req.query[key]==='string'?req.query[key] as string:'';
    res.set('Cache-Control','no-store').json(await getService().list({q:text('q'),...parsePagination(text)}));
  });
  router.get('/suppliers/:id',...guard,async(req,res)=>{
    res.set('Cache-Control','no-store').json(await getService().get(String(req.params.id)));
  });
  router.post('/suppliers',...guard,async(req,res)=>{
    res.status(201).json(await getService().create(req.body));
  });
  router.put('/suppliers/:id',...guard,async(req,res)=>{
    res.json(await getService().update(String(req.params.id),req.body));
  });
  return router;
}

export const supplierErrorHandler:ErrorRequestHandler=domainErrorHandler(SupplierError);
