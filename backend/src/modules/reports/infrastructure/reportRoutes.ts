import {Router,type ErrorRequestHandler,type RequestHandler} from 'express';
import {ROLES} from '../../auth/domain/User.js';
import {currentAuthUser,requirePermission,requireRole} from '../../auth/infrastructure/http/authRoutes.js';
import {ReportError,parseReport,type Reports} from '../application/Reports.js';
import {reportPdf,reportXlsx} from './reportExports.js';

export function createReportRouter(service:()=>Reports,isAvailable:()=>boolean){
 const router=Router();
 const available:RequestHandler=(_req,_res,next)=>{
  if(!isAvailable())throw new ReportError(503,'Los reportes requieren PostgreSQL.');
  next();
 };
 const guard=[requireRole(ROLES.ADMINISTRADOR),requirePermission('dashboard:view'),available];
 router.get('/admin/reports',...guard,async(req,res)=>{
  const query=parseReport(req.query);
  res.set('Cache-Control','no-store').json(await service().read(currentAuthUser(res).branchId,query));
 });
 router.get('/admin/reports/export',...guard,async(req,res)=>{
  const format=req.query.format;
  if(format!=='pdf'&&format!=='xlsx')throw new ReportError(400,'Formato de exportación no válido.');
  const query=parseReport(req.query);
  const report=await service().read(currentAuthUser(res).branchId,query,true);
  const body=format==='xlsx'?await reportXlsx(report,query.locale):await reportPdf(report,query.locale);
  res.set({
   'Cache-Control':'no-store',
   'X-Content-Type-Options':'nosniff',
   'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf',
   'Content-Disposition':`attachment; filename="report-${query.type}.${format}"`,
  }).send(body);
 });
 return router;
}

export const reportErrorHandler:ErrorRequestHandler=(err:unknown,_req,res,next)=>{
 if(!(err instanceof ReportError))return next(err);
 res.status(err.statusCode).json({error:err.message});
};
