import { Router,type Request,type Response } from 'express';
import { ROLES,type AuthUser } from '../../auth/domain/User.js';
import { requireRole } from '../../auth/infrastructure/http/authRoutes.js';
import { OrganizationService,type OrganizationRepository } from '../application/OrganizationService.js';
export function createOrganizationRouter(getRepo:()=>OrganizationRepository){
  const router=Router();const admin=requireRole(ROLES.ADMINISTRADOR);
  const actor=(res:Response)=>res.locals.user as AuthUser;
  const service=()=>new OrganizationService(getRepo());
  router.get('/workspace/business',async(_req,res)=>{res.set('Cache-Control','no-store').json(await service().business(actor(res)))});
  router.put('/admin/business',admin,async(req,res)=>{res.json(await service().updateBusiness(actor(res),req.body))});
  router.get('/admin/branches',admin,async(_req,res)=>{res.json(await service().branches(actor(res)))});
  router.get('/admin/geography',admin,async(_req,res)=>{res.json(await service().geography(actor(res)))});
  router.post('/admin/branches',admin,async(req,res)=>{res.status(201).json(await service().saveBranch(actor(res),null,req.body))});
  router.put('/admin/branches/:id',admin,async(req:Request,res)=>{res.json(await service().saveBranch(actor(res),String(req.params.id),req.body))});
  router.delete('/admin/branches/:id',admin,async(req,res)=>{res.json(await service().deleteBranch(actor(res),String(req.params.id)))});
  router.patch('/admin/branches/:id/status',admin,async(req,res)=>{res.json(await service().setBranchStatus(actor(res),String(req.params.id),req.body))});
  return router;
}
