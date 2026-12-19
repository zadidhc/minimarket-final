import {Prisma,type PrismaClient} from '../../../generated/prisma/client.js';
import type {CatalogItem,HistoryItem,InventoryControlDetails,InventoryControlPort,InventoryControlScope} from '../application/InventoryControlService.js';
import {InventoryError,planMovement,type Request,type Snapshot,type Version} from '../domain/InventoryMovement.js';

type DB=Prisma.TransactionClient;
type SnapshotRow=Omit<Snapshot,'version'>&{lastMove:string};

export class PrismaInventoryControl implements InventoryControlPort {
  constructor(private readonly prisma:PrismaClient){}
  catalog(scope:InventoryControlScope,q:string){
    const like='%'+q.replace(/[\\%_]/g,value=>'\\'+value)+'%';
    return this.prisma.$queryRaw<CatalogItem[]>`
      SELECT p.id::text,p.code,p.name FROM products p
      JOIN branches b ON b.id=${scope.branchId}::bigint AND b.status='ACTIVA'
      WHERE p.status='ACTIVO' AND (p.code ILIKE ${like} OR p.name ILIKE ${like})
      ORDER BY p.name,p.id LIMIT 50`;
  }
  private async read(db:DB,scope:InventoryControlScope,id:string):Promise<Snapshot>{
    const [row]=await db.$queryRaw<SnapshotRow[]>`
      SELECT i.id::text,p.id::text AS "productId",p.code,p.name,c.name AS category,p.unit_of_measure AS "unitOfMeasure",
        p.tracks_expiration AS tracked,(p.status='ACTIVO') AS active,
        COALESCE(i.quantity_on_hand,0)::numeric(7,3)::text AS stock,
        COALESCE(i.minimum_stock,0)::numeric(7,3)::text AS minimum,
        COALESCE(i.average_unit_cost,0)::numeric(14,4)::text AS "averageCost",
        to_char((CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date,'YYYY-MM-DD') AS today,
        COALESCE((SELECT MAX(m.id)::text FROM inventory_movements m WHERE m.inventory_id=i.id),'0') AS "lastMove",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id::text,'code',l.batch_code,
          'expirationDate',to_char(l.expiration_date,'YYYY-MM-DD'),'quantity',l.quantity_available::text)
          ORDER BY l.expiration_date,l.id) FROM batches l WHERE l.inventory_id=i.id),'[]'::jsonb) AS lots
      FROM products p JOIN categories c ON c.id=p.category_id
      JOIN branches b ON b.id=${scope.branchId}::bigint AND b.status='ACTIVA'
      LEFT JOIN inventories i ON i.product_id=p.id AND i.branch_id=b.id WHERE p.id=${id}::bigint`;
    if(!row)throw new InventoryError('INVENTORY_PRODUCT_NOT_FOUND',404);
    const {lastMove,...stock}=row;
    return {...stock,version:{move:lastMove,stock:stock.stock}};
  }
  snapshot(scope:InventoryControlScope,id:string){return this.read(this.prisma,scope,id);}
  detail(scope:InventoryControlScope,id:string,cursor:string|null):Promise<InventoryControlDetails>{
    return this.prisma.$transaction(async db=>{
      const snapshot=await this.read(db,scope,id);
      if(!snapshot.id)return {snapshot,history:[],next:null};
      const rows=await db.$queryRaw<HistoryItem[]>`
        SELECT m.id::text,to_json(m.occurred_at)#>>'{}' AS "occurredAt",coalesce(u.name||' '||u.last_name,u.username) AS actor,
          m.movement_type AS type,m.reason,m.quantity::text,m.unit_cost::text AS "unitCost",
          l.batch_code AS "batchCode",to_char(l.expiration_date,'YYYY-MM-DD') AS "expirationDate"
        FROM inventory_movements m JOIN users u ON u.id=m.user_id LEFT JOIN batches l ON l.id=m.batch_id
        WHERE m.inventory_id=${snapshot.id}::bigint AND (${cursor}::bigint IS NULL OR m.id < ${cursor}::bigint)
        ORDER BY m.id DESC LIMIT 26`;
      return {snapshot,history:rows.slice(0,25),next:rows.length>25?rows[24]!.id:null};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }
  apply(scope:InventoryControlScope,input:Request,expected:Version){
    return this.prisma.$transaction(async db=>{
      // Mismo límite de concurrencia de Recepción, Transferencias y POS: inventario antes de lotes.
      const [product]=await db.$queryRaw<{id:string}[]>`
        SELECT p.id::text FROM products p JOIN branches b ON b.id=${scope.branchId}::bigint
        WHERE p.id=${input.productId}::bigint AND p.status='ACTIVO' AND b.status='ACTIVA' FOR SHARE OF p,b`;
      if(!product)throw new InventoryError('INVENTORY_PRODUCT_UNAVAILABLE',409);
      if(input.operation==='initial'){
        await db.$executeRaw`INSERT INTO inventories(branch_id,product_id) VALUES(${scope.branchId}::bigint,${input.productId}::bigint)
          ON CONFLICT(branch_id,product_id) DO NOTHING`;
      }
      const [inv]=await db.$queryRaw<{id:string}[]>`
        SELECT id::text FROM inventories WHERE branch_id=${scope.branchId}::bigint AND product_id=${input.productId}::bigint FOR UPDATE`;
      if(!inv)throw new InventoryError('INVENTORY_NOT_INITIALIZED',409);
      // Consulta posterior al bloqueo, para que también el cursor del diario esté actualizado si hubo espera.
      const observed=await this.read(db,scope,input.productId);
      if(expected.stock!==observed.version.stock||expected.move!==observed.version.move)throw new InventoryError('INVENTORY_STALE_PREVIEW',409);
      const plan=planMovement(observed,input);
      const movementIds:string[]=[];
      await db.$executeRaw`
        UPDATE inventories SET quantity_on_hand=${plan.after}::numeric,average_unit_cost=${plan.costAfter}::numeric WHERE id=${inv.id}::bigint`;
      for(const line of plan.lines){
        let batchId=line.batchId;
        if(line.newBatch){
          const [lot]=await db.$queryRaw<{id:string}[]>`
            INSERT INTO batches(inventory_id,batch_code,expiration_date,quantity_available)
            VALUES(${inv.id}::bigint,${line.newBatch.code},${line.newBatch.expirationDate}::date,${line.after}::numeric)
            ON CONFLICT(inventory_id,batch_code,expiration_date) DO NOTHING RETURNING id::text`;
          if(!lot)throw new InventoryError('INVENTORY_STALE_PREVIEW',409);
          batchId=lot.id;
        } else if(batchId){
          const count=await db.$executeRaw`UPDATE batches SET quantity_available=${line.after}::numeric
            WHERE id=${batchId}::bigint AND inventory_id=${inv.id}::bigint`;
          if(count!==1)throw new InventoryError('INVENTORY_INVALID_LOT',409);
        }
        const [movement]=await db.$queryRaw<{id:string}[]>`
          INSERT INTO inventory_movements(inventory_id,batch_id,user_id,occurred_at,movement_type,quantity,reason,unit_cost)
          VALUES(${inv.id}::bigint,${batchId}::bigint,${scope.actorId}::bigint,clock_timestamp(),
            ${plan.type},${line.movementQuantity}::numeric,${plan.reason},${plan.movementUnitCost}::numeric)
          RETURNING id::text`;
        if(!movement)throw new InventoryError('INVENTORY_MOVEMENT_NOT_SAVED',409);
        movementIds.push(movement.id);
      }
      return {plan,movementIds};
    });
  }
}
