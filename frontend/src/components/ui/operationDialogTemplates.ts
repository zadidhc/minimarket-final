/** A single policy for titles, action labels and severity across all modules. */
export const dialogTemplates={
  discard:{title:'¿Descartar los cambios?',message:'Los cambios aún no se han guardado. Si continúas, se perderán.',confirmLabel:'Descartar cambios',cancelLabel:'Seguir editando',variant:'warning'},
  activate:{confirmLabel:'Activar',cancelLabel:'Cancelar',variant:'default'},
  deactivate:{confirmLabel:'Desactivar',cancelLabel:'Cancelar',variant:'danger'},
  delete:{confirmLabel:'Eliminar',cancelLabel:'Cancelar',variant:'danger'},
  blocked:{confirmLabel:'Cerrar',cancelLabel:null,variant:'warning'},
  logout:{title:'¿Cerrar sesión?',message:'Se cerrará la sesión. Los borradores locales de productos sin guardar se eliminarán.',confirmLabel:'Cerrar sesión',cancelLabel:'Cancelar',variant:'default'},
  receive:{title:'¿Confirmar la entrada?',confirmLabel:'Confirmar entrada',cancelLabel:'Cancelar',variant:'default'},
  voidReceipt:{title:'¿Anular la entrada?',confirmLabel:'Anular entrada',cancelLabel:'Cancelar',variant:'danger'}
} as const;
export type DialogOperation=keyof typeof dialogTemplates;

export type DialogEntity='usuario'|'sucursal'|'producto';
const entityTitles={
  activate:{usuario:'¿Activar usuario?',sucursal:'¿Activar sucursal?',producto:'¿Activar producto?'},
  deactivate:{usuario:'¿Desactivar usuario?',sucursal:'¿Desactivar sucursal?',producto:'¿Desactivar producto?'},
  delete:{usuario:'¿Eliminar usuario?',sucursal:'¿Eliminar sucursal?',producto:'¿Eliminar producto?'},
  blocked:{usuario:'No se puede completar la operación del usuario',sucursal:'No se puede completar la operación de la sucursal',producto:'No se puede completar la operación del producto'}
} as const;
export function dialogTitle(operation:DialogOperation,entity?:DialogEntity,customTitle?:string):string{
  const template=dialogTemplates[operation];
  if('title' in template)return template.title;
  if(customTitle&&operation==='blocked')return customTitle;
  if(entity&&operation in entityTitles)return entityTitles[operation as keyof typeof entityTitles][entity];
  return customTitle??'Confirmar operación';
}
