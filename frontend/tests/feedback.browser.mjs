import assert from 'node:assert/strict';
import test from 'node:test';
import {chromium,firefox,webkit} from 'playwright';

const baseURL=process.env.MINIMARKET_BROWSER_URL;
const password=process.env.DEV_SEED_PASSWORD;
const engine=process.env.MINIMARKET_BROWSER_ENGINE||'chromium';
const engineMap={chromium,firefox,webkit};

async function contrast(card){
 const colors=await card.evaluate(root=>{
  const fg=getComputedStyle(root.querySelector('.feedback-title strong')).color;
  const bg=getComputedStyle(root).backgroundColor;
  const draw=(color)=>color.match(/[\d.]+/g).slice(0,3).map(x=>Number(x)/255);
  const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
  const lum=color=>draw(color).map(linear).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
  const values=[lum(fg),lum(bg)].sort((a,b)=>b-a);
  return {ratio:(values[0]+.05)/(values[1]+.05),sig:root.querySelector('svg').innerHTML};
 });
 assert.ok(colors.ratio>=4.5,`actual feedback text contrast: ${colors.ratio}`);
 return colors.sig;
}
function feedback(page,tone,title){return page.locator(`.feedback[data-feedback="${tone}"]`).filter({has:page.getByText(title,{exact:true})})}
async function login(browser,user){
 const ctx=await browser.newContext({baseURL,viewport:{width:390,height:844},deviceScaleFactor:2});
 const page=await ctx.newPage();
 page.setDefaultTimeout(12_000);
 await page.goto('/login');
 await page.locator('#login-username').fill(user);
 await page.locator('#login-password').fill(password);
 await page.locator('form button[type=submit]').click();
 await page.locator('.workspace-shell').waitFor();
 return {ctx,page};
}
async function chooseEnglish(page){
 await page.locator('.artico-lang-trigger').click();
 await page.getByRole('option',{name:/English/}).click();
 await page.waitForFunction(()=>document.documentElement.lang==='en');
}
test('feedback distinguishes blocked cash, stock, disconnect, and confirmed receipt in ES/EN',
 {skip:!baseURL||!password,timeout:90_000},async()=>{
 const explicit=process.env.MINIMARKET_CHROMIUM_PATH;
 const browser=await engineMap[engine].launch(engine==='chromium'&&explicit?{executablePath:explicit,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
 try{
  const warehouse=await login(browser,'almacenero');
  const token=await warehouse.page.evaluate(()=>JSON.parse(sessionStorage.getItem('minimarket.session')).token);
  const headers={Authorization:'Bearer '+token};
  const opts=await (await warehouse.ctx.request.get('/api/stock-receipts/options',{headers})).json();
  const product=opts.products.find(p=>!p.tracksExpiration&&p.status==='ACTIVO'&&Number(p.stock)===0);
  assert.ok(product);
  const draft=await warehouse.ctx.request.post('/api/stock-receipts',{headers,data:{
   supplierId:opts.suppliers[0].id,documentType:null,documentNumber:null,notes:null,
   items:[{productId:product.id,quantity:5,unitCost:6}],
  }});
  assert.ok(draft.ok());
  await warehouse.page.goto('/entradas/'+(await draft.json()).id);
  await warehouse.page.getByRole('button',{name:'Confirmar entrada',exact:true}).click();
  await warehouse.page.getByRole('dialog').getByRole('button',{name:'Confirmar entrada',exact:true}).click();
  const received=feedback(warehouse.page,'success','Recepción confirmada');
  await received.getByRole('status').getByText('Entrada confirmada. El stock y el costo promedio se actualizaron.',{exact:true}).waitFor();
  const green=await contrast(received);
  await chooseEnglish(warehouse.page);
  await feedback(warehouse.page,'success','Goods receipt confirmed').waitFor();
  await warehouse.ctx.close();

  const cash=await login(browser,'cajero');
  await cash.page.goto('/turnos-caja');
  const select=cash.page.locator('#cash-register-select');
  await select.locator('option').nth(1).waitFor({state:'attached'});
  await select.selectOption({index:1});
  const amount=cash.page.locator('#cash-shift-amount');
  await amount.fill('30');
  await cash.page.getByRole('button',{name:'Revisar apertura',exact:true}).click();
  await cash.page.getByRole('dialog').getByRole('button',{name:'Abrir turno',exact:true}).click();
  await cash.page.getByRole('heading',{name:'Turno abierto',exact:true}).waitFor();
  await amount.fill('29.50');
  const blocked=feedback(cash.page,'error','No se puede cerrar el turno');
  await blocked.getByRole('status').getByText(/0[.,]50.*Revisa el arqueo/).waitFor();
  assert.ok((await amount.getAttribute('aria-describedby')).includes('cash-count-difference'));
  assert.equal(await cash.page.getByRole('button',{name:'Revisar cierre',exact:true}).isDisabled(),true);
  const red=await contrast(blocked);

  await cash.page.goto('/ventas/nueva');
  const lookup=cash.page.getByRole('searchbox',{name:'Buscar producto'});
  await lookup.fill(product.code);
  const card=cash.page.locator('.sale-product').filter({has:cash.page.getByText(product.name,{exact:true})});
  const add=card.getByRole('button',{name:'Agregar: '+product.name,exact:true});
  await card.getByText(/Stock vendible:.*5/).waitFor();
  await add.click();
  await cash.page.locator('input[id^="sale-qty-"]').fill('7');
  const warn=card.locator('[data-feedback=warning]');
  await warn.getByText('Existencias insuficientes',{exact:true}).waitFor();
  await warn.getByText(/Cantidad solicitada: 8.*Disponible: 5/).waitFor();
  assert.equal(await add.isDisabled(),true);assert.equal(await warn.getByRole('alert').count(),0);
  assert.equal(await add.getAttribute('aria-describedby'),await warn.getAttribute('id'));
  const amber=await contrast(warn);
  await chooseEnglish(cash.page);
  await warn.getByText('Insufficient stock',{exact:true}).waitFor();
  await warn.getByText(/Requested: 8.*Available: 5/).waitFor();
  await cash.ctx.setOffline(true);
  const offline=feedback(cash.page,'connection','Connection interrupted');
  await offline.getByRole('alert').getByText(/No further operations will be sent/).waitFor();
  const blue=await contrast(offline);
  assert.equal(new Set([red,amber,blue,green]).size,4,'icons must remain distinguishable without color');
  for(const [width,height] of [[320,844],[390,844],[768,1024],[1024,768],[1440,1000]]){
   await cash.page.setViewportSize({width,height});
   const measured=await cash.page.evaluate(()=>({width:document.documentElement.scrollWidth,scale:visualViewport.scale}));
   assert.deepEqual(measured,{width,scale:1});
  }
  await cash.ctx.close();
 }finally{await browser.close()}
});
