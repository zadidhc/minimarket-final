import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({ executablePath:process.env.MINIMARKET_CHROMIUM_PATH || process.env.CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage({ viewport:{ width:320,height:760 }});
const heading=(name)=>page.getByRole('heading',{name,exact:true});
const press=(name)=>page.getByRole('button',{name,exact:true}).press('Enter');
const base=process.env.MINIMARKET_BROWSER_URL;
assert.ok(base && process.env.DEV_SEED_PASSWORD, 'Use the isolated development stack with the cashier seed.');
try{
 await page.goto(base+'/login');
 await page.locator('input[name="username"],input[autocomplete="username"]').fill('cajero');
 await page.locator('input[type="password"]').fill(process.env.DEV_SEED_PASSWORD);
 await page.locator('button[type=submit]').click();
 await page.waitForURL('**/ventas/nueva');
 await page.getByRole('button',{name:/Abrir menú|Menú de navegación/}).count().then(async count=>{
  if (count) await page.getByRole('button',{name:/Abrir menú|Menú de navegación/}).first().click();
 });
 const entry = page.getByRole('button',{name:'Turno de caja',exact:true});
 if(await entry.isVisible()) await entry.click(); else await page.goto(base+'/turnos-caja');
 await heading('Sin turno abierto').waitFor();
 await page.getByLabel('Efectivo inicial (PEN)').fill('-1');
 await press('Revisar apertura');
 await page.getByRole('alert').filter({hasText:/importe válido/}).waitFor();
 await page.getByLabel('Efectivo inicial (PEN)').fill('9,75');
 await press('Revisar apertura');
 await page.getByRole('dialog').waitFor();
 await page.keyboard.press('Escape');
 await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Revisar apertura');
 await press('Revisar apertura');
 await press('Abrir turno');
 await heading('Turno abierto').waitFor();
 await page.getByRole('status').filter({hasText:'Turno abierto correctamente.'}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
 await page.reload(); await heading('Turno abierto').waitFor();
 await page.getByLabel('Efectivo contado (PEN)').fill('9.74');
 assert.equal(await page.getByRole('button',{name:'Revisar cierre'}).isDisabled(),true);
 await page.getByText(/Revisa el conteo/).waitFor();
 await page.getByLabel('Efectivo contado (PEN)').fill('9.75');
 await press('Revisar cierre');await press('Cerrar turno');
 await heading('Sin turno abierto').waitFor();
 await page.getByRole('status').filter({hasText:'Turno cerrado correctamente.'}).waitFor();
 await page.reload(); await heading('Sin turno abierto').waitFor();
 await page.getByText('Último turno cerrado').click();
 await page.getByText('Efectivo contado',{exact:true}).waitFor();
 await page.evaluate(()=>{localStorage.setItem('minimarket.locale','en')});
 await page.reload(); await heading('No open shift').waitFor();
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 }
 console.log('PASS browser: login, invalid amount, cancel and focus, open, reload, mismatch, close, reload, EN, no overflow at 320/390/768/1440.');
} finally { await browser.close() }
