import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';

const baseURL=process.env.MINIMARKET_BROWSER_URL;
const password=process.env.DEV_SEED_PASSWORD;
const executablePath=process.env.MINIMARKET_CHROMIUM_PATH||process.env.CHROMIUM;
const axePath=process.env.MINIMARKET_AXE_PATH;
test('cajas: alta, asignación, turno abierto, persistencia y ES/EN móvil/escritorio', {skip:!baseURL||!password,timeout:45000}, async()=>{
  const browser=await chromium.launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
  const adminContext=await browser.newContext({baseURL,viewport:{width:320,height:800}});
  const cashierContext=await browser.newContext({baseURL,viewport:{width:390,height:800}});
  const admin=await adminContext.newPage(); const cashier=await cashierContext.newPage();
  const registerName='Caja navegador '+randomUUID().slice(0,8);
  const registerCode='WEB-'+randomUUID().slice(0,8);
  const widthCheck=async(page,width)=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  async function login(page,username){
    await page.goto('/login');
    await page.locator('#login-username').fill(username);
    await page.locator('#login-password').fill(password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(username==='admin'?'**/dashboard':'**/ventas/nueva');
  }
  async function keyboard(page,role,label){
    const control=page.getByRole(role,{name:label,exact:true});
    await control.click({trial:true});
    await control.press('Enter');
  }
  async function axe(page){
    if(!axePath)return;
    await page.addScriptTag({path:axePath});
    const violations=await page.evaluate(async()=>(await axe.run('.cash-register-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
    assert.deepEqual(violations,[]);
  }

  try{
    await login(admin,'admin');
    await admin.goto('/cajas');
    await keyboard(admin,'button','Nueva caja');
    await admin.getByRole('heading',{name:'Nueva caja',exact:true}).waitFor();
    await axe(admin);
    await widthCheck(admin,320);
    await keyboard(admin,'button','Registrar caja');
    await admin.getByRole('alert').filter({hasText:/30 letras/}).waitFor();
    const branch=admin.locator('#register-branchId');
    const primary=await branch.locator('option').evaluateAll(rows=>rows.find(row=>row.textContent.startsWith('PRINCIPAL ·'))?.value);
    assert.ok(primary);
    await branch.selectOption(primary);
    await admin.locator('#register-code').fill(registerCode);
    await admin.locator('#register-name').fill(registerName);
    await keyboard(admin,'button','Registrar caja');
    await admin.getByRole('status').filter({hasText:'Caja registrada correctamente.'}).waitFor();
    const card=admin.getByRole('article',{name:registerName});
    await card.waitFor();
    await admin.reload();await card.waitFor();
    await keyboard(admin,'button','Asignar cajeros: '+registerName);
    await admin.getByRole('heading',{name:'Asignar cajeros',exact:true}).waitFor();
    const assignee=admin.getByRole('button',{name:/^Asignar caja: Diego Caja$/});
    await assignee.press('Enter');
    await admin.getByRole('dialog').waitFor();
    await admin.keyboard.press('Escape');
    await admin.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(await assignee.evaluate(node=>node===document.activeElement),true);
    await assignee.press('Enter');
    await keyboard(admin,'button','Asignar caja');
    await admin.getByRole('status').filter({hasText:'Cajero asignado correctamente.'}).waitFor();
    await axe(admin);
    await keyboard(admin,'button','Volver al listado');

    await login(cashier,'cajero');await cashier.goto('/turnos-caja');
    const boxSelect=cashier.getByLabel('Caja asignada');
    await boxSelect.waitFor();
    const value=await boxSelect.locator('option').evaluateAll((rows,name)=>rows.find(row=>row.textContent.includes(name))?.value,registerName);
    assert.ok(value);
    await boxSelect.selectOption(value);
    await cashier.getByLabel('Efectivo inicial (PEN)').fill('0');
    await keyboard(cashier,'button','Revisar apertura');
    await keyboard(cashier,'button','Abrir turno');
    await cashier.getByRole('heading',{name:'Turno abierto',exact:true}).waitFor();
    await admin.reload();await card.waitFor();
    await keyboard(admin,'button','Editar caja: '+registerName);
    assert.equal(await admin.locator('#register-status').isDisabled(),true);
    assert.equal(await admin.locator('#register-branchId').isDisabled(),true);
    await keyboard(admin,'button','Cancelar');
    await keyboard(admin,'button','Asignar cajeros: '+registerName);
    await admin.getByText('Cierra el turno abierto antes de modificar las asignaciones de esta caja.').waitFor();
    assert.equal(await admin.getByRole('button',{name:/Retirar asignación: Diego Caja/}).isDisabled(),true);
    await keyboard(admin,'button','Volver al listado');

    await cashier.getByLabel('Efectivo contado (PEN)').fill('0');
    await keyboard(cashier,'button','Revisar cierre');
    await keyboard(cashier,'button','Cerrar turno');
    await cashier.getByRole('heading',{name:'Sin turno abierto',exact:true}).waitFor();
    await admin.reload();await card.waitFor();
    await keyboard(admin,'button','Asignar cajeros: '+registerName);
    await admin.getByRole('button',{name:/Retirar asignación: Diego Caja/}).press('Enter');
    await keyboard(admin,'button','Retirar asignación');
    await admin.getByRole('status').filter({hasText:'Asignación retirada correctamente.'}).waitFor();
    await keyboard(admin,'button','Volver al listado');
    await keyboard(admin,'button','Editar caja: '+registerName);
    await admin.locator('#register-status').selectOption('INACTIVA');
    await keyboard(admin,'button','Guardar cambios');
    await keyboard(admin,'button','Desactivar');
    await admin.getByRole('status').filter({hasText:'Caja actualizada correctamente.'}).waitFor();
    await card.getByText('INACTIVA',{exact:false}).waitFor();
    await admin.evaluate(()=>localStorage.setItem('minimarket.locale','en'));
    await admin.reload();
    await admin.getByRole('heading',{name:'Cash registers',exact:true}).waitFor();
    await card.getByText(/^INACTIVE$/i).waitFor();
    for(const width of [320,390,768,1440]){
      await admin.setViewportSize({width,height:800});
      await widthCheck(admin,width);
    }
    await axe(admin);
  }finally{
    await browser.close();
  }
});
