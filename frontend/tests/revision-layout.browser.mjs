// Isolated QA login and route/viewport matrix; no production data.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
const base=process.env.MINIMARKET_BROWSER_URL;
const password=process.env.DEV_SEED_PASSWORD;
assert(base&&password,'Set MINIMARKET_BROWSER_URL and DEV_SEED_PASSWORD for the disposable QA stack.');
const compare=process.env.MINIMARKET_COMPARISON_DIR;
if(compare)assert.equal(process.env.MINIMARKET_FINAL_FIXTURE,'1','Comparisons mutate a test shift; acknowledge the disposable QA fixture.');
const engine=process.env.MINIMARKET_BROWSER_ENGINE||'chromium';
const binary=engine==='chromium'&&process.env.MINIMARKET_CHROMIUM_PATH;
const browser=await {chromium,firefox,webkit}[engine].launch(binary?{executablePath:binary,args:['--no-sandbox','--disable-dev-shm-usage']}:undefined);
if(compare)await fs.mkdir(compare,{recursive:true});
const roles={
 admin:{'/dashboard':null,'/productos':null,'/usuarios':null,'/roles':'01','/sucursales':null,'/negocio':null,'/cajas':null,'/reportes':'02','/categorias':null,'/inventario':null,'/proveedores':'05','/transferencias':null,'/clientes':null},
 almacenero:{'/almacen':null,'/inventario':null,'/entradas':'03','/precios':'04','/categorias':null,'/proveedores':null,'/transferencias':null},
 cajero:{'/cajero':null,'/ventas':null,'/comprobantes':null,'/ventas/nueva':'07','/turnos-caja':'08','/precios':'09','/clientes':null}
};
const sizes=[[1440,1000],[768,1024],[1024,768],[390,844],[320,844]];
let cases=0;const findings=[];
try{
 for(const role of Object.keys(roles))for(const locale of ['es','en']){
  const context=await browser.newContext({locale:locale==='es'?'es-PE':'en-US',viewport:{width:1440,height:1000}});
  const page=await context.newPage();page.setDefaultTimeout(8500);page.on('dialog',d=>d.accept());
  await page.addInitScript(locale=>{localStorage.setItem('minimarket.locale',locale)},locale);
  await page.goto(base+'/login');
  if(compare&&engine==='chromium'&&role==='admin'&&locale==='es'){
   await page.locator('#login-username').fill('admin');
   await page.locator('input[type=password]').fill('ClaveIncorrectaDeQA');
   await page.locator('button[type=submit]').click();
   await page.getByText('Revisa el inicio de sesión',{exact:true}).waitFor();
   await page.screenshot({path:join(compare,'06.png')});
  }
  await page.locator('#login-username').fill(role);
  await page.locator('input[type=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(url=>url.pathname!=='/login');
  if(compare&&engine==='chromium'&&role==='cajero'&&locale==='es'){
   await page.goto(base+'/turnos-caja');
   await page.getByRole('heading',{name:/^(Sin turno abierto|Turno abierto)$/}).waitFor();
   if(await page.getByRole('heading',{name:'Sin turno abierto',exact:true}).isVisible()){
    await page.getByLabel('Efectivo inicial (PEN)').fill('20');
    await page.getByRole('button',{name:'Revisar apertura',exact:true}).click();
    await page.getByRole('button',{name:'Abrir turno',exact:true}).click();
    await page.getByRole('heading',{name:'Turno abierto',exact:true}).waitFor();
   }
  }
  for(const [path,id] of Object.entries(roles[role])){
   if(process.env.MINIMARKET_CHANGED_ONLY==='1'&&!id)continue;
   await page.setViewportSize({width:1440,height:1000});
   await page.goto(base+path);
   await page.locator('#artico-content h1').first().waitFor();
   assert.equal(new URL(page.url()).pathname,path,role+' '+locale);
   await page.waitForFunction(()=>!document.querySelector('.loading-state'),{},{timeout:5000}).catch(()=>{});
   if(compare&&engine==='chromium'&&locale==='es'&&id){
    if(id==='01'){
     await page.getByRole('button',{name:/^CAJERO/i}).first().click().catch(()=>{});
    }
    if(id==='07'||id==='09'||id==='04')await page.waitForSelector('.product-stock',{timeout:5000}).catch(()=>{});
    if(id==='07'){
     const add=page.getByRole('button',{name:'Agregar: QA Producto por unidad',exact:true});
     if(await add.isEnabled().catch(()=>false))await add.click();
    }
    await page.screenshot({path:join(compare,id+'.png')});
    if(id==='07')await page.reload();
   }
   for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    const v=await page.evaluate(()=>new Promise(resolve=>{
     const measure=()=>resolve({
      overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),
      client:document.documentElement.clientWidth,zoom:visualViewport?.scale??1,
      title:document.querySelector('#artico-content h1')?.textContent
     });
     // Some headless engines throttle animation frames in background tabs.
     const fallback=setTimeout(measure,150);
     requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(fallback);measure()}));
    }));
    cases++;
    if(v.overflow>width||v.client!==width||v.zoom!==1||!v.title){findings.push({role,locale,path,width,height,...v});console.log('DEFECT',findings.at(-1))}
   }
  }
  if(compare&&engine==='chromium'&&role==='cajero'&&locale==='es'){
   await page.goto(base+'/turnos-caja');
   await page.getByRole('heading',{name:'Turno abierto',exact:true}).waitFor();
   await page.getByLabel('Efectivo contado (PEN)').fill('20');
   await page.getByRole('button',{name:'Revisar cierre',exact:true}).click();
   await page.getByRole('button',{name:'Cerrar turno',exact:true}).click();
   await page.getByRole('heading',{name:'Sin turno abierto',exact:true}).waitFor();
  }
  console.log(JSON.stringify({role,locale,cases}));
  await context.close();
 }
 console.log(JSON.stringify({engine,browser:browser.version(),cases,findings}));
 assert.equal(findings.length,0);
} finally {await browser.close()}
