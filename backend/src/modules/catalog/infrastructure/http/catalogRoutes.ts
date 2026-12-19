import {Router,type Request,type Response,type NextFunction} from 'express';
import {ROLES} from '../../../auth/domain/User.js';
import {requireRole} from '../../../auth/infrastructure/http/authRoutes.js';
import {CatalogService} from '../../application/use-cases/CatalogService.js';
import {DomainError} from '../../domain/Product.js';
import type {CatalogRepository} from '../../application/ports/CatalogRepository.js';
// ADAPTADOR DE ENTRADA: transforma solicitudes HTTP en llamadas a CatalogService.
// El controlador depende del contrato CatalogRepository, no de Prisma directamente.
export function createCatalogRouter(repo:CatalogRepository){const router=Router();const service=new CatalogService(repo);
 const asyncRoute=(fn:(req:Request,res:Response)=>Promise<void>)=>(req:Request,res:Response,next:NextFunction)=>{Promise.resolve(fn(req,res)).catch(next)};
 const adminOnly=requireRole(ROLES.ADMINISTRADOR);
 router.get('/categories',asyncRoute(async(_req,res)=>{res.json(await service.categories())}));
 router.get('/products',asyncRoute(async(req,res)=>{const v=(k:string)=>String(req.query[k]??'');const page=Math.max(1,Math.min(100000,Number(v('page'))||1));const pageSize=Math.max(1,Math.min(50,Number(v('pageSize'))||10));res.json(await service.list({q:v('q'),categoryId:v('categoryId'),status:v('status')||'ACTIVO',page,pageSize}))}));
 router.get('/products/:id',asyncRoute(async(req,res)=>{res.json(await service.get(String(req.params.id)))}));
 // Las rutas invocan los casos de uso; no contienen acceso directo a la BD.
 router.post('/products',adminOnly,asyncRoute(async(req,res)=>{res.status(201).json(await service.create(req.body))}));
 router.put('/products/:id',adminOnly,asyncRoute(async(req,res)=>{res.json(await service.update(String(req.params.id),req.body))}));
 router.delete('/products/:id',adminOnly,asyncRoute(async(req,res)=>{res.json(await service.delete(String(req.params.id)))}));
 router.patch('/products/:id/status',adminOnly,asyncRoute(async(req,res)=>{res.json(await service.setStatus(String(req.params.id),req.body?.status))}));
 return router;
}
export function catalogErrorHandler(error:unknown,_req:Request,res:Response,next:NextFunction){if(error instanceof DomainError){res.status(error.statusCode).json({error:error.message});return}next(error)}
