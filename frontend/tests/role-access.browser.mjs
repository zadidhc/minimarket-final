// Only a seeded isolated application; this scenario temporarily changes ALMACENERO permissions.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright';
const password=process.env.MINIMARKET_TEST_PASSWORD;
const baseURL=process.env.MINIMARKET_BROWSER_URL||'http://127.0.0.1:5173';
test('permisos de ALMACENERO: editar, revocar, volver a consultar y restaurar', {skip:!password}, async()=>{
 const browser=await chromium.launch({executablePath:process.env.MINIMARKET_CHROMIUM_PATH||undefined});
 const context=await browser.newContext({baseURL,viewport:{width:390,height:900}});
 const page=await context.newPage();
 const token=async username=>{
  const res=await context.request.post('/api/auth/login',{data:{username,password}});
  assert.equal(res.status(),200);return (await res.json()).token;
 };
 const status=async t=>(await context.request.get('/api/stock-receipts',{headers:{Authorization:'Bearer '+t}})).status();
 const adminToken=await token('admin');
 const auth={Authorization:'Bearer '+adminToken};
 const matrix=(await (await context.request.get('/api/admin/role-access',{headers:auth})).json());
 const before=matrix.roles.find(r=>r.name==='ALMACENERO');
 try {
  const first=await token('almacenero');
  assert.equal(await status(first),200);
  await page.goto('/login');
  await page.locator('#login-username').fill('admin');
  await page.locator('#login-password').fill(password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/dashboard');
  await page.goto('/roles');
  await page.getByRole('button',{name:/ALMACENERO/i}).click();
  const form=page.locator('#role-permissions');
  const permission=form.getByRole('checkbox',{name:/Gestionar proveedores y recepciones/});
  const review=form.getByRole('button',{name:'Revisar cambios',exact:true});
  await permission.focus();
  await page.keyboard.press('Space');
  assert.equal(await permission.isChecked(),false);
  await review.click();
  const dialog=page.getByRole('dialog',{name:'Revisar cambios',exact:true});
  await dialog.getByText(/Permisos retirados: Gestionar proveedores y recepciones/).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await review.evaluate(el=>el===document.activeElement),true);
  await review.click();
  await dialog.getByRole('button',{name:'Guardar permisos'}).click();
  await page.getByText('Perfil actualizado.',{exact:true}).waitFor();
  assert.equal(await status(first),401);
  assert.equal(await status(await token('almacenero')),403);
  await page.reload();
  await page.getByRole('button',{name:/ALMACENERO/i}).click();
  assert.equal(await permission.isChecked(),false);
  await permission.check();
  await review.click();
  await dialog.getByRole('button',{name:'Guardar permisos'}).click();
  await page.getByText('Perfil actualizado.',{exact:true}).waitFor();
  assert.equal(await status(await token('almacenero')),200);
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  await page.evaluate(()=>localStorage.setItem('minimarket.locale','en'));
  await page.reload();
  await page.getByRole('heading',{name:'Roles & permissions',exact:true}).waitFor();
  await page.getByRole('button',{name:/WAREHOUSE OPERATOR/i}).click();
  await form.getByRole('checkbox',{name:/Manage suppliers and receipts/}).waitFor();
 }finally{
  const latest=(await (await context.request.get('/api/admin/role-access',{headers:auth})).json()).roles.find(r=>r.id===before.id);
  if(latest?.revision!==before.revision){
   await context.request.put('/api/admin/role-access/'+before.id,{headers:auth,data:{description:before.description,grants:before.grants,revision:latest.revision}});
  }
  await browser.close();
 }
});
