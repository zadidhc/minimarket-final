import assert from 'node:assert/strict';
import test from 'node:test';
import {chromium,firefox,webkit} from 'playwright';

const baseURL=process.env.MINIMARKET_BROWSER_URL;
const password=process.env.DEV_SEED_PASSWORD;
const engine=process.env.MINIMARKET_BROWSER_ENGINE??'chromium';
const opts=process.env.MINIMARKET_CHROMIUM_PATH&&engine==='chromium'?{executablePath:process.env.MINIMARKET_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']}:{};
const routes={chromium,firefox,webkit};

test('real receipt remains unsent offline and a lost confirmation is resolved by GET without re-submission',{skip:!baseURL||!password,timeout:100_000},async()=>{
 const browser=await routes[engine].launch(opts);
 const context=await browser.newContext({baseURL,viewport:{width:390,height:844},deviceScaleFactor:2});
 try{
  const page=await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto('/login');
  await page.locator('#login-username').fill('almacenero');await page.locator('#login-password').fill(password);
  await page.locator('form button[type=submit]').click();await page.locator('.workspace-shell').waitFor();
  const load=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock-receipts/options');
  await page.goto('/entradas/nueva');
  const options=await (await load).json();
  await page.locator('#entry-supplier').selectOption(options.suppliers[0].id);
  await page.getByRole('combobox',{name:'Tipo de documento'}).selectOption('');
  await page.locator('#entry-picker').selectOption(options.products.find(p=>!p.tracksExpiration).id);
  await page.locator('.entry-picker-row').getByRole('button',{name:'Agregar producto',exact:true}).click();
  await page.locator('#line-qty-0').fill('4');await page.locator('#line-cost-0').fill('6');
  let drafts=0,confirmations=0;
  page.on('request',req=>{
    if(req.method()!=='POST')return;
    const path=new URL(req.url()).pathname;
    if(path==='/api/stock-receipts')drafts++;
    if(/^\/api\/stock-receipts\/\d+\/confirm$/.test(path))confirmations++;
  });
  const notice=page.locator('.connection-notice');
  const save=page.getByRole('button',{name:'Revisar y confirmar',exact:true});
  await context.setOffline(true);
  await notice.getByText(/Se perdió la conexión/).waitFor();
  await page.waitForFunction(()=>document.activeElement?.classList.contains('connection-notice'));
  assert.equal(await save.isDisabled(),true);
  await page.locator('form.entry-form').evaluate(form=>form.requestSubmit());
  assert.equal(drafts,0);
  await context.setOffline(false);
  await notice.getByText(/Conexión recuperada/).waitFor();
  assert.equal(drafts,0,'restoring connection must never replay or submit the form');
  const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock-receipts'&&r.request().method()==='POST');
  await save.click();
  const draft=await (await saved).json();
  assert.equal(draft.status,'PENDIENTE');
  await page.waitForURL(u=>u.pathname==='/entradas/'+draft.id);
  let dropped=false,blockDetail=false,committed;
  await page.route('**/api/stock-receipts/'+draft.id,route=>{
    if(blockDetail)return route.abort('connectionreset');
    return route.continue();
  });
  await page.route('**/api/stock-receipts/'+draft.id+'/confirm',async route=>{
    assert.equal(route.request().method(),'POST');
    assert.equal(dropped,false,'never send the same mutation twice');
    const serverResponse=await route.fetch();
    assert.ok(serverResponse.ok());
    committed=await serverResponse.json();
    blockDetail=true;dropped=true;
    await route.abort('connectionreset');
  });
  const confirm=page.getByRole('button',{name:'Confirmar entrada',exact:true});
  await confirm.click();
  await page.getByRole('dialog').getByRole('button',{name:'Confirmar entrada',exact:true}).click();
  await notice.getByText(/consulta no permite confirmar/).waitFor();
  assert.equal(committed.status,'RECIBIDA','the actual backend committed before dropping acknowledgment');
  assert.equal(await confirm.isDisabled(),true);
  assert.equal(await page.getByText('Entrada confirmada. El stock y el costo promedio se actualizaron.',{exact:true}).count(),0);
  let marker=await page.evaluate(()=>sessionStorage.getItem('minimarket.write-guard.v1'));
  assert.match(marker,new RegExp('/api/stock-receipts/'+draft.id+'/confirm'));
  assert.doesNotMatch(marker,/supplierId|unitCost|Authorization/);
  assert.equal(confirmations,1);
  blockDetail=false;
  const read=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock-receipts/'+draft.id&&r.request().method()==='GET');
  await notice.getByRole('button',{name:'Comprobar conexión y resultado'}).click();
  const received=await (await read).json();
  assert.equal(received.status,'RECIBIDA');assert.equal(received.movements.length,1);
  await notice.getByText(/Se verificó el estado registrado/).waitFor();
  await page.getByText(/Esta entrada está confirmada y su información es histórica/).waitFor();
  marker=await page.evaluate(()=>sessionStorage.getItem('minimarket.write-guard.v1'));
  assert.deepEqual(JSON.parse(marker),[]);
  assert.equal(drafts,1);assert.equal(confirmations,1);
  await page.locator('.artico-lang-trigger').click();
  await page.getByRole('option',{name:/English/}).click();
  await page.setViewportSize({width:320,height:844});
  await context.setOffline(true);
  await notice.getByText(/Connection to the server was lost/).waitFor();
  for(const [width,height] of [[320,844],[390,844],[768,1024],[1024,768],[1440,1000]]){
    await page.setViewportSize({width,height});
    const measure=await page.evaluate(()=>({document:document.documentElement.scrollWidth,scale:visualViewport?.scale}));
    assert.deepEqual(measure,{document:width,scale:1});
  }
 }finally{await context.close();await browser.close()}
});

test('a lost sale payment acknowledgment never causes a second charge or checkout submission',{skip:!baseURL||!password,timeout:100_000},async()=>{
 const browser=await routes[engine].launch(opts);
 const context=await browser.newContext({baseURL,viewport:{width:390,height:844}});
 try{
  // Prepare known stock through the real warehouse API. No routes are mocked for setup.
  const warehouse=(await context.request.post('/api/auth/login',{data:{username:'almacenero',password}}));
  assert.equal(warehouse.ok(),true);
  const {token}=await warehouse.json();
  const headers={Authorization:'Bearer '+token};
  const options=await (await context.request.get('/api/stock-receipts/options',{headers})).json();
  const product=options.products.find(item=>!item.tracksExpiration);
  const receipt=await context.request.post('/api/stock-receipts',{headers,data:{supplierId:options.suppliers[0].id,documentType:null,documentNumber:null,notes:null,items:[{productId:product.id,quantity:4,unitCost:6}]}});
  assert.equal(receipt.ok(),true);
  const receiptId=(await receipt.json()).id;
  assert.equal((await context.request.post('/api/stock-receipts/'+receiptId+'/confirm',{headers})).ok(),true);

  const page=await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto('/login');
  await page.locator('#login-username').fill('cajero');await page.locator('#login-password').fill(password);
  await page.locator('form button[type=submit]').click();await page.locator('.workspace-shell').waitFor();
  await page.goto('/turnos-caja');
  const register=page.locator('#cash-register-select');
  await register.locator('option:not([disabled])').nth(1).waitFor({state:'attached'});
  await register.selectOption({index:1});
  await page.locator('#cash-shift-amount').fill('30');
  await page.getByRole('button',{name:'Revisar apertura'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Abrir turno',exact:true}).click();
  await page.getByRole('heading',{name:'Turno abierto',exact:true}).waitFor();

  await page.goto('/ventas/nueva');
  await page.locator('button[aria-label^="Agregar:"]:enabled').first().click();
  const create=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/sales'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Continuar al cobro'}).click();
  const sale=await (await create).json();
  assert.equal(sale.status,'PENDIENTE');
  await page.getByRole('heading',{name:'Cobro y comprobante'}).waitFor();
  let dropRead=false,committed,confirmCount=0;
  await page.route('**/api/sales/'+sale.id,route=>dropRead?route.abort('connectionreset'):route.continue());
  await page.route('**/api/sales/'+sale.id+'/confirm',async route=>{
    confirmCount++;
    const response=await route.fetch();
    assert.ok(response.ok());
    committed=await response.json();
    dropRead=true;
    await route.abort('connectionreset');
  });
  const button=page.getByRole('button',{name:'Confirmar venta',exact:true});
  await button.click();
  await page.getByRole('dialog').getByRole('button',{name:'Confirmar',exact:true}).click();
  const notice=page.locator('.connection-notice');
  await notice.getByText(/consulta no permite confirmar/).waitFor();
  assert.equal(committed.status,'COMPLETADA');
  assert.equal(committed.payments.length,1);
  assert.ok(committed.receipt);
  assert.equal(await button.isDisabled(),true);
  assert.equal(await page.getByRole('heading',{name:'Comprobante interno',exact:true}).count(),0);
  assert.equal(confirmCount,1);
  dropRead=false;
  await notice.getByRole('button',{name:'Comprobar conexión y resultado'}).click();
  await page.getByRole('heading',{name:'Comprobante interno',exact:true}).waitFor();
  await notice.getByText(/Se verificó el estado registrado/).waitFor();
  assert.equal(confirmCount,1,'verification must never submit or charge again');
  const auth=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('minimarket.session')).token);
  const verified=await (await context.request.get('/api/sales/'+sale.id,{headers:{Authorization:'Bearer '+auth}})).json();
  assert.equal(verified.id,sale.id);assert.equal(verified.status,'COMPLETADA');
  assert.equal(verified.payments.length,1);assert.ok(verified.receipt);
 }finally{await context.close();await browser.close()}
});
