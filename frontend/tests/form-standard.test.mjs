import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteReportCell} from '../src/components/artico/reportCsv.ts';
import {hasScopedOverview,workspaceContextMode} from '../src/components/artico/workspaceContextPolicy.ts';
import {crudRoute,createPath,fieldFeedback,detailRouteId,detailPath} from '../src/components/ui/formPolicy.ts';

test('CRUD routes work for users and branches, including direct edit links',()=>{
  for(const base of ['/usuarios','/sucursales']){
    assert.deepEqual(crudRoute(base,base),{kind:'list'});
    assert.deepEqual(crudRoute(base,createPath(base)),{kind:'new'});
    assert.deepEqual(crudRoute(base,createPath(base,'abc 123')),{kind:'edit',id:'abc 123'});
  }
});
test('unrecognized paths and malformed identifiers are not CRUD routes',()=>{
  for(const path of ['/usuarios/','/usuarios/editar/','/usuarios/editar/%','/usuarios/editar/a/b','/usuarios/editar/a%2Fb','/usuarios/nuevo/extra','/usuarios-malicioso'])
    assert.deepEqual(crudRoute('/usuarios',path),{kind:'other'},path);
});
test('a field has one feedback message, and error replaces the hint',()=>{
  assert.deepEqual(fieldFeedback('password','Error','Hint'),{id:'password-error',text:'Error',kind:'error'});
  assert.deepEqual(fieldFeedback('password',undefined,'Hint'),{id:'password-hint',text:'Hint',kind:'hint'});
  assert.equal(fieldFeedback('password','',''),undefined);
});

test('read-only pages support direct numeric record links and reject malformed ids',()=>{
 for(const base of ['/inventario','/precios']){
  assert.equal(detailRouteId(base,detailPath(base,'123')),'123');
  for(const invalid of [base,base+'/detalle/',base+'/detalle/a',base+'/detalle/1/2',base+'/detalle/1%2F2'])assert.equal(detailRouteId(base,invalid),null);
 }
});

test('only genuinely scoped workspaces expose a branch chooser',()=>{
 for(const path of ['/dashboard','/cajas','/reportes','/usuarios']){
  assert.equal(workspaceContextMode('ADMINISTRADOR',path),'filter');
  assert.equal(hasScopedOverview(path),path!=='/usuarios');
 }
 for(const path of ['/productos','/productos/nuevo','/productos/editar/1']){
  assert.equal(workspaceContextMode('ADMINISTRADOR',path),'catalog');
  assert.equal(hasScopedOverview(path),false);
 }
 for(const path of ['/negocio','/roles','/usuarios/editar/1','/sucursales/nuevo']){
  assert.equal(workspaceContextMode('ADMINISTRADOR',path),'business');
 }
 for(const [role,path] of [['ALMACENERO','/entradas'],['ALMACENERO','/inventario'],['CAJERO','/ventas/nueva']]){
  assert.equal(workspaceContextMode(role,path),'assigned');
 }
});


test('CSV preserves quoted text and neutralizes spreadsheet prefixes after whitespace',()=>{
  assert.equal(quoteReportCell('Sede "Norte"; Lima'),'"Sede ""Norte""; Lima"');
  assert.equal(quoteReportCell('  =texto'),"\"'  =texto\"");
  assert.equal(quoteReportCell('\ndetalle'),"\"'\ndetalle\"");
  assert.equal(quoteReportCell(-2),'"-2"');
  assert.equal(quoteReportCell(null),'""');
});
