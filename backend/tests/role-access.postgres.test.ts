import { randomInt,randomUUID } from 'node:crypto';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import {PrismaRoleAccess} from '../src/modules/roles/infrastructure/PrismaRoleAccess.js';
import {disconnectPrismaClient,getPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';
const url=process.env.MINIMARKET_IT_DATABASE_URL??process.env.RECEIPTS_IT_DATABASE_URL;
describe.skipIf(!url)('PostgreSQL: permisos y descripciones de los perfiles',()=>{
 let db:ReturnType<typeof getPrismaClient>, access:PrismaRoleAccess, admin:{id:string;branchId:string}, cashier:{id:string;branchId:string};
 beforeAll(async()=>{
  db=getPrismaClient(url);access=new PrismaRoleAccess(db);
  const users=await db.users.findMany({where:{username:{in:['admin','cajero']}}});
  const actor=(name:string)=>{const u=users.find(x=>x.username===name)!;return {id:String(u.id),branchId:String(u.branch_id)}};
  admin=actor('admin');cashier=actor('cajero');
 });
 afterAll(async()=>{await disconnectPrismaClient();});
 it('revoca y restaura sin reescribir permisos no aplicables y rechaza segunda edición stale',async()=>{
  const view=await access.view(admin);expect(view.writable).toBe(true);
  const warehouse=view.roles.find(x=>x.name==='ALMACENERO')!;
  const next={description:'Perfil QA',grants:warehouse.grants.filter(k=>k!=='procurement:manage'),revision:warehouse.revision};
  try{
   const settled=await Promise.allSettled([access.save(admin,BigInt(warehouse.id),next),access.save(admin,BigInt(warehouse.id),next)]);
   expect(settled.filter(r=>r.status==='fulfilled')).toHaveLength(1);
   expect(settled.find(r=>r.status==='rejected')).toMatchObject({reason:{code:'ROLE_ACCESS_STALE'}});
   const saved=(await access.view(admin)).roles.find(x=>x.id===warehouse.id)!;
   expect(saved).toMatchObject({description:next.description,grants:next.grants});
   expect(saved.grants).not.toContain('procurement:manage');
   await expect(access.save(admin,BigInt(warehouse.id),{...next,revision:saved.revision,grants:[...next.grants,'users:manage']}))
    .rejects.toMatchObject({code:'ROLE_ACCESS_PROTECTED_GRANT'});
  }finally{
   const live=(await access.view(admin)).roles.find(x=>x.id===warehouse.id)!;
   await access.save(admin,BigInt(warehouse.id),{description:warehouse.description,grants:warehouse.grants,revision:live.revision});
  }
 });
 it('sólo autoriza administrador activo y bloquea la escritura compartida multiempresa',async()=>{
  await expect(access.view(cashier)).rejects.toMatchObject({statusCode:403});
  const original=(await access.view(admin)).roles.find(x=>x.name==='ADMINISTRADOR')!;
  const other=await db.businesses.create({data:{trade_name:'QA Roles',legal_name:'QA Roles',ruc:'20'+randomInt(100000000,999999999),tax_regime:'GENERAL'}});
  try{
   expect((await access.view(admin)).writable).toBe(false);
   await expect(access.save(admin,BigInt(original.id),{description:'No se guarda',grants:original.grants,revision:original.revision}))
    .rejects.toMatchObject({code:'ROLE_ACCESS_MULTIBUSINESS'});
  }finally{await db.businesses.delete({where:{id:other.id}});}
 });
 it('una descripción conserva sesiones, pero un cambio de concesiones las revoca antes de restaurar',async()=>{
  const warehouse=(await access.view(admin)).roles.find(x=>x.name==='ALMACENERO')!;
  const actor=await db.users.findFirstOrThrow({where:{role_id:BigInt(warehouse.id)},select:{id:true}});
  const id=randomUUID(), other=randomUUID();
  for(const [session,user] of [[id,actor.id],[other,BigInt(cashier.id)]] as const){
   await db.$executeRaw`INSERT INTO public.auth_sessions(session_id,user_id,last_seen_at,expires_at)
     VALUES(${session}::uuid,${user},now(),now()+interval '2 hours')`;
  }
  const sessions=async(session:string)=>(await db.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM public.auth_sessions WHERE session_id=${session}::uuid`)[0]!.n;
  const live=async()=> (await access.view(admin)).roles.find(x=>x.id===warehouse.id)!;
  try{
   await access.save(admin,BigInt(warehouse.id),{description:'Nuevo detalle QA',grants:warehouse.grants,revision:warehouse.revision});
   expect(await sessions(id)).toBe(1);
   const current=await live();
   await access.save(admin,BigInt(warehouse.id),{description:current.description,grants:current.grants.filter(x=>x!=='catalog:categories:write'),revision:current.revision});
   expect(await sessions(id)).toBe(0);
   expect(await sessions(other)).toBe(1);
  }finally{
   const current=await live();
   await access.save(admin,BigInt(warehouse.id),{description:warehouse.description,grants:warehouse.grants,revision:current.revision});
   await db.$executeRaw`DELETE FROM public.auth_sessions WHERE session_id=${other}::uuid`;
  }
  expect(await sessions(id)).toBe(0);
 });
 it('rechaza retirar permisos necesarios para cerrar un turno abierto',async()=>{
  const p=(await access.view(admin)).roles.find(x=>x.name==='CAJERO')!;
  const register=await db.cash_registers.findFirstOrThrow({where:{branch_id:BigInt(cashier.branchId),status:'ACTIVA'}});
  const shift=await db.cash_shifts.create({data:{user_id:BigInt(cashier.id),cash_register_id:register.id,opening_cash:'0.00'}});
  try{
   await expect(access.save(admin,BigInt(p.id),{description:p.description,grants:p.grants.filter(k=>k!=='cash:manage'),revision:p.revision}))
    .rejects.toMatchObject({code:'ROLE_ACCESS_OPEN_SHIFT'});
  }finally{await db.cash_shifts.delete({where:{id:shift.id}});}
 });
});
