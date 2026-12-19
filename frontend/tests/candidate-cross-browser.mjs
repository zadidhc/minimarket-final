// Run only against a dedicated PostgreSQL-backed development stack with the demo users.
// Set MINIMARKET_BROWSER_ENGINE to firefox or webkit; the workspace test covers general navigation.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {firefox,webkit} from 'playwright';

const baseURL=process.env.MINIMARKET_BROWSER_URL;
const password=process.env.DEV_SEED_PASSWORD;
const engine=process.env.MINIMARKET_BROWSER_ENGINE||'firefox';
const engines={firefox,webkit};
const sizes=[[1440,1000],[768,1024],[1024,768],[390,844],[320,844]];
const copies={
 es:{
  category:'Nueva categoría',saveCategory:'Guardar categoría',viewCategory:'Detalle de categoría',editCategory:'Editar categoría',save:'Guardar cambios',
  register:'Nueva caja',makeRegister:'Registrar caja',editRegister:'Editar caja',assignCashiers:'Asignar cajeros',assign:'Asignar caja',
  registerSaved:'Caja registrada correctamente.',assigned:'Cajero asignado correctamente.',
  roles:'Roles y permisos',reviewRole:'Revisar cambios',roleSaved:'Perfil actualizado.',profile:/^ALMACENERO/i,
  inventory:'Registrar movimiento de inventario',preview:'Revisar y confirmar',confirm:'Confirmar movimiento',movementSaved:/Movimiento registrado/,
  reports:'Reportes',inventoryReport:'Inventario',apply:'Aplicar filtros',pdf:'Descargar PDF',xlsx:'Descargar Excel (.xlsx)',
 },
 en:{
  category:'New category',saveCategory:'Save category',viewCategory:'Category details',editCategory:'Edit category',save:'Save changes',
  register:'New register',makeRegister:'Create register',editRegister:'Edit register',assignCashiers:'Assign cashiers',assign:'Assign register',
  registerSaved:'Register created successfully.',assigned:'Cashier assigned successfully.',
  roles:'Roles & permissions',reviewRole:'Review changes',roleSaved:'Profile updated.',profile:/^WAREHOUSE OPERATOR/i,
  inventory:'Record inventory movement',preview:'Review and confirm',confirm:'Confirm movement',movementSaved:/Movement recorded/,
  reports:'Reports',inventoryReport:'Inventory',apply:'Apply filters',pdf:'Download PDF',xlsx:'Download Excel (.xlsx)',
 },
};
const heading=(page,name)=>page.getByRole('heading',{name,exact:true});
const button=(page,name)=>page.getByRole('button',{name,exact:typeof name==='string'});
async function key(page,name){
 const target=button(page,name);
 await target.click({trial:true});
 await target.press('Enter');
}
async function focused(locator){
 return locator.evaluate(el=>new Promise(resolve=>{
  const until=performance.now()+1000;
  const check=()=>el===document.activeElement||performance.now()>until ? resolve(el===document.activeElement) : requestAnimationFrame(check);
  check();
 }));
}
async function scope(page,label){
 for(const [width,height] of sizes){
  await page.setViewportSize({width,height});
  const result=await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({
   width:document.documentElement.clientWidth,
   overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),
   height:window.innerHeight,
   zoom:window.visualViewport?.scale??1,
  })))));
  const offenders=result.overflow>width?await page.evaluate(viewport=>[...document.querySelectorAll('#artico-content *')].flatMap(el=>{
   const rect=el.getBoundingClientRect();
   if(!rect.width||!rect.height||rect.right<=viewport+.75)return [];
   const table=el.closest('.entry-table');
   if(table&&table.getBoundingClientRect().right<=viewport+.75)return [];
   return [{tag:el.tagName,id:el.id,class:el.className?.baseVal??el.className,right:Math.round(rect.right),width:Math.round(rect.width),
    text:el.children.length?undefined:el.textContent?.trim().slice(0,88)}];
  }).slice(0,16),width):[];
  assert.deepEqual(result,{width,overflow:width,height,zoom:1},label+' '+width+'×'+height+' '+JSON.stringify(offenders));
 }
}
function auth(token){return {Authorization:'Bearer '+token};}
async function j(response){
 assert.ok(response.ok(),response.status()+' '+await response.text());
 return response.json();
}
async function login(browser,username){
 const context=await browser.newContext({baseURL,acceptDownloads:true});
 const page=await context.newPage();
 page.on('dialog',dialog=>{void (dialog.type()==='beforeunload'?dialog.accept():dialog.dismiss());});
 page.setDefaultTimeout(10000);
 await page.goto('/login');
 await page.locator('#login-username').fill(username);
 await page.locator('#login-password').fill(password);
 await page.locator('button[type=submit]').click();
 await page.locator('#artico-content').waitFor();
 const data=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('minimarket.session')||'null'));
 assert.ok(data?.token,username+' login');
 return {context,page,token:data.token,user:data.user};
}
async function language(page,locale) {
 await page.evaluate(value=>localStorage.setItem('minimarket.locale',value),locale);
 await page.reload();
 assert.equal(await page.locator('html').getAttribute('lang'),locale==='es'?'es-PE':'en');
}

test('candidata operativa: flujos de cinco módulos en ES/EN y cinco tamaños', {skip:!baseURL||!password,timeout:180000}, async t=>{
 assert.ok(engines[engine],engine);
 const browser=await engines[engine].launch();
 t.diagnostic(engine+' '+browser.version());
 const admin=await login(browser,'admin');
 const wh=await login(browser,'almacenero');
 const {page}=admin;
 let roleBackup;
 try{
  for(const locale of (process.env.MINIMARKET_QA_LOCALES||'es,en').split(',')){
   const l=copies[locale];
   const tag=randomUUID().slice(0,7);
   const categoryName='QA cross category '+tag;
   const productCode='QA-X-'+tag;
   await language(page,locale);
   await language(wh.page,locale);
   await t.test(locale+' categorías: alta, recarga, edición y prefijo estable',async()=>{
    await page.goto('/categorias/nuevo');await heading(page,l.category).waitFor();
    await scope(page,locale+' new category');
    await page.locator('#category-name').fill(categoryName);
    await page.locator('#category-description').fill('Revisión de navegador aislada');
    const create=page.waitForResponse(res=>res.request().method()==='POST'&&new URL(res.url()).pathname==='/api/categories');
    await key(page,l.saveCategory);
    const category=await j(await create);
    assert.ok(category.codePrefix);
    await heading(page,l.viewCategory).waitFor();
    await page.reload();await heading(page,categoryName).waitFor();
    await key(page,l.editCategory);await heading(page,l.editCategory).waitFor();
    await page.locator('#category-name').fill(categoryName+' editada');
    const edit=page.waitForResponse(res=>res.request().method()==='PUT'&&new URL(res.url()).pathname==='/api/categories/'+category.id);
    await key(page,l.save);
    const updated=await j(await edit);
    assert.equal(updated.codePrefix,category.codePrefix);
    await heading(page,categoryName+' editada').waitFor();
   });

   await t.test(locale+' cajas: asignar a cajero de su sucursal y consultar tras recargar',async()=>{
    await page.goto('/cajas');await key(page,l.register);await heading(page,l.register).waitFor();
    await scope(page,locale+' new register');
    await page.locator('#register-branchId').selectOption(admin.user.branchId);
    await page.locator('#register-code').fill(productCode);
    await page.locator('#register-name').fill('QA cross register '+tag);
    await key(page,l.makeRegister);
    await page.getByRole('status').filter({hasText:l.registerSaved}).waitFor();
    await key(page,l.assignCashiers+': QA cross register '+tag);
    await heading(page,l.assignCashiers).waitFor();
    await scope(page,locale+' cashier assignments');
    await key(page,l.assign+': Diego Caja');
    const dialog=page.getByRole('dialog');
    await dialog.waitFor(); await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    assert.equal(await focused(button(page,l.assign+': Diego Caja')),true);
    await key(page,l.assign+': Diego Caja');
    await key(page,l.assign);
    await page.getByRole('status').filter({hasText:l.assigned}).waitFor();
    await page.reload();await key(page,l.assignCashiers+': QA cross register '+tag);
    await page.getByRole('button',{name:/^(Retirar asignación|Remove assignment): Diego Caja$/}).waitFor();
   });

   await t.test(locale+' stock: apertura, conteo físico y mermas con saldos persistidos',async()=>{
    const catalog=await j(await admin.context.request.get('/api/categories',{headers:auth(admin.token)}));
    assert.ok(catalog.length);
    const product=await j(await admin.context.request.post('/api/products',{headers:auth(admin.token),data:{
     categoryId:catalog[0].id,name:'QA cross stock '+tag,unitOfMeasure:'NIU',salePrice:4.5,tracksExpiration:true,defaultVatAffectation:'GRAVADO',
    }}));
    const warehouse=wh.page;
    await warehouse.goto('/inventario/movimiento');await heading(warehouse,l.inventory).waitFor();
    await warehouse.getByRole('searchbox').fill(product.name);
    await warehouse.locator('#inventory-product').locator('option',{hasText:product.name}).waitFor({state:'attached'});
    await warehouse.locator('#inventory-product').selectOption(product.id);
    const op=warehouse.locator('#inventory-operation');
    await op.waitFor();
    await op.selectOption('initial');
    await warehouse.locator('#inventory-cost').fill('1.25');
    await warehouse.locator('[id^="inventory-lot-code-"]').fill('QA-EXPIRED-'+tag);
    await warehouse.locator('[id^="inventory-date-"]').fill('2020-12-31');
    await warehouse.locator('input[id^="inventory-qty-"]').fill('10');
    const apply=async()=>{
     const result=warehouse.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/workspace/inventory/movements');
     await key(warehouse,l.preview);
     await warehouse.getByRole('dialog').waitFor();
     await key(warehouse,l.confirm);
     const confirmed=await j(await result);
     await warehouse.getByRole('status').filter({hasText:l.movementSaved}).waitFor();
     return confirmed.plan;
    };
    assert.equal(Number((await apply()).after),10);
    async function selectMovement(operation,quantity){
     await warehouse.goto('/inventario/movimiento');
     await warehouse.getByRole('searchbox').fill(product.name);
     await warehouse.locator('#inventory-product').locator('option',{hasText:product.name}).waitFor({state:'attached'});
     await warehouse.locator('#inventory-product').selectOption(product.id);
     await op.selectOption(operation);
     await warehouse.locator('[id^="inventory-lot-id-"]').selectOption({index:1});
     await warehouse.locator('input[id^="inventory-qty-"]').fill(String(quantity));
    }
    await selectMovement('count',8);
    await scope(warehouse,locale+' physical count');
    assert.equal(Number((await apply()).after),8);
    await selectMovement('damaged',1);
    await scope(warehouse,locale+' damage write-off');
    assert.equal(Number((await apply()).after),7);
    await selectMovement('expired',1);
    await scope(warehouse,locale+' expiry write-off');
    assert.equal(Number((await apply()).after),6);
    const saved=await j(await wh.context.request.get('/api/workspace/inventory/'+product.id+'/control',{headers:auth(wh.token)}));
    assert.equal(Number(saved.snapshot.stock),6);
    assert.deepEqual(saved.history.map(row=>row.reason).slice(0,4),['MERMA_VENCIMIENTO','MERMA_ROTURA','DIFERENCIA_CONTEO','INVENTARIO_INICIAL']);
   });

   await t.test(locale+' roles: revisar y guardar un cambio reversible con teclado',async()=>{
    const before=await j(await admin.context.request.get('/api/admin/role-access',{headers:auth(admin.token)}));
    const warehouse=before.roles.find(row=>row.name==='ALMACENERO');
    assert.ok(before.writable&&warehouse);
    roleBackup=warehouse;
    await page.goto('/roles');await heading(page,l.roles).waitFor();
    await key(page,l.profile);
    await scope(page,locale+' permissions editor');
    await page.locator('#role-profile-description').fill('QA '+tag);
    await key(page,l.reviewRole);await page.getByRole('dialog').waitFor();
    await scope(page,locale+' confirm permissions');
    await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(await focused(button(page,l.reviewRole)),true);
    await key(page,l.reviewRole);
    await key(page,locale==='es'?'Guardar permisos':'Save permissions');
    await page.getByRole('status').filter({hasText:l.roleSaved}).waitFor();
    const latest=await j(await admin.context.request.get('/api/admin/role-access',{headers:auth(admin.token)}));
    const saved=latest.roles.find(row=>row.id===warehouse.id);
    assert.equal(saved.description,'QA '+tag);
    assert.deepEqual(saved.grants,warehouse.grants);
    await j(await admin.context.request.put('/api/admin/role-access/'+warehouse.id,{headers:auth(admin.token),data:{
     revision:saved.revision,description:warehouse.description??'',grants:warehouse.grants,
    }}));
    roleBackup=null;
   });

   await t.test(locale+' reportes: filtros y descargas reales PDF y XLSX',async()=>{
    const categories=await j(await admin.context.request.get('/api/categories',{headers:auth(admin.token)}));
    const product=await j(await admin.context.request.post('/api/products',{headers:auth(admin.token),data:{
     categoryId:categories[0].id,name:'QA cross report '+tag,unitOfMeasure:'NIU',salePrice:4.5,tracksExpiration:false,defaultVatAffectation:'GRAVADO',
    }}));
    const seed={productId:product.id,operation:'initial',quantity:'1',unitCost:'1.25'};
    const preview=await j(await wh.context.request.post('/api/workspace/inventory/movements/preview',{headers:auth(wh.token),data:seed}));
    await j(await wh.context.request.post('/api/workspace/inventory/movements',{headers:auth(wh.token),data:{...seed,expected:preview.expected}}));
    await page.goto('/reportes');await heading(page,l.reports).waitFor();
    await key(page,l.inventoryReport);
    const filter=page.locator('#report-product');
    await filter.fill(product.name);
    await key(page,l.apply);
    await page.locator('#operational-report-results').waitFor();
    const singular=locale==='es'?'1 registro en esta página':'1 record on this page';
    await page.locator('.report-paging [role=status]').filter({hasText:singular}).waitFor();
    let layoutFailure;
    try { await scope(page,locale+' report results'); } catch(error){ layoutFailure=error; }
    for(const [control,suffix,magic] of [[l.pdf,'.pdf','25504446'],[l.xlsx,'.xlsx','504b0304']]){
     await button(page,control).click({trial:true});
     const event=page.waitForEvent('download');
     await key(page,control);
     const file=await event;
     assert.ok(file.suggestedFilename().endsWith(suffix));
     const bytes=await readFile(await file.path());
     assert.equal(bytes.subarray(0,4).toString('hex'),magic);
    }
    if(layoutFailure)throw layoutFailure;
   });
  }
 }finally{
  if(roleBackup){
   const state=await j(await admin.context.request.get('/api/admin/role-access',{headers:auth(admin.token)}));
   const latest=state.roles.find(r=>r.id===roleBackup.id);
   if(latest&&latest.revision!==roleBackup.revision)await admin.context.request.put('/api/admin/role-access/'+latest.id,{headers:auth(admin.token),data:{
    revision:latest.revision,description:roleBackup.description??'',grants:roleBackup.grants,
   }});
  }
  await browser.close();
 }
});
