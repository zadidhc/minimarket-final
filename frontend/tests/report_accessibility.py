from playwright.sync_api import sync_playwright
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
out=Path.cwd()
session={"token":"mock-ui-only","expiresAt":"2099-01-01T00:00:00Z","user":{"id":"1","username":"cparedes","fullName":"Carlos Paredes","role":"ADMINISTRADOR","branchId":"1","branchName":"Miraflores","permissions":[]}}
branches=[{"id":str(i+1),"code":f"S0{i+1}","name":n} for i,n in enumerate(["Miraflores","San Isidro","Surco","Centro"])]
data={"branches":branches,"metrics":{"sales":"394","sales_count":2},"byBranch":[],"byPayment":[],"alerts":[{"branch":"Miraflores","type":"Stock","detail":"Arroz — 2 disponibles","state":"ALERTA"}],"users":[],"roles":[],"business":{"trade_name":"Minimarket Ártico","logo_url":None},"registers":[{"id":"1","code":"C01","name":"Caja 1","branch":"Miraflores","status":"ACTIVA","open":True}],"series":[],"report":[{"number":"1842","date":"2026-12-18 12:30:00","branch":"Miraflores","total":"94.00","status":"COMPLETADA"},{"number":"482","date":"2026-12-18 11:20:00","branch":"Miraflores","total":"300.00","status":"COMPLETADA"}]}
with sync_playwright() as w:
 b=w.chromium.launch()
 def make_page(viewport,authenticated=True):
  p=b.new_page(viewport=viewport, accept_downloads=True)
  if authenticated:p.add_init_script("sessionStorage.setItem('minimarket.session',"+json.dumps(json.dumps(session))+");")
  def intercept(route):
   url=route.request.url
   if '/admin/overview' in url: payload=data
   elif '/workspace/business' in url: payload=data['business']
   else: payload={}
   route.fulfill(json=payload,status=200)
  p.route('**/api/**',intercept)
  p.on('pageerror',lambda error: print('PAGEERROR',error))
  return p
 def audit(p,label):
  p.add_script_tag(path=str(ROOT/'frontend/node_modules/axe-core/axe.min.js'))
  result=p.evaluate("""async()=>{let r=await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {passes:r.passes.length,violations:r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.length}}""")
  print(label,json.dumps(result,ensure_ascii=False))
  return result
 p=make_page({"width":390,"height":844})
 p.goto('http://localhost:5173/reportes')
 p.get_by_role('heading',name='Reportes').wait_for()
 assert p.locator('.report-record').count()==2
 assert p.locator('.artico-bottom-nav').is_visible()
 assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
 p.screenshot(path=str(out/'Vista_previa_Reportes_Movil_Patrones.png'))
 r1=audit(p,'MOBILE ES')
 p.get_by_role('button',name='EN · English').click()
 assert p.locator('html').get_attribute('lang')=='en'
 assert 'PEN' in p.locator('.report-record-total').first.inner_text()
 p.get_by_role('button',name='Display currency: PEN').click()
 p.get_by_label('Manual exchange rate (PEN per 1 USD)').fill('3.5')
 p.get_by_role('button',name='Apply USD').click()
 assert 'USD' in p.locator('.report-record-total').first.inner_text()
 assert '26.86' in p.locator('.report-record-total').first.inner_text()
 p.get_by_role('button',name='Filters').click()
 p.get_by_role('textbox',name='Search report').fill('1842')
 assert p.locator('.report-record').count()==1
 with p.expect_download() as dl:p.get_by_role('button',name='CSV for Excel').click()
 assert dl.value.suggested_filename=='ventas-del-dia.csv'
 csv=Path(dl.value.path()).read_text(encoding='utf-8-sig')
 assert '1842' in csv and '482' not in csv
 assert 'Total (PEN)' in csv and '94.00' in csv
 p.evaluate('window.print=()=>window.printTriggered=true')
 p.get_by_role('button',name='Export PDF').click()
 assert p.evaluate('window.printTriggered')
 p.get_by_role('button',name='More').click()
 assert p.locator('aside').is_visible()
 p.keyboard.press('Escape')
 p.wait_for_timeout(100)
 assert p.get_by_role('button',name='More').evaluate('e=>e===document.activeElement')
 p.reload();p.get_by_role('heading',name='Reports').wait_for()
 assert p.locator('html').get_attribute('lang')=='en'
 assert 'USD' in p.locator('.report-record-total').first.inner_text()
 p.get_by_role('button',name='Display currency: USD').click()
 p.get_by_role('button',name='Show soles').click()
 assert 'PEN' in p.locator('.report-record-total').first.inner_text()
 r2=audit(p,'MOBILE EN')
 p.close()
 d=make_page({"width":1280,"height":800});d.goto('http://localhost:5173/reportes');d.get_by_role('heading',name='Reportes').wait_for()
 assert d.locator('.report-desktop').is_visible()
 r3=audit(d,'DESKTOP ES');d.close()
 small=make_page({"width":320,"height":700});small.goto('http://localhost:5173/reportes');small.get_by_role('heading',name='Reportes').wait_for()
 print('WIDTH320',small.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})'))
 assert small.evaluate('document.documentElement.scrollWidth <= innerWidth')
 small.close();b.close()
 print("PASS: mobile cards, responsive 320px, language switch and persistence, filter, CSV, print trigger, menu Escape/focus")
