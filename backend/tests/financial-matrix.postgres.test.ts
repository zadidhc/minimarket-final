import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {describe,expect,it} from 'vitest';
import {cashDifference} from '../src/modules/cash/domain/CashShift.js';
import {parseConfirm,validatePaymentTotal} from '../src/modules/sales/domain/Sale.js';

const url=process.env.RECEIPTS_IT_DATABASE_URL;
const round=(n:bigint,d:bigint)=>(2n*n+d)/(2n*d);
function decimal(input:bigint,places:number) {
  const sign=input<0n?'-':'';
  const s=(input<0n?-input:input).toString().padStart(places+1,'0');
  return sign+s.slice(0,-places)+'.'+s.slice(-places);
}
const money=(x:bigint)=>decimal(x,2);
const modes=['YAPE','PLIN','TARJETA'] as const;

describe.skipIf(!url)('RNF-01: 100 casos de cálculo con oráculo separado y las vistas PostgreSQL',()=>{
 it('contrasta descuentos, base, IGV, total, pagos mixtos, vuelto y caja',async()=>{
  const db=new pg.Client({connectionString:url});
  await db.connect();await db.query('BEGIN');
  try{
   const seed=(await db.query("select id::text,branch_id::text,role_id::text,password_hash from users where username='cajero'")).rows[0];
   const products=(await db.query("select id::text from products where status='ACTIVO' order by id limit 2")).rows;
   expect(products).toHaveLength(2);
   const label='qa_math_'+randomUUID().slice(0,8);
   const user=(await db.query("insert into users(branch_id,role_id,username,name,last_name,password_hash) values($1,$2,$3,'Caso','QA',$4) returning id::text",[seed.branch_id,seed.role_id,label,seed.password_hash])).rows[0].id;
   const register=(await db.query("insert into cash_registers(branch_id,code,name) values($1,$2,'Caja QA') returning id::text",[seed.branch_id,label])).rows[0].id;
   const shift=(await db.query("insert into cash_shifts(cash_register_id,user_id,opening_cash) values($1,$2,15) returning id::text",[register,user])).rows[0].id;
   let checked=0;
   for(let i=1;i<=100;i++){
    const sale=(await db.query("insert into sales(cash_shift_id)values($1) returning id::text",[shift])).rows[0].id;
    const cases=[0,1].map(j=>{
      const qty=BigInt(125+((i*137+j*251)%4750));
      const price=BigInt(250+((i*43+j*179)%4000));
      const off=BigInt((i*17+j*41)%161);
      const tax=(i+j)%3===0?'INAFECTO':(i+j)%3===1?'GRAVADO':'EXONERADO';
      const gross=round(qty*(price-off),1000n), full=round(qty*price,1000n);
      const base=tax==='GRAVADO'?round(gross*100n,118n):gross;
      return {qty,price,off,tax,gross,full,base,vat:gross-base};
    });
    const ids:string[]=[];
    for(const [j,line] of cases.entries()){
     const r=await db.query("insert into sale_items(sale_id,product_id,quantity,unit_price,unit_discount,vat_affectation,vat_rate) values($1,$2,$3,$4,$5,$6,$7) returning id::text",
      [sale,products[j].id,decimal(line.qty,3),money(line.price),money(line.off),line.tax,line.tax==='GRAVADO'?'18.00':'0.00']);
     const itemId=r.rows[0].id;ids.push(itemId);
     const observed=(await db.query("select line_total::text,net_amount::text,vat_amount::text,unit_discount::text,round(quantity*unit_price,2)::text as full from v_sale_item_amounts where sale_item_id=$1",[itemId])).rows[0];
     expect(observed,`caso ${i}, línea ${j+1}`).toEqual({line_total:money(line.gross),net_amount:money(line.base),vat_amount:money(line.vat),unit_discount:money(line.off),full:money(line.full)});
    }
    const gross=cases.reduce((sum,x)=>sum+x.gross,0n),base=cases.reduce((sum,x)=>sum+x.base,0n);
    const total=(await db.query("select net_subtotal::text,vat_amount::text,total::text from v_sale_totals where sale_id=$1",[sale])).rows[0];
    expect(total).toEqual({net_subtotal:money(base),vat_amount:money(gross-base),total:money(gross)});
    // Se prueban los importes aplicados; no se llama a una pasarela ni se confirma la venta.
    const cash=gross/2n, received=cash+BigInt(i), remote=gross-cash;
    const input=parseConfirm({receiptType:'BOLETA',itemIds:ids,payments:[
      {method:'EFECTIVO',amount:money(cash),cashReceived:money(received)},
      {method:modes[i%3],amount:money(remote),verified:true},
    ]});
    expect(()=>validatePaymentTotal(input,total.total,null)).not.toThrow();
    const parsed=input.payments[0]!;
    expect(BigInt(parsed.cashReceived!-parsed.amount)).toBe(BigInt(i));
    const expectedCash=1500n+cash, difference=BigInt(i%3-1);
    expect(cashDifference(money(expectedCash+difference),money(expectedCash))).toBe(money(difference));
    checked++;
   }
   expect(checked).toBe(100);
  }finally{await db.query('ROLLBACK');await db.end();}
 },30000);
});
