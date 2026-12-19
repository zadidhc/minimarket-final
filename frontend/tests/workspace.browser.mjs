import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, firefox, webkit } from 'playwright';

const baseURL=process.env.MINIMARKET_BROWSER_URL;
const password=process.env.DEV_SEED_PASSWORD;
const engine=process.env.MINIMARKET_BROWSER_ENGINE||'chromium';
const engines={chromium,firefox,webkit};
const paths={
  admin:['/dashboard','/productos','/productos/nuevo','/usuarios','/usuarios/nuevo','/roles','/sucursales','/sucursales/nuevo','/negocio','/cajas','/reportes','/proveedores','/proveedores/nuevo','/transferencias','/clientes','/clientes/nuevo','/categorias','/categorias/nuevo','/inventario','/inventario/movimiento'],
  almacenero:['/almacen','/inventario','/entradas','/entradas/nueva','/precios','/proveedores','/proveedores/nuevo','/transferencias','/categorias','/categorias/nuevo','/inventario/movimiento'],
  cajero:['/cajero','/ventas','/comprobantes','/ventas/nueva','/precios','/turnos-caja','/clientes','/clientes/nuevo'],
};
const extra=JSON.parse(process.env.MINIMARKET_EXTRA_TEST_ROUTES||'{}');
const branchQueries={'/dashboard':'/api/admin/overview','/reportes':'/api/admin/reports','/cajas':'/api/admin/cash-registers','/usuarios':'/api/admin/users'};
const chosenRoles=(process.env.MINIMARKET_WORKSPACE_ROLES||'admin,almacenero,cajero').split(',');
const viewports=[[1440,1000],[768,1024],[1024,768],[390,844],[320,844]];
const axePath=process.env.MINIMARKET_AXE_PATH;
const expectFocused=async target=>assert.equal(await target.evaluate(el=>new Promise(resolve=>{
  const deadline=performance.now()+1000;
  const verify=()=>{
    if(el===document.activeElement||performance.now()>=deadline){resolve(el===document.activeElement);return}
    requestAnimationFrame(verify);
  };
  verify();
})),true);
const layout=async page=>page.evaluate(()=>({
  viewport:document.documentElement.clientWidth,
  scale:window.visualViewport?.scale??1,
  content:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),
  dialogs:[...document.querySelectorAll('[role="dialog"]')].filter(el=>el.getClientRects().length).length,
}));

test('workspace routes expose a visible, keyboard-operated layout in ES/EN', {skip:!baseURL||!password}, async t=>{
  assert.ok(engines[engine], 'Unknown Playwright engine: '+engine);
  const executablePath=engine==='chromium'?process.env.MINIMARKET_CHROMIUM_PATH:undefined;
  const browser=await engines[engine].launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
  try{
    for(const [role,routes] of Object.entries(paths)){
      if(!chosenRoles.includes(role))continue;
      await t.test(role, async()=>{
        const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000},deviceScaleFactor:2});
        const page=await context.newPage();
        try{
          await page.goto('/login');
          await page.locator('#login-username').fill(role);
          await page.locator('#login-password').fill(password);
          const loggedIn=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/auth/login');
          await page.locator('form button[type=submit]').click();
          assert.ok((await loggedIn).ok(),'Login through the UI must succeed: '+role);
          await page.locator('#artico-content').waitFor();
          for(const [lang,label] of [['es-PE','Español'],['en','English']]){
            const trigger=page.locator('.artico-lang-trigger');
            await trigger.focus();
            await page.keyboard.press('Enter');
            await page.getByRole('option',{name:label,exact:false}).click();
            assert.equal(await page.locator('html').getAttribute('lang'),lang);
            for(const route of new Set(routes.concat(extra[role]||[]))){
              await page.setViewportSize({width:1440,height:1000});
              await page.goto(route);
              await page.locator('#artico-content').waitFor();
              await page.waitForURL(u=>u.pathname===route);
              assert.equal(await page.locator('html').getAttribute('lang'),lang);
              const busy=page.locator('#artico-content .loading-state');
              await busy.first().waitFor({state:'hidden'});
              const isGlobalRegistry=['/proveedores','/clientes'].some(scope=>route===scope||route.startsWith(scope+'/'));
              const globalCategory=route==='/categorias'||route.startsWith('/categorias/');
              const assignedInventory=route==='/inventario'||route.startsWith('/inventario/');
              const expected=isGlobalRegistry||globalCategory?'global':assignedInventory||role!=='admin'?'assigned':['/dashboard','/reportes','/cajas','/usuarios'].includes(route)?'filter':'global';
              // Branch options come from the API. Do not assert against a read-only interim context.
              const headingContext=page.locator('.workspace-context[data-context="'+expected+'"]');
              await headingContext.waitFor({timeout:15000});
              assert.equal(await headingContext.getByRole('combobox').count(),expected==='filter'?1:0);
              if(route==='/productos'){
                await page.getByRole('columnheader',{name:lang==='en'?'Internal code':'Código interno',exact:true}).waitFor();
              }
              if(expected==='filter'&&branchQueries[route]){
                const select=headingContext.getByRole('combobox');
                const branch=await select.locator('option').nth(1).getAttribute('value');
                assert.ok(branch,'a live branch must exist in the seeded installation');
                const refresh=page.waitForResponse(r=>{const url=new URL(r.url());return url.pathname===branchQueries[route]&&url.searchParams.get('branchId')===branch});
                await select.selectOption(branch);
                const response=await refresh;
                assert.ok(response.ok()||response.status()===304,`${route} branch ${branch} query returned ${response.status()}`);
                assert.equal(await select.inputValue(),branch,'the branch must remain selected');
              }
              for(const [width,height] of viewports){
                await page.setViewportSize({width,height});
                await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
                const {viewport,content,scale}=await layout(page);
                assert.equal(scale,1,role+' '+lang+' '+route+' initial viewport scale');
                assert.equal(viewport,width,role+' '+lang+' '+route);
                assert.equal(content,width,role+' '+lang+' '+route+' at '+width);
                const unnamed=await page.locator('#artico-content').evaluate(el=>[...el.querySelectorAll('button')].filter(b=>b.getClientRects().length>0&&!(b.getAttribute('aria-label')||b.getAttribute('aria-labelledby')||b.textContent?.trim()||b.getAttribute('title'))).length);
                assert.equal(unnamed,0,role+' '+lang+' '+route+' unnamed button');
                if(width<=390){
                  const overlap=await page.locator('.artico-bottom-nav button > span:last-child').evaluateAll(labels=>labels.flatMap(label=>{
                    const button=label.parentElement.getBoundingClientRect();
                    const range=document.createRange();range.selectNodeContents(label);
                    return [...range.getClientRects()].some(text=>text.left<button.left-.75||text.right>button.right+.75)?[label.textContent.trim()]:[];
                  }));
                  assert.deepEqual(overlap,[],role+' '+lang+' '+route+' mobile labels overlap');
                }
                if(axePath&&width===390){
                  await page.addScriptTag({path:axePath});
                  const violations=await page.evaluate(async()=>{const out=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return out.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))});
                  assert.deepEqual(violations,[],role+' '+lang+' '+route+' axe');
                }
              }
            }
            await page.setViewportSize({width:390,height:844});
            const toggle=page.locator('.artico-bottom-nav button[aria-controls="artico-sidebar"]');
            await toggle.focus();await page.keyboard.press('Enter');
            const dialogue=page.getByRole('dialog').filter({has:page.locator('.artico-mobile-close')});
            await dialogue.waitFor();
            await page.keyboard.press('Escape');
            await dialogue.waitFor({state:'hidden'});
            await expectFocused(toggle);
            assert.equal((await layout(page)).dialogs,0);
          }
        }finally{await context.close()}
      });
    }
  }finally{await browser.close()}
});

test('mobile workspace keeps 44px key controls and moves focus to the selected page', {skip:!baseURL||!password}, async()=>{
  const executablePath=engine==='chromium'?process.env.MINIMARKET_CHROMIUM_PATH:undefined;
  const browser=await engines[engine].launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
  try{
    const page=await browser.newPage({baseURL,viewport:{width:320,height:844},deviceScaleFactor:2});
    await page.goto('/login');
    await page.locator('#login-username').fill('admin');
    await page.locator('#login-password').fill(password);
    await page.locator('form button[type=submit]').click();
    await page.locator('#artico-content').waitFor();
    for(const control of [page.locator('.artico-mobile-home'),page.locator('.artico-mobile-profile')]){
      const box=await control.boundingBox();
      assert.ok(box&&box.width>=44&&box.height>=44);
    }
    const toggle=page.locator('.artico-bottom-nav button[aria-controls=artico-sidebar]');
    await toggle.focus();
    await page.keyboard.press('Enter');
    const menu=page.locator('#artico-sidebar[role=dialog]');
    const target=menu.getByRole('button',{name:'Proveedores',exact:true});
    await target.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(u=>u.pathname==='/proveedores');
    await menu.waitFor({state:'hidden'});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.closest('#artico-content'))),true,'navigating must focus the new content, not the stale menu trigger');
    await page.goto('/productos/nuevo');
    const help=page.getByRole('button',{name:'Información: Categoría',exact:true});
    const box=await help.boundingBox();
    assert.ok(box&&box.width>=44&&box.height>=44,'mobile contextual help must meet tactile design goal');
    await help.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('region',{name:'Categoría',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await expectFocused(help);
  }finally{await browser.close()}
});

test('mobile fixed navigation does not conceal the focused business address', {skip:!baseURL||!password}, async()=>{
  const executablePath=engine==='chromium'?process.env.MINIMARKET_CHROMIUM_PATH:undefined;
  const browser=await engines[engine].launch(executablePath?{executablePath,args:['--no-sandbox','--disable-dev-shm-usage']}:undefined);
  try{
    const page=await browser.newPage({baseURL,viewport:{width:390,height:844},deviceScaleFactor:2});
    await page.goto('/login');
    await page.locator('#login-username').fill('admin');
    await page.locator('#login-password').fill(password);
    await page.locator('form button[type=submit]').click();
    await page.locator('#artico-content').waitFor();
    await page.goto('/negocio');
    const field=page.locator('#business-tax-address');
    await field.waitFor();
    await expectFocused(page.getByRole('heading',{name:'Negocio',exact:true}));
    // Move an unfocused field behind the bar, just like advancing through fields near a scroll boundary.
    await field.evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().bottom-830));
    await field.focus();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await expectFocused(field);
    const [rect,bar]=await Promise.all([field.boundingBox(),page.locator('.artico-bottom-nav').boundingBox()]);
    assert.ok(rect&&bar&&rect.y+rect.height<=bar.y-2,'focused address and focus outline must clear the quick navigation');
  }finally{await browser.close()}
});
