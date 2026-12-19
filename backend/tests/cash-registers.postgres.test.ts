import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { Client } from 'pg';
import { createApp } from '../src/app.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/security/ScryptPasswordHasher.js';
import type { AssignmentOverview, RegisterSnapshot, RegistersOverview } from '../src/modules/cash/application/CashRegisterService.js';
import { assertRegisterChange, assignmentInput, registerInput } from '../src/modules/cash/domain/CashRegister.js';
import { isPrismaUniqueViolation } from '../src/shared/infrastructure/prisma/prismaConstraint.js';
import { disconnectPrismaClient, getPrismaClient } from '../src/shared/infrastructure/prisma/prismaClient.js';

describe('Dominio de cajas', () => {
  it('normaliza el código y valida los datos y la integridad del historial', () => {
    const input = registerInput({branchId:'1',code:' caja-a ',name:' Caja A ',status:'ACTIVA'});
    expect(input).toEqual({branchId:1n,code:'CAJA-A',name:'Caja A',status:'ACTIVA'});
    expect(()=>registerInput({...input,branchId:'1',code:'caja / a'})).toThrowError(/30 letras/);
    expect(()=>assignmentInput({assigned:'true'})).toThrowError(/asignar/);
    const existing = {branchId:'1',status:'ACTIVA',openShift:true,hasHistory:true,assignedCount:1} as const;
    expect(()=>assertRegisterChange(existing,{...input,status:'INACTIVA'})).toThrowError(/turno abierto/);
    expect(()=>assertRegisterChange({...existing,openShift:false},{...input,branchId:2n})).toThrowError(/historial/);
    expect(()=>assertRegisterChange({...existing,openShift:false,hasHistory:false},{...input,branchId:2n})).toThrowError(/asignaciones/);
  });
});

const url=process.env.RECEIPTS_IT_DATABASE_URL;
const password=process.env.DEV_SEED_PASSWORD;
describe.skipIf(!url||!password)('Administración de cajas (HTTP y PostgreSQL aislados)',()=>{
  const suffix=randomUUID().slice(0,8);
  const path='/admin/cash-registers';
  let db:Client, server:Server, origin:string, admin:string, employee:string, other:string, branch:string, sameOrgBranch:string, otherOrgBranch:string;
  let employeeId:string, outsiderId:string, foreignRegisterId:string, foreignBusinessId:string;
  const registerIds:string[]=[];
  const idsInScope:string[]=[];
  const environment={DATABASE_URL:process.env.DATABASE_URL,PERSISTENCE:process.env.PERSISTENCE,AUTH_SECRET:process.env.AUTH_SECRET};

  const request=async <T=unknown>(endpoint:string,method='GET',body?:unknown,token?:string)=>{
    const response=await fetch(origin+'/api'+endpoint,{method,headers:{
      ...(token ? {Authorization:'Bearer '+token} : {}),
      ...(body !== undefined ? {'Content-Type':'application/json'} : {}),
    },body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,body:await response.json() as T};
  };
  const login=async(username:string)=>{
    const result=await request<{token:string}>('/auth/login','POST',{username,password});
    expect(result.status).toBe(200);
    return result.body.token;
  };
  const asAdmin=<T=unknown>(endpoint:string,method='GET',body?:unknown)=>request<T>(endpoint,method,body,admin);
  const create=async (input:object)=>{
    const result=await asAdmin<RegisterSnapshot>(path,'POST',input);
    if(result.status===201) registerIds.push(result.body.id);
    return result;
  };

  beforeAll(async()=>{
    process.env.DATABASE_URL=url!;
    process.env.PERSISTENCE='prisma';
    process.env.AUTH_SECRET??='cash-register-integration-only-0123456789';
    db=new Client({connectionString:url!});
    await db.connect();
    const demo=(await db.query(`SELECT u.branch_id::text, u.role_id::text, b.business_id::text
      FROM users u JOIN branches b ON b.id=u.branch_id WHERE u.username='cajero'`)).rows[0];
    branch=demo.branch_id;
    sameOrgBranch=(await db.query(`INSERT INTO branches(business_id,code,name,address) VALUES($1,$2,'QA Caja B','QA')
      RETURNING id::text`,[demo.business_id,'REG-'+suffix])).rows[0].id;
    // Use fictitious, unrelated organization records solely to verify the isolation boundary.
    foreignBusinessId=(await db.query(`INSERT INTO businesses(trade_name,legal_name,ruc,tax_regime) VALUES('QA Otro','QA Otro',$1,'GENERAL')
      RETURNING id::text`,['20'+String(Number.parseInt(suffix,16)).slice(0,9).padStart(9,'0')])).rows[0].id;
    otherOrgBranch=(await db.query(`INSERT INTO branches(business_id,code,name,address) VALUES($1,'QA','QA Otra org','QA') RETURNING id::text`,[foreignBusinessId])).rows[0].id;
    foreignRegisterId=(await db.query(`INSERT INTO cash_registers(branch_id,code,name) VALUES($1,'QA-OTRA','QA Caja ajena') RETURNING id::text`,[otherOrgBranch])).rows[0].id;
    const hash=await new ScryptPasswordHasher().hash(password!);
    for(const [key,branchId] of [['cero',branch],['fuera',otherOrgBranch]]) {
      const username='qa-register-'+suffix+'-'+key;
      const id=(await db.query(`INSERT INTO users(branch_id,role_id,username,name,last_name,password_hash)
        VALUES($1,$2,$3,'Prueba','Caja',$4) RETURNING id::text`,[branchId,demo.role_id,username,hash])).rows[0].id;
      idsInScope.push(id);
      if(key==='cero')employeeId=id;else outsiderId=id;
    }
    server=await new Promise<Server>(resolve=>{const http=createApp().listen(0,'127.0.0.1',()=>resolve(http));});
    origin='http://127.0.0.1:'+(server.address() as AddressInfo).port;
    admin=await login('admin'); employee=await login('qa-register-'+suffix+'-cero'); other=await login('qa-register-'+suffix+'-fuera');
  },20000);
  afterAll(async()=>{
    try{
      if(server)await new Promise<void>((res,rej)=>server.close(error=>error?rej(error):res()));
      if(db) {
        await db.query('DELETE FROM cash_shifts WHERE cash_register_id=ANY($1::bigint[])',[registerIds]);
        await db.query('DELETE FROM cash_registers WHERE id=ANY($1::bigint[])',[registerIds.concat(foreignRegisterId??[])]);
        await db.query('DELETE FROM users WHERE id=ANY($1::bigint[])',[idsInScope]);
        await db.query('DELETE FROM branches WHERE id=ANY($1::bigint[])',[[sameOrgBranch,otherOrgBranch].filter(Boolean)]);
        if(foreignBusinessId)await db.query('DELETE FROM businesses WHERE id=$1',[foreignBusinessId]);
      }
    } finally {
      await db?.end();
      await disconnectPrismaClient();
      for(const [key,value] of Object.entries(environment)) {
        if(value===undefined)delete process.env[key];else process.env[key]=value;
      }
    }
  });

  it('registra y edita cajas dentro de la organización, y no expone ni duplica cajas',async()=>{
    expect((await request(path,'GET')).status).toBe(401);
    expect((await request(path,'GET',undefined,employee)).status).toBe(403);
    expect((await request(path,'GET',undefined,other)).status).toBe(403);
    expect((await asAdmin(path+'?branchId='+otherOrgBranch)).status).toBe(404);
    expect((await asAdmin(path+'/'+foreignRegisterId+'/assignments')).status).toBe(404);
    const input={branchId:branch,code:'DUP-'+suffix,name:'Caja de auditoría',status:'ACTIVA'};
    const duplicates=await Promise.all([create(input),create(input)]);
    expect(duplicates.map(result=>result.status).sort()).toEqual([201,409]);
    const box=duplicates.find(result=>result.status===201)!.body;
    expect(duplicates.find(result=>result.status===409)?.body).toEqual({
      error:'Ya existe una caja con ese código en la sucursal.',field:'code',
    });
    expect((await db.query('SELECT count(*)::int AS total FROM cash_registers WHERE branch_id=$1 AND code=$2',[branch,box.code])).rows[0].total).toBe(1);

    // A real duplicate statement always exercises the driver's typed uniqueness signal,
    // even if the high-level concurrency run reached its earlier existence check.
    const duplicateFromDriver=await getPrismaClient().$queryRaw`
      INSERT INTO cash_registers(branch_id,code,name) VALUES(${BigInt(branch)},${box.code},${input.name}) RETURNING id
    `.then(()=>null,(error:unknown)=>error);
    expect(isPrismaUniqueViolation(duplicateFromDriver)).toBe(true);
    const sameCodeOtherBranch=await create({...input,branchId:sameOrgBranch});
    expect(sameCodeOtherBranch.status).toBe(201);
    expect((await create({...input,branchId:otherOrgBranch})).status).toBe(404);
    const moved=await asAdmin<RegisterSnapshot>(path+'/'+box.id,'PUT',{...input,branchId:sameOrgBranch,code:'mov-'+suffix});
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({branchId:sameOrgBranch,code:('mov-'+suffix).toUpperCase(),hasHistory:false});
    const list=await asAdmin<RegistersOverview>(path+'?branchId='+sameOrgBranch);
    expect(list.body.registers.map(item=>item.id)).toContain(box.id);
    expect(list.body.registers.map(item=>item.id)).not.toContain(foreignRegisterId);
  });

  it('traduce el conflicto de RUC desde PostgreSQL y conserva el negocio',async()=>{
    const current=await asAdmin<{ruc:string;trade_name:string;legal_name:string;tax_regime:string}>('/workspace/business');
    expect(current.status).toBe(200);
    const foreign=(await db.query('SELECT ruc FROM businesses WHERE id=$1',[foreignBusinessId])).rows[0].ruc;
    const duplicate=await asAdmin('/admin/business','PUT',{
      trade_name:current.body.trade_name,legal_name:current.body.legal_name,
      tax_regime:current.body.tax_regime,ruc:foreign,
    });
    expect(duplicate).toEqual({status:409,body:{error:'Ya existe un negocio con ese RUC.'}});
    expect((await asAdmin<{ruc:string}>('/workspace/business')).body.ruc).toBe(current.body.ruc);
  });

  it('protege asignaciones/estado frente a la apertura concurrente y conserva la sucursal histórica',async()=>{
    const input={branchId:branch,code:'LOCK-'+suffix,name:'Caja de concurrencia',status:'ACTIVA'};
    const created=await create(input);expect(created.status).toBe(201);
    const id=created.body.id;
    const set=(user:string,assigned:boolean)=>asAdmin<AssignmentOverview>(path+'/'+id+'/assignments/'+user,'PUT',{assigned});
    const opening=()=>request<{shift:{id:string}}>('/cash-shifts/open','POST',{registerId:id,openingCash:'0'},employee);
    const close=(shift:string)=>request('/cash-shifts/'+shift+'/close','POST',{countedCash:'0'},employee);
    expect((await opening()).status).toBe(403);
    expect((await set(outsiderId,true)).status).toBe(404);
    expect((await set(employeeId,true)).body.cashiers.find(user=>user.id===employeeId)?.assigned).toBe(true);
    expect((await asAdmin(path+'/'+id,'PUT',{...input,branchId:sameOrgBranch})).status).toBe(409);
    const conflict=await Promise.all([opening(),set(employeeId,false)]);
    expect(conflict[0].status===201 ? conflict[1].status : conflict[0].status).toBe(conflict[0].status===201 ? 409 : 403);
    let shift=conflict[0].body.shift?.id;
    if(!shift){
      expect(conflict[1].status).toBe(200);
      expect((await set(employeeId,true)).status).toBe(200);
      const opened=await opening();expect(opened.status).toBe(201);shift=opened.body.shift.id;
    }
    expect((await asAdmin(path+'/'+id,'PUT',{...input,status:'INACTIVA'})).status).toBe(409);
    expect((await set(employeeId,false)).status).toBe(409);
    expect((await asAdmin(path+'/'+id,'PUT',{...input,name:'Caja de concurrencia actualizada'})).status).toBe(200);
    expect((await close(shift)).status).toBe(200);
    expect((await set(employeeId,false)).status).toBe(200);
    expect((await asAdmin(path+'/'+id,'PUT',{...input,branchId:sameOrgBranch})).status).toBe(409);
    expect((await asAdmin(path+'/'+id,'PUT',{...input,status:'INACTIVA'})).status).toBe(200);
    expect((await set(employeeId,true)).status).toBe(409);
    const row=(await db.query('SELECT branch_id::text,status FROM cash_registers WHERE id=$1',[id])).rows[0];
    expect(row).toEqual({branch_id:branch,status:'INACTIVA'});
    expect((await db.query('SELECT closed_at FROM cash_shifts WHERE id=$1',[shift])).rows[0].closed_at).toBeInstanceOf(Date);
  },12000);
});
