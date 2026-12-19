import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {Client} from 'pg';
import {strFromU8,unzipSync} from 'fflate';
import {createApp} from '../src/app.js';
import {getPrismaClient,disconnectPrismaClient} from '../src/shared/infrastructure/prisma/prismaClient.js';
import {REPORT_TYPES,type ReportResult} from '../src/modules/reports/application/Reports.js';

const url=process.env.RECEIPTS_IT_DATABASE_URL;
const secret=process.env.DEV_SEED_PASSWORD;
const complete=url&&secret?describe:describe.skip;
complete('RF-20 · reportes HTTP y exportación desde PostgreSQL aislado',()=>{
 let db:Client,server:Server,origin:string,admin:string,cashier:string,warehouse:string,branch:string,dest:string,external:string,user:string,product:string,other:string,shift:string;
 const original={DATABASE_URL:process.env.DATABASE_URL,PERSISTENCE:process.env.PERSISTENCE,AUTH_SECRET:process.env.AUTH_SECRET};
 const opts=(token=admin)=>({headers:{Authorization:'Bearer '+token}});
 const request=(tail:string,token=admin)=>fetch(origin+'/api/admin/reports'+tail,opts(token));
 const view=async(tail:string)=>{
  const result=await request('?'+tail);
  expect(result.status).toBe(200);
  return await result.json() as ReportResult;
 };
 const sqlId=async(statement:string,values:unknown[]=[])=>String((await db.query(statement,values)).rows[0].id);
 async function login(username:string){
  const resp=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:secret})});
  expect(resp.status).toBe(200);
  return (await resp.json() as {token:string}).token;
 }
 async function sale(when:string,buyer:string|null,prod=product,quantity=1){
  const id=await sqlId(`INSERT INTO sales(cash_shift_id,customer_id,occurred_at,status) VALUES($1,$2,$3,'COMPLETADA') RETURNING id`,[shift,buyer,when]);
  await db.query(`INSERT INTO sale_items(sale_id,product_id,quantity,unit_price,unit_discount,vat_affectation,vat_rate)
    VALUES($1,$2,$3,10.00,0,'GRAVADO',18.00)`,[id,prod,quantity]);
  return id;
 }
 beforeAll(async()=>{
  process.env.DATABASE_URL=url!;process.env.PERSISTENCE='prisma';process.env.AUTH_SECRET??='reports-local-tests-secret-minimum-32-chars';
  db=new Client({connectionString:url!});await db.connect();
  getPrismaClient(url);
  server=await new Promise<Server>(resolve=>{const started=createApp().listen(0,'127.0.0.1',()=>resolve(started))});
  origin='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  [admin,cashier,warehouse]=await Promise.all([login('admin'),login('cajero'),login('almacenero')]) as [string,string,string];
  branch=await sqlId("SELECT id FROM branches WHERE code='PRINCIPAL'");
  user=await sqlId("SELECT id FROM users WHERE username='cajero'");
  dest=await sqlId(`INSERT INTO branches(business_id,code,name,address)
    SELECT business_id,'QA-RPT-SUR','QA reporte sur','Prueba' FROM branches WHERE id=$1 RETURNING id`,[branch]);
  product=await sqlId(`INSERT INTO products(category_id,code,name,sale_price)
    SELECT MIN(id),'QA-RPT-01','=Artículo literal',10.00 FROM categories RETURNING id`);
  other=await sqlId(`INSERT INTO products(category_id,code,name,sale_price)
    SELECT MIN(id),'QA-RPT-02','Otro artículo',10.00 FROM categories RETURNING id`);
  await db.query("INSERT INTO inventories(branch_id,product_id,quantity_on_hand,minimum_stock,average_unit_cost) VALUES($1,$2,7,3,2.5000),($3,$2,4,1,2.2500)",[branch,product,dest]);
  shift=await sqlId(`INSERT INTO cash_shifts(cash_register_id,user_id,opened_at,closed_at,opening_cash,counted_cash)
    SELECT id,$1,'2026-01-11T08:00:00-05','2026-01-11T23:59:59-05',20,27 FROM cash_registers WHERE branch_id=$2 ORDER BY id LIMIT 1 RETURNING id`,[user,branch]);
  const dni=await sqlId("SELECT id FROM customers WHERE document_type='DNI' ORDER BY id LIMIT 1");
  const prefix='2099999888';
  const check=(11-[5,4,3,2,7,6,5,4,3,2].reduce((sum,weight,i)=>sum+weight*Number(prefix[i]),0)%11)%10;
  const buyer=await sqlId("INSERT INTO customers(document_type,document_number,legal_name) VALUES('RUC',$1,'QA empresa') RETURNING id",[prefix+check]);
  const doubtful=await sqlId("INSERT INTO customers(document_type,document_number,legal_name) VALUES('RUC',$1,'QA por verificar') RETURNING id",[prefix+((check+1)%10)]);
  const matched=await sale('2026-01-11T23:59:50-05',dni,product,2);
  await db.query(`INSERT INTO payments(sale_id,amount,payment_method,cash_received)
    VALUES($1,7,'EFECTIVO',10),($1,23,'TARJETA',NULL)`,[matched]);
  await db.query(`INSERT INTO sale_items(sale_id,product_id,quantity,unit_price,unit_discount,vat_affectation,vat_rate)
    VALUES($1,$2,1,10.00,0,'GRAVADO',18.00)`,[matched,other]);
  await sale('2026-01-11T15:00:00-05',buyer);
  await sale('2026-01-11T14:00:00-05',doubtful);
  await sale('2026-01-11T13:00:00-05',null);
  await sale('2026-01-12T00:00:00-05',dni);
  const receipt=await sqlId(`INSERT INTO stock_receipts(branch_id,supplier_id,user_id,received_at,status)
    SELECT $1,id,$2,'2026-01-11T12:00:00-05','PENDIENTE' FROM suppliers ORDER BY id LIMIT 1 RETURNING id`,[branch,user]);
  await db.query('INSERT INTO stock_receipt_items(stock_receipt_id,product_id,quantity,unit_cost) VALUES($1,$2,2,3.2500)',[receipt,product]);
  const transfer=await sqlId(`INSERT INTO stock_transfers(origin_branch_id,destination_branch_id,user_id,occurred_at,status)
    VALUES($1,$2,$3,'2026-01-11T12:00:00-05','PENDIENTE') RETURNING id`,[branch,dest,user]);
  await db.query('INSERT INTO stock_transfer_items(stock_transfer_id,product_id,quantity) VALUES($1,$2,1)',[transfer,product]);
 },25000);
 afterAll(async()=>{
  if(server)await new Promise<void>((res,rej)=>server.close(e=>e?rej(e):res()));
  if(db)await db.end();
  await disconnectPrismaClient();
  for(const [key,value] of Object.entries(original))if(value===undefined)delete process.env[key];else process.env[key]=value;
 });

 it('valida fechas y filtros, y rechaza consultas y archivos de otros roles',async()=>{
  for(const tail of ['?type=sales','/export?type=sales&format=pdf','/export?type=sales&format=xlsx']){
   expect((await request(tail,cashier)).status).toBe(403);
   expect((await request(tail,warehouse)).status).toBe(403);
  }
  expect((await request('?type=cash&product=algo')).status).toBe(400);
  expect((await request('?type=inventory&from=2026-01-11')).status).toBe(400);
  expect((await request('?type=sales&from=2026-02-30')).status).toBe(400);
  expect((await request('?type=sales&branchId=99999999999999999999')).status).toBe(400);
  expect((await request('/export?type=sales&format=csv')).status).toBe(400);
 });
 it('mantiene las cinco fuentes, día local Lima, códigos y segmentos reales',async()=>{
  const base='&from=2026-01-11&to=2026-01-11';
  const sales=await view('type=sales'+base+'&product=QA-RPT-01');
  expect(sales.rows.map(r=>r.segment)).toEqual(['NATURAL','JURIDICA','POR_VERIFICAR','NO_IDENTIFICADO']);
  expect(sales.rows[0]).toMatchObject({quantity:'2.000',subtotal:'16.95',vat:'3.05',total:'20.00',product:'=Artículo literal'});
  expect(sales.rows.some(r=>'document_number' in r)).toBe(false);
  expect((await view('type=sales'+base+'&segment=JURIDICA&product=QA-RPT-01')).rows).toHaveLength(1);
  expect((await view('type=sales'+base+'&segment=NATURAL&product=QA-RPT-02')).rows).toHaveLength(1);
  expect((await view('type=inventory&branchId='+branch+'&product=QA-RPT-01')).rows).toEqual([expect.objectContaining({quantity:'7.000',minimum:'3.000'})]);
  const cash=(await view('type=cash'+base+'&branchId='+branch)).rows.find(r=>r.id===shift);
  expect(cash).toMatchObject({opening:'20.00',applied:'7.00',expected:'27.00',counted:'27.00',status:'CERRADO'});
  expect((await view('type=receipts'+base+'&product=QA-RPT-01')).rows).toEqual([expect.objectContaining({status:'PENDIENTE',total:'6.50'})]);
  expect((await view('type=transfers'+base+'&branchId='+dest+'&product=QA-RPT-01')).rows).toEqual([expect.objectContaining({destination:'QA reporte sur',quantity:'1.000'})]);
 });
 it('conserva campos, registros, números y texto inerte en XLSX; entrega PDF real para los cinco tipos',async()=>{
  const folder=process.env.REPORTS_OUTPUT_DIR;
  if(folder)await mkdir(folder,{recursive:true});
  for(const type of REPORT_TYPES){
   const filtered=type==='inventory'?'&product=QA-RPT-01':'&from=2026-01-11&to=2026-01-11'+(type==='cash'?'':'&product=QA-RPT-01');
   const preview=await view('type='+type+'&lang=en'+filtered);
   expect(preview.rows.length).toBeGreaterThan(0);
   const spreadsheet=await request('/export?format=xlsx&type='+type+'&lang=en'+filtered);
   expect(spreadsheet.status).toBe(200);
   expect(spreadsheet.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
   const xlsx=await spreadsheet.arrayBuffer();
   const parts=unzipSync(new Uint8Array(xlsx));
   expect(Object.keys(parts).sort()).toEqual(['[Content_Types].xml','_rels/.rels','xl/_rels/workbook.xml.rels','xl/styles.xml','xl/workbook.xml','xl/worksheets/sheet1.xml'].sort());
   const sheet=strFromU8(parts['xl/worksheets/sheet1.xml']!);
   expect([...sheet.matchAll(/<row r="\d+">/g)]).toHaveLength(preview.rows.length+1);
   const head=sheet.match(/<row r="1">(.*?)<\/row>/)?.[1]??'';
   const labels=[...head.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map(match=>match[1]);
   expect(labels).toEqual(preview.columns.map(c=>c.label));
   expect(sheet).not.toMatch(/<f[ >]/);
   expect(strFromU8(parts['xl/_rels/workbook.xml.rels']!)).not.toContain('TargetMode="External"');
   if(type==='sales'){
    const product=String.fromCharCode(65+preview.columns.findIndex(c=>c.key==='product'));
    const total=String.fromCharCode(65+preview.columns.findIndex(c=>c.key==='total'));
    expect(sheet).toContain(`<c r="${product}2" t="inlineStr"><is><t xml:space="preserve">=Artículo literal</t>`);
    expect(sheet).toContain(`<c r="${total}2" s="2" t="n"><v>20.00</v>`);
   }
   const pdf=await request('/export?format=pdf&type='+type+'&lang=es'+filtered);
   expect(pdf.status).toBe(200);expect(pdf.headers.get('content-type')).toBe('application/pdf');
   const data=Buffer.from(await pdf.arrayBuffer());
   expect(data.subarray(0,5).toString()).toBe('%PDF-');expect(data.subarray(-20).toString()).toContain('%%EOF');
   if(folder){
    await writeFile(path.join(folder,'report-'+type+'.pdf'),data);
    await writeFile(path.join(folder,'report-'+type+'.xlsx'),Buffer.from(xlsx));
   }
  }
 });
 it('niega sucursal ajena al negocio y no filtra transferencias fuera del ámbito',async()=>{
  const business=await sqlId("INSERT INTO businesses(trade_name,legal_name,ruc,tax_regime) VALUES('QA otro','QA otro','20999999998','RMT') RETURNING id");
  external=await sqlId("INSERT INTO branches(business_id,code,name,address) VALUES($1,'QA-FUERA','QA ajena','No mostrar') RETURNING id",[business]);
  await db.query('INSERT INTO inventories(branch_id,product_id,quantity_on_hand) VALUES($1,$2,99)',[external,product]);
  try{
   expect((await request('?type=inventory&branchId='+external)).status).toBe(404);
   expect((await request('/export?type=inventory&format=xlsx&branchId='+external)).status).toBe(404);
   const all=await view('type=inventory&product=QA-RPT-01');
   expect(all.rows.some(r=>r.branch==='QA ajena')).toBe(false);
  }finally{
   await db.query('DELETE FROM inventories WHERE branch_id=$1',[external]);
   await db.query('DELETE FROM branches WHERE id=$1',[external]);
   await db.query('DELETE FROM businesses WHERE id=$1',[business]);
  }
 });
});
