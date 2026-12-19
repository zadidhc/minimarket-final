import test from 'node:test';
import assert from 'node:assert/strict';
import {dialogTemplates as d,dialogTitle} from '../src/components/ui/operationDialogTemplates.ts';
test('discard template is shared and distinguishes reversible and destructive actions',()=>{
  assert.equal(d.discard.title,'¿Descartar los cambios?');
  assert.equal(d.discard.confirmLabel,'Descartar cambios');
  assert.equal(d.discard.cancelLabel,'Seguir editando');
  assert.equal(d.discard.variant,'warning');
  assert.equal(d.activate.variant,'default');
  assert.equal(d.deactivate.variant,'danger');
  assert.equal(d.delete.variant,'danger');
  assert.equal(d.blocked.cancelLabel,null);
  assert.equal(d.blocked.confirmLabel,'Cerrar');
  assert.equal(dialogTitle('deactivate','producto'),'¿Desactivar producto?');
  assert.equal(dialogTitle('discard','usuario','Otro título'),'¿Descartar los cambios?');
  assert.equal(dialogTitle('delete','sucursal'),'¿Eliminar sucursal?');
});
