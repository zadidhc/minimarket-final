import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium,firefox,webkit} from 'playwright';

const password=process.env.DEV_SEED_PASSWORD;
const baseURL=process.env.MINIMARKET_BROWSER_URL;
const engine=process.env.MINIMARKET_BROWSER_ENGINE||'chromium';

// This exercises a real permission change in two new sessions. Never run with a shared DB.
test('catalog keeps search and status, but hides write controls for a read-only admin', {
 skip:!baseURL||!password||process.env.MINIMARKET_ALLOW_ISOLATED_ROLE_EDIT!=='1',
 timeout:90000,
}, async()=>{
 assert.match(new URL(baseURL).hostname,/^(?:localhost|127\.0\.0\.1)$/);
 const runner={chromium,firefox,webkit}[engine];
 assert.ok(runner,'recognized browser');
 const executablePath=engine==='chromium'?process.env.MINIMARKET_CHROMIUM_PATH:undefined;
 const browser=await runner.launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:undefined);
 const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}});
 const page=await context.newPage();
 const auth=async()=>{
  const response=await context.request.post('/api/auth/login',{data:{username:'admin',password}});
  assert.equal(response.status(),200);
  return {Authorization:'Bearer '+(await response.json()).token};
 };
 const current=async headers=>{
  const response=await context.request.get('/api/admin/role-access',{headers});
  assert.equal(response.status(),200);
  return (await response.json()).roles.find(r=>r.name==='ADMINISTRADOR');
 };
 const update=(headers,role,grants)=>context.request.put('/api/admin/role-access/'+role.id,{headers,data:{description:role.description,grants,revision:role.revision}});
 let original;
 const uiLogin=async()=>{
  await page.goto('/login');
  await page.locator('#login-username').fill('admin');
  await page.locator('#login-password').fill(password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(url=>url.pathname==='/dashboard');
 };
 try{
  const initial=await auth();
  original=await current(initial);
  assert.ok(original.grants.includes('catalog:write')&&original.grants.includes('catalog:read'));
  assert.equal((await update(initial,original,original.grants.filter(p=>p!=='catalog:write'))).status(),200);
  await uiLogin();
  await page.goto('/productos');
  const table=page.locator('.catalog-page table');
  await table.locator('tbody tr').first().waitFor();
  assert.equal(await table.getByRole('columnheader',{name:'Acciones'}).count(),0);
  assert.equal(await table.getByRole('switch').count(),0);
  await table.getByText('Activo',{exact:true}).first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Nuevo producto'}).count(),0);
  for(const path of ['/productos/nuevo','/productos/editar/1']){
   await page.goto(path);
   await page.waitForURL(url=>url.pathname==='/dashboard');
   assert.equal(await page.locator('.product-form').count(),0);
  }
  await page.goto('/productos');
  await page.setViewportSize({width:320,height:844});
  await page.locator('.catalog-page .card').first().waitFor();
  assert.equal(await page.locator('.catalog-page .card').getByRole('switch').count(),0);
  assert.equal(await page.locator('.catalog-page .card').getByRole('button',{name:/editar|eliminar/i}).count(),0);
 } finally {
  try{
   if(original){
    const headers=await auth();
    const active=await current(headers);
    if(!active.grants.includes('catalog:write'))
     assert.equal((await update(headers,active,original.grants)).status(),200);
   }
  }finally{await browser.close()}
 }
});
