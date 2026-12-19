// Run only against an isolated PostgreSQL database with the final-pos SQL fixture.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base=process.env.MINIMARKET_BROWSER_URL, password=process.env.DEV_SEED_PASSWORD;
assert(base&&password&&process.env.MINIMARKET_FINAL_FIXTURE==='1');
const binary=process.env.MINIMARKET_CHROMIUM_PATH;
const browser=await chromium.launch(binary?{executablePath:binary,args:['--no-sandbox','--disable-dev-shm-usage']}:undefined);
const page=await browser.newPage({viewport:{width:1440,height:1000}});
page.setDefaultTimeout(30000);
try {
 await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
 await page.getByLabel(/Usuario/).fill('cajero');
 await page.locator('input[type=password]').fill(password);
 await page.locator('button[type=submit]').click();
 await page.waitForURL('**/cajero');
 await page.goto(base+'/turnos-caja',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'Sin turno abierto'}).waitFor();
 await page.getByLabel('Efectivo inicial (PEN)').fill('0');
 await page.getByRole('button',{name:'Revisar apertura',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'Abrir turno',exact:true}).click();
 await page.getByRole('heading',{name:'Turno abierto',exact:true}).waitFor();

 const token=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('minimarket.session')).token);
 const authorization={Authorization:'Bearer '+token};
 async function api(path, data) {
  const response=await page.request.fetch(base+'/api'+path,{headers:authorization,...(data===undefined?{}:{method:'POST',data})});
  assert(response.ok(),await response.text());
  return response.json();
 }
 const products=await api('/products?status=ACTIVO&q=REV-UI-001&pageSize=12');
 const product=products.items.find(row=>row.code==='REV-UI-001');
 assert(product);
 const draft=await api('/sales',{items:[{productId:String(product.id),quantity:'1'}]});
 const sale=await api('/sales/'+draft.id+'/confirm',{receiptType:'BOLETA',itemIds:draft.items.map(item=>item.id),payments:[{method:'EFECTIVO',amount:draft.total,cashReceived:draft.total}]});
 assert.equal(sale.status,'COMPLETADA');
 const code=sale.receipt.series+'-'+sale.receipt.number.padStart(8,'0');

 await page.goto(base+'/comprobantes',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'Historial de comprobantes',exact:true}).waitFor();
 await page.getByRole('searchbox',{name:'Comprobante o venta'}).fill(code);
 await page.getByRole('button',{name:'Aplicar filtros',exact:true}).press('Enter');
 const link=page.getByRole('link',{name:'Ver detalle '+code,exact:true});
 await link.waitFor();
 await link.press('Enter');
 await page.getByRole('heading',{name:'Detalle del comprobante interno',exact:true}).waitFor();
 assert.equal(await page.locator('main').evaluate(el=>el===document.activeElement),true);
 await page.getByRole('button',{name:'Imprimir ticket interno',exact:true}).waitFor();
 await page.getByText('QA Producto por unidad',{exact:true}).waitFor();
 await page.getByText('Registrado',{exact:true}).waitFor();
 await page.getByText('Pendiente',{exact:true}).waitFor();

 for(const [width,height] of [[1440,1000],[1024,768],[768,1024],[390,844],[320,844]]){
  await page.setViewportSize({width,height});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
 }
 await page.evaluate(()=>{window.print=()=>{window.__cashierPrintRequests=(window.__cashierPrintRequests??0)+1;};});
 await page.getByRole('button',{name:'Imprimir ticket interno',exact:true}).press('Enter');
 assert.equal(await page.evaluate(()=>window.__cashierPrintRequests),1);
 await page.emulateMedia({media:'print'});
 assert.equal(await page.locator('.artico-topbar').isVisible(),false);
 assert.equal(await page.locator('.cashier-ticket').isVisible(),true);
 assert.equal(await page.getByRole('button',{name:'Imprimir ticket interno',exact:true}).isVisible(),false);
 const pdf=await page.pdf({format:'A4'});
 assert.equal(pdf.subarray(0,4).toString(),'%PDF');
 await page.emulateMedia({media:'screen'});

 await page.getByRole('link',{name:'Volver al historial',exact:true}).click();
 await page.getByRole('heading',{name:'Historial de comprobantes',exact:true}).waitFor();
 const dates=page.locator('.cashier-receipt-filters input[type=date]');
 await dates.nth(0).fill('2026-12-19');
 await dates.nth(1).fill('2026-12-18');
 await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();
 await page.getByRole('alert').getByText(/La fecha final/).waitFor();
 assert.equal(await dates.nth(1).evaluate(el=>el===document.activeElement),true);
 await page.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
 await link.waitFor();
 await page.getByRole('button',{name:/Seleccionar idioma/}).press('Enter');
 await page.keyboard.press('End');
 await page.keyboard.press('Enter');
 await page.getByRole('heading',{name:'Receipt history',exact:true}).waitFor();
 assert.match(await page.locator('html').getAttribute('lang'),/^en(?:-|$)/);
 await page.getByRole('link',{name:'View detail '+code,exact:true}).press('Enter');
 await page.getByRole('heading',{name:'Internal receipt detail',exact:true}).waitFor();
 await page.getByText('It is not proof of electronic issuance',{exact:false}).first().waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'English overflow at 320');
 console.log(JSON.stringify({browser:browser.version(),sale:sale.id,receipt:code,detail:true,printPdf:true,mobileWidths:[768,390,320],dateValidation:true}));
} finally{await browser.close();}
