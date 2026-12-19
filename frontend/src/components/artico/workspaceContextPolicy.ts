/** Scope of the top context bar. A filter is shown only where the view consumes it. */
export function workspaceContextMode(role:string,path:string):'filter'|'catalog'|'business'|'assigned'{
  if(['/proveedores','/clientes'].some(scope=>path===scope||path.startsWith(scope+'/')))return 'business';
  if(['/productos','/categorias'].some(scope=>path===scope||path.startsWith(scope+'/')))return 'catalog';
  if(path==='/inventario'||path.startsWith('/inventario/'))return 'assigned';
  if(role!=='ADMINISTRADOR')return 'assigned';
  if(path==='/usuarios'||hasScopedOverview(path))return 'filter';
  return 'business';
}

/** These admin views read the branch-scoped overview. Usuarios filters its own endpoint. */
export function hasScopedOverview(path:string):boolean{
  return path==='/dashboard'||path==='/cajas'||path==='/reportes';
}
