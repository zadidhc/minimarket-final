import type { PrismaClient, Prisma } from '../../../generated/prisma/client.js';
import { isPrismaUniqueViolation } from '../../../shared/infrastructure/prisma/prismaConstraint.js';
import type { AuthUser } from '../../auth/domain/User.js';
import { OrganizationError, type OrganizationErrorKind } from '../domain/OrganizationError.js';
import type { BusinessInput,BranchInput,OrganizationRepository,Row } from '../application/OrganizationService.js';
type DB=Pick<Prisma.TransactionClient,'$queryRaw'>;
const fail=(kind:OrganizationErrorKind,message:string):never=>{throw new OrganizationError(kind,message)};
/** Scope is resolved from the active database account, never from a client business ID. */
export class PrismaOrganizationRepository implements OrganizationRepository {
  constructor(private readonly db:PrismaClient){}
  private async scope(db:DB,actor:AuthUser,write=false):Promise<string>{
    if(!/^\d+$/.test(actor.id)||!/^\d+$/.test(actor.branchId))return fail('forbidden','Cuenta no autorizada.');
    const rows=await db.$queryRaw<{id:string;role:string;permission:boolean}[]>`
      SELECT b.business_id::text AS id,r.name AS role,
      EXISTS(SELECT 1 FROM permission_role pr JOIN permissions p ON p.id=pr.permission_id WHERE pr.role_id=r.id AND p.name='organization:manage') AS permission
      FROM users u JOIN branches b ON b.id=u.branch_id JOIN roles r ON r.id=u.role_id
      WHERE u.id=${actor.id}::bigint AND u.branch_id=${actor.branchId}::bigint AND u.status='ACTIVO' AND b.status='ACTIVA' AND r.status='ACTIVO'`;
    const row=rows[0];if(!row||(write&&(row.role!=='ADMINISTRADOR'||!row.permission)))return fail('forbidden','No tienes permiso para administrar este negocio.');
    return row.id;
  }
  private async lock(db:DB,id:string){await db.$queryRaw`SELECT id FROM businesses WHERE id=${id}::bigint FOR UPDATE`}
  private async readBusiness(db:DB,id:string):Promise<Row>{
    const rows=await db.$queryRaw<Row[]>`SELECT id::text,trade_name,legal_name,ruc,logo_url,phone,email,tax_address,tax_regime FROM businesses WHERE id=${id}::bigint`;
    return rows[0]??fail('not-found','Negocio no encontrado.');
  }
  async business(actor:AuthUser){return this.readBusiness(this.db,await this.scope(this.db,actor))}
  async updateBusiness(actor:AuthUser,data:BusinessInput){
    return this.db.$transaction(async tx=>{
      const id=await this.scope(tx,actor,true);await this.lock(tx,id);
      const current=await this.readBusiness(tx,id);
      if(data.ruc!==current.ruc){
        const [check]=await tx.$queryRaw<{duplicate:boolean;issued:boolean}[]>`
          SELECT EXISTS(SELECT 1 FROM businesses WHERE ruc=${data.ruc} AND id<>${id}::bigint) AS duplicate,
          EXISTS(SELECT 1 FROM receipt_documents d JOIN receipt_series s ON s.id=d.receipt_series_id JOIN branches b ON b.id=s.branch_id WHERE b.business_id=${id}::bigint) AS issued`;
        if(check?.duplicate)return fail('conflict','Ya existe un negocio con ese RUC.');
        if(check?.issued)return fail('conflict','No puedes cambiar el RUC de un negocio con documentos emitidos.');
      }
      const logo=data.logo_url===undefined?current.logo_url as string|null:data.logo_url;
      await tx.$queryRaw`UPDATE businesses SET trade_name=${data.trade_name},legal_name=${data.legal_name},ruc=${data.ruc},phone=${data.phone},email=${data.email},tax_address=${data.tax_address},tax_regime=${data.tax_regime},logo_url=${logo} WHERE id=${id}::bigint RETURNING id`;
      return this.readBusiness(tx,id);
    }).catch(e=>this.translate(e));
  }
  private async readBranches(db:DB,businessId:string,id:string|null=null):Promise<Row[]>{
    return db.$queryRaw<Row[]>`SELECT b.id::text,b.code,b.name,b.address,b.phone,b.status,b.ubigeo_code,b.establishment_code,b.tax_configuration,
      d.name AS district,p.name AS province,dep.name AS department
      FROM branches b LEFT JOIN districts d ON d.code=b.ubigeo_code LEFT JOIN provinces p ON p.code=d.province_code LEFT JOIN departments dep ON dep.code=p.department_code
      WHERE b.business_id=${businessId}::bigint AND (${id}::bigint IS NULL OR b.id=${id}::bigint) ORDER BY b.code`;
  }
  async branches(actor:AuthUser){return this.readBranches(this.db,await this.scope(this.db,actor,true))}
  async geography(actor:AuthUser){
    await this.scope(this.db,actor,true);
    const [departments,provinces,districts]=await Promise.all([
      this.db.$queryRaw<Row[]>`SELECT code,name FROM departments ORDER BY name`,
      this.db.$queryRaw<Row[]>`SELECT code,name,department_code FROM provinces ORDER BY name`,
      this.db.$queryRaw<Row[]>`SELECT code,name,province_code FROM districts ORDER BY name`
    ]);
    return {departments,provinces,districts};
  }
  async saveBranch(actor:AuthUser,id:string|null,data:BranchInput){
    return this.db.$transaction(async tx=>{
      const business=await this.scope(tx,actor,true);await this.lock(tx,business);
      if(id&&!(await this.readBranches(tx,business,id)).length)return fail('not-found','Sucursal no encontrada.');
      const [validation]=await tx.$queryRaw<{duplicate:boolean;ubigeo:boolean}[]>`
        SELECT EXISTS(SELECT 1 FROM branches WHERE business_id=${business}::bigint AND code=${data.code} AND (${id}::bigint IS NULL OR id<>${id}::bigint)) AS duplicate,
        (${data.ubigeo_code}::text IS NULL OR EXISTS(SELECT 1 FROM districts WHERE code=${data.ubigeo_code})) AS ubigeo`;
      if(validation?.duplicate)return fail('conflict','Ya existe una sucursal con ese código.');
      if(!validation?.ubigeo)return fail('invalid','Selecciona un distrito registrado en el catálogo de ubigeo.');
      const rows=id?await tx.$queryRaw<{id:string}[]>`
        UPDATE branches SET code=${data.code},name=${data.name},address=${data.address},phone=${data.phone},ubigeo_code=${data.ubigeo_code},establishment_code=${data.establishment_code},tax_configuration=${data.tax_configuration}
        WHERE id=${id}::bigint AND business_id=${business}::bigint RETURNING id::text`
        :await tx.$queryRaw<{id:string}[]>`
        INSERT INTO branches(business_id,code,name,address,phone,ubigeo_code,establishment_code,tax_configuration) VALUES(${business}::bigint,${data.code},${data.name},${data.address},${data.phone},${data.ubigeo_code},${data.establishment_code},${data.tax_configuration}) RETURNING id::text`;
      return (await this.readBranches(tx,business,rows[0]!.id))[0]!;
    }).catch(e=>this.translate(e));
  }
  async setBranchStatus(actor:AuthUser,id:string,status:string){
    return this.db.$transaction(async tx=>{
      const business=await this.scope(tx,actor,true);await this.lock(tx,business);
      if(!(await this.readBranches(tx,business,id)).length)return fail('not-found','Sucursal no encontrada.');
      if(status==='INACTIVA'){
        if(BigInt(id)===BigInt(actor.branchId))return fail('conflict','No puedes desactivar la sucursal de tu propia sesión.');
        const [blocked]=await tx.$queryRaw<{users:boolean;shifts:boolean;pending:boolean}[]>`
          SELECT EXISTS(SELECT 1 FROM users WHERE branch_id=${id}::bigint AND status='ACTIVO') AS users,
          EXISTS(SELECT 1 FROM cash_shifts s JOIN cash_registers c ON c.id=s.cash_register_id WHERE c.branch_id=${id}::bigint AND s.closed_at IS NULL) AS shifts,
          (EXISTS(SELECT 1 FROM stock_receipts WHERE branch_id=${id}::bigint AND status='PENDIENTE') OR EXISTS(SELECT 1 FROM stock_transfers WHERE (origin_branch_id=${id}::bigint OR destination_branch_id=${id}::bigint) AND status IN ('PENDIENTE','EN_TRANSITO'))) AS pending`;
        if(blocked?.users||blocked?.shifts||blocked?.pending)return fail('conflict','Resuelve usuarios activos, turnos abiertos o movimientos pendientes antes de desactivar esta sucursal.');
      }
      await tx.$queryRaw`UPDATE branches SET status=${status} WHERE id=${id}::bigint AND business_id=${business}::bigint RETURNING id`;
      return (await this.readBranches(tx,business,id))[0]!;
    }).catch(e=>this.translate(e));
  }
  async deleteBranch(actor:AuthUser,id:string){
    return this.db.$transaction(async tx=>{
      const business=await this.scope(tx,actor,true);await this.lock(tx,business);
      const current=(await this.readBranches(tx,business,id))[0];
      if(!current)return fail('not-found','Sucursal no encontrada.');
      if(BigInt(id)===BigInt(actor.branchId))return fail('conflict','No puedes eliminar la sucursal de tu propia sesión.');
      if(current.status!=='INACTIVA')return fail('conflict','Desactiva la sucursal desde Estado antes de eliminarla.');
      const result=await tx.branches.deleteMany({where:{id:BigInt(id),business_id:BigInt(business),status:'INACTIVA'}});
      if(result.count!==1)return fail('conflict','La sucursal ya no está inactiva.');
      return {id:String(current.id)};
    }).catch(error=>{
      const e=error as {code?:string;meta?:{code?:string}};
      if(e.code==='23503'||e.code==='P2003'||e.meta?.code==='23503')return fail('conflict','No se puede eliminar la sucursal porque tiene registros asociados. Mantén su estado inactivo.');
      throw error;
    });
  }
  private translate(error:unknown):never{
    const e=error as {code?:string;meta?:{code?:string}};
    if(isPrismaUniqueViolation(error))return fail('conflict','El código o RUC ya está registrado.');
    if(e?.code==='23503'||e?.meta?.code==='23503')return fail('invalid','La referencia seleccionada no existe.');
    throw error;
  }
}
