// Solo base aislada: la prueba crea un cliente ficticio que no se elimina por API.
// MINIMARKET_TEST_PASSWORD=... MINIMARKET_BROWSER_URL=... node --test tests/customers.browser.mjs
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {chromium} from 'playwright';
const password=process.env.MINIMARKET_TEST_PASSWORD;
const baseURL=process.env.MINIMARKET_BROWSER_URL||'http://127.0.0.1:5173';
test('CAJERO: errores accesibles, registro, edición persistente, reflujo y descarte bilingüe', {skip:!password},async()=>{
 const browser=await chromium.launch({executablePath:process.env.MINIMARKET_CHROMIUM_PATH||undefined});
 try {
  const context=await browser.newContext({baseURL,viewport:{width:390,height:900}});
  const page=await context.newPage();
  const original='Prueba cliente '+randomBytes(3).toString('hex');
  const edited=original+' editado';
  const code='QA'+randomBytes(4).toString('hex').toUpperCase();
  await page.goto('/login');
  await page.locator('#login-username').fill('cajero');
  await page.locator('#login-password').fill(password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/ventas/nueva');
  await page.goto('/clientes');
  await page.getByRole('heading',{name:'Clientes',exact:true}).waitFor();
  await page.getByRole('button',{name:'Nuevo cliente',exact:true}).click();
  await page.getByRole('button',{name:'Registrar cliente',exact:true}).click();
  await page.getByText('El DNI debe tener 8 dígitos.',{exact:true}).waitFor();
  const id=page.getByRole('textbox',{name:'Número de documento'});
  assert.equal(await id.getAttribute('aria-invalid'),'true');
  await page.waitForFunction(id=>document.activeElement?.id===id,await id.getAttribute('id'));
  await page.getByRole('combobox',{name:'Tipo de documento'}).selectOption('CE');
  await id.fill(code);
  await page.getByRole('textbox',{name:'Nombre o razón social'}).fill(original);
  await page.getByRole('button',{name:'Registrar cliente',exact:true}).click();
  await page.waitForURL('**/clientes');
  await page.getByRole('searchbox').fill(code);
  await page.getByRole('button',{name:'Editar cliente: '+original,exact:true}).click();
  await page.getByRole('textbox',{name:'Nombre o razón social'}).fill(edited);
  await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
  await page.waitForURL('**/clientes');
  await page.reload();
  await page.getByRole('searchbox').fill(code);
  await page.getByRole('button',{name:'Editar cliente: '+edited,exact:true}).waitFor();
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  await page.evaluate(()=>localStorage.setItem('minimarket.locale','en'));
  await page.reload();
  await page.getByRole('heading',{name:'Customers',exact:true}).waitFor();
  await page.getByRole('button',{name:'New customer',exact:true}).click();
  await page.getByRole('button',{name:'Register customer',exact:true}).click();
  await page.getByText('DNI must have 8 digits.',{exact:true}).waitFor();
  await page.getByRole('textbox',{name:'Name or registered business name'}).fill('Unsaved');
  await page.getByRole('button',{name:'Back to list',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Discard changes?'});
  await dialog.getByRole('button',{name:'Keep editing'}).click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await page.getByRole('textbox',{name:'Name or registered business name'}).inputValue(),'Unsaved');
  await page.getByRole('button',{name:'Back to list',exact:true}).click();
  await dialog.getByRole('button',{name:'Discard changes',exact:true}).click();
  await page.waitForURL('**/clientes');
 } finally{await browser.close();}
});
