import {ConnectionNotice} from '../../network/ConnectionNotice';
import {t} from '../../i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {LanguagePicker} from './LanguagePicker';
import {CurrencyReference} from './CurrencyReference';
import type { SessionUser } from '../../auth/session';
import { OperationDialog } from '../ui/OperationDialog';

import {WorkspaceContext,type WorkspaceContextValue} from './WorkspaceContext';

export function Symbol({name}: {name:string}) {
  return <span className="material-symbols-outlined" aria-hidden="true">{name}</span>;
}
export type NavItem={path:string;label:string;icon:string};
export const adminNav:NavItem[]=[
  {path:'/dashboard',label:'Dashboard',icon:'dashboard'},
  {path:'/productos',label:'Catálogo',icon:'inventory_2'},
  {path:'/usuarios',label:'Usuarios',icon:'group'},
  {path:'/roles',label:'Roles y permisos',icon:'admin_panel_settings'},
  {path:'/sucursales',label:'Sucursales',icon:'store'},
  {path:'/negocio',label:'Negocio',icon:'business'},
  {path:'/cajas',label:'Cajas',icon:'point_of_sale'},
  {path:'/reportes',label:'Reportes',icon:'bar_chart'},
];
export function navFor(role:string,permissions:readonly string[]=[]):NavItem[]{
  const granted=(...list:string[])=>list.every(p=>permissions.includes(p));
  const suppliers:NavItem[] = granted('procurement:manage')?[{path:'/proveedores',label:'Proveedores',icon:'local_shipping'}]:[];
  const transfers:NavItem[] = granted('inventory:read')?[{path:'/transferencias',label:'Transferencias',icon:'swap_horiz'}]:[];
  const customers:NavItem[] = granted('sales:manage')?[{path:'/clientes',label:'Clientes',icon:'person_search'}]:[];
  const categories:NavItem[] = granted('catalog:read','catalog:categories:write')?[{path:'/categorias',label:'Categorías',icon:'category'}]:[];
  const inventory:NavItem[] = granted('inventory:read')?[{path:'/inventario',label:'Existencias',icon:'inventory'}]:[];
  const shifts:NavItem[] = granted('cash:manage')?[{path:'/turnos-caja',label:'Turno de caja',icon:'point_of_sale'}]:[];
  const fallback:NavItem[] = [{path:'/sin-acceso',label:'Sin acceso operativo',icon:'info'}];
  const limit=(items:NavItem[])=>items.length?items:fallback;
  if(role==='ADMINISTRADOR'){
    const rights:Record<string,string>={'/dashboard':'dashboard:view','/productos':'catalog:read','/usuarios':'users:manage','/roles':'users:manage','/sucursales':'organization:manage','/negocio':'organization:manage','/cajas':'organization:manage','/reportes':'dashboard:view'};
    return limit([...adminNav.filter(item=>granted(rights[item.path])),...categories,...inventory,...suppliers,...transfers,...customers]);
  }
  if(role==='ALMACENERO')return limit([
    ...(granted('inventory:read','procurement:manage','catalog:read')?[{path:'/almacen',label:'Inicio de almacén',icon:'dashboard'}]:[]),
    ...inventory,
    ...(granted('procurement:manage')?[{path:'/entradas',label:'Entradas de mercadería',icon:'move_to_inbox'}]:[]),
    ...(granted('catalog:read')?[{path:'/precios',label:'Catálogo de productos',icon:'inventory_2'}]:[]),
    ...categories,...suppliers,...transfers,
  ]);
  if(role==='CAJERO')return limit([
    ...(granted('sales:manage')?[
      {path:'/cajero',label:'Inicio',icon:'dashboard'},
      {path:'/ventas/nueva',label:'Punto de venta',icon:'point_of_sale'},
      {path:'/ventas',label:'Ventas',icon:'receipt_long'},
      {path:'/comprobantes',label:'Comprobantes',icon:'description'},
    ]:[]),
    ...shifts,
    ...(granted('catalog:read')?[{path:'/precios',label:'Consulta de precios',icon:'search'}]:[]),
    ...customers,
  ]);
  return fallback;
}
export const roleLabel=(role:string)=>({ADMINISTRADOR:'Administrador',ALMACENERO:'Almacenero',CAJERO:'Cajero',SUPERVISOR:'Supervisor'}[role.toUpperCase()]||role);
export function ArticoShell({user,path,navigate,onLogout,children,context,business}:{
  user:SessionUser;path:string;navigate:(path:string)=>void;onLogout:()=>void;children:ReactNode;context:WorkspaceContextValue;business?:{trade_name:string;logo_url:string|null}|null
}){
  const [logoFailed,setLogoFailed]=useState(false);
  useEffect(()=>setLogoFailed(false),[business?.logo_url]);
  const [collapsed,setCollapsed]=useState(false);
  const [mobileOpen,setMobileOpen]=useState(false);
  const [logout,setLogout]=useState(false);
  const mainRef=useRef<HTMLElement>(null);
  const headerRef=useRef<HTMLElement>(null);
  const quickNavRef=useRef<HTMLElement>(null);
  const revealFocusedControl=(target:EventTarget)=>{
    if(!(target instanceof HTMLElement)||target===mainRef.current||target.closest('dialog,[role="dialog"]'))return;
    // Native focus scrolling only checks the viewport; the sticky bars are inside it.
    requestAnimationFrame(()=>{
      if(document.activeElement!==target||!target.isConnected)return;
      const header=headerRef.current?.getBoundingClientRect();
      const quick=quickNavRef.current?.getBoundingClientRect();
      const top=Math.max(0,header?.bottom??0)+6;
      const viewport=window.innerHeight;
      let bottom=(quick&&quick.height>0?quick.top:viewport)-6;
      const actions=target.closest('form')?.querySelector<HTMLElement>('.form-actions');
      if(actions&&!actions.contains(target)&&getComputedStyle(actions).position==='sticky'){
        const bounds=actions.getBoundingClientRect();
        if(bounds.top>=top&&bounds.top<bottom)bottom=bounds.top-6;
      }
      const rect=target.getBoundingClientRect();
      if(rect.height<=0||bottom<=top)return;
      const dy=rect.top<top||rect.height>bottom-top?rect.top-top:rect.bottom>bottom?rect.bottom-bottom:0;
      if(dy)window.scrollBy({top:dy,behavior:'instant'});
    });
  };
  const revealMenuFocus=(target:EventTarget,menu:HTMLElement)=>{
    if(!(target instanceof HTMLElement)||menu.scrollHeight<=menu.clientHeight)return;
    const item=target.closest('button');
    if(!item||!menu.contains(item))return;
    const viewport=menu.getBoundingClientRect();
    const focused=item.getBoundingClientRect();
    // Scroll just the list, not the page or the fixed mobile drawer.
    if(focused.top<viewport.top+3)menu.scrollTop-=viewport.top+3-focused.top;
    else if(focused.bottom>viewport.bottom-3)menu.scrollTop+=focused.bottom-viewport.bottom+3;
  };
  const previousPath=useRef(path);
  const mobileToggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{setMobileOpen(false);if(previousPath.current!==path){previousPath.current=path;mainRef.current?.focus()}},[path]);
  const closeMobile=()=>{setMobileOpen(false);requestAnimationFrame(()=>mobileToggle.current?.focus())};
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(!mobileOpen)return;
      if(event.key==='Escape'&&!logout){event.preventDefault();closeMobile()}
      if(event.key==='Tab'&&!logout){
        const buttons=Array.from(document.querySelectorAll<HTMLButtonElement>('#artico-sidebar button')).filter(b=>b.getClientRects().length>0&&!b.disabled);
        const first=buttons[0],last=buttons.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
        if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
      }
    };
    const media=matchMedia('(max-width:820px)');const onResize=()=>{if(!media.matches)setMobileOpen(false)};
    window.addEventListener('keydown',onKey);media.addEventListener('change',onResize);
    return()=>{window.removeEventListener('keydown',onKey);media.removeEventListener('change',onResize)};
  },[mobileOpen,logout]);
  const initials=user.fullName.split(' ').filter(Boolean).slice(0,2).map(v=>v[0]).join('').toUpperCase();
  const nav=navFor(user.role,user.permissions);
  const quickNav=user.role==='ADMINISTRADOR'?nav.filter(item=>['/dashboard','/productos','/usuarios','/reportes'].includes(item.path)):user.role==='ALMACENERO'?nav.filter(item=>['/almacen','/inventario','/entradas'].includes(item.path)):[...nav.filter(item=>['/cajero','/ventas/nueva','/ventas','/turnos-caja'].includes(item.path)),...nav.filter(item=>item.path==='/precios')].slice(0,4);
  useEffect(()=>{if(mobileOpen)document.querySelector<HTMLButtonElement>('#artico-sidebar .artico-mobile-close')?.focus()},[mobileOpen]);
  const isActive=(route:string)=>route===path||(['/productos','/entradas','/usuarios','/sucursales','/precios','/inventario','/proveedores','/clientes','/categorias','/ventas/nueva','/comprobantes'].includes(route)&&path.startsWith(route+'/'));
  return <div className={`workspace-shell ${collapsed?'sidebar-collapsed':''} ${mobileOpen?'mobile-nav-open':''}`}>
    <a className="skip" href="#artico-content" tabIndex={mobileOpen?-1:0}>{t("Saltar al contenido")}</a>
    {mobileOpen&&<button className="artico-overlay" tabIndex={-1} onClick={closeMobile} aria-label={t("Cerrar menú")}/>}
    <aside id="artico-sidebar" className="artico-sidebar" role={mobileOpen?"dialog":undefined} aria-modal={mobileOpen||undefined} aria-label={t("Menú principal")}>
      <button type="button" className="artico-mobile-close" onClick={closeMobile} aria-label={t("Cerrar menú")}><Symbol name="close"/></button>
      <div className="artico-logo">
        <button type="button" className="artico-logo-icon artico-sidebar-toggle" aria-controls="artico-sidebar" aria-expanded={!collapsed} title={t(collapsed?'Expandir menú':'Contraer menú')} onClick={()=>setCollapsed(v=>!v)} aria-label={t(collapsed?'Expandir menú':'Contraer menú')}>
          {business?.logo_url&&!logoFailed?<img className="artico-brand-image" src={business.logo_url} alt="" onError={()=>setLogoFailed(true)}/>:<Symbol name="storefront"/>}
          <span className="artico-sidebar-direction" aria-hidden="true"><Symbol name={collapsed?'chevron_right':'chevron_left'}/></span>
        </button>
        <div className="artico-nav-text"><strong title={business?.trade_name}>{business?.trade_name||"Minimarket Ártico"}</strong><small>{t(user.role==='ADMINISTRADOR'?'Admin Multi-Sucursal':roleLabel(user.role))}</small></div>
      </div>
      <nav className="artico-nav" aria-label={t("Menú principal")} onFocus={event=>revealMenuFocus(event.target,event.currentTarget)}>
        {nav.map(item=><button type="button" key={item.path} title={t(item.label)} aria-label={t(item.label)} className={isActive(item.path)?'selected':''} aria-current={isActive(item.path)?'page':undefined} onClick={()=>{if(mobileOpen){if(item.path===path)closeMobile();else setMobileOpen(false)}navigate(item.path)}}><Symbol name={item.icon}/><span className="artico-nav-text">{t(item.label)}</span></button>)}
      </nav>
      <div className="artico-account"><div className="artico-avatar">{initials}</div><div className="artico-nav-text"><strong>{user.fullName}</strong><small>{t("Sesión activa")}</small></div><button type="button" className="artico-exit" onClick={()=>setLogout(true)} aria-label={t("Cerrar sesión")}><Symbol name="logout"/><span className="artico-sheet-exit-text">{t("Salir")}</span></button></div>
    </aside>
    <div className="artico-main" inert={mobileOpen}>
      <header className="artico-topbar" ref={headerRef}>
        <button type="button" className="artico-mobile-home" onClick={()=>navigate(nav[0].path)} aria-label={t("Inicio")} title={business?.trade_name||"Minimarket Ártico"}>{business?.logo_url&&!logoFailed?<img src={business.logo_url} alt="" onError={()=>setLogoFailed(true)}/>:<Symbol name="storefront"/>}</button>
        <div className="artico-mobile-brand">{business?.logo_url&&!logoFailed?<img src={business.logo_url} alt="" onError={()=>setLogoFailed(true)}/>:<Symbol name="storefront"/>}<strong>{business?.trade_name||"Minimarket Ártico"}</strong></div><WorkspaceContext context={context}/>
        <div className="artico-topright"><LanguagePicker/><span className="artico-divider"/><span className="artico-avatar">{initials}</span><div className="artico-top-user"><strong>{user.fullName}</strong><small>{t(roleLabel(user.role))}</small></div><button className="artico-icon-button artico-desktop-exit" type="button" onClick={()=>setLogout(true)} title={t("Cerrar sesión")} aria-label={t("Cerrar sesión")}><Symbol name="logout"/></button><button className="artico-mobile-profile" type="button" onClick={()=>setLogout(true)} aria-label={initials+" — "+user.fullName+" — "+t("Cerrar sesión")}>{initials}</button></div>
      </header>
      <main className="artico-content" id="artico-content" ref={mainRef} onFocus={event=>revealFocusedControl(event.target)} tabIndex={-1}><ConnectionNotice/>{['/dashboard','/productos','/almacen','/inventario','/ventas/nueva','/precios'].includes(path)||path.startsWith('/ventas/nueva/')||path.startsWith('/precios/detalle/')||path.startsWith('/inventario/detalle/')?<CurrencyReference/>:null}{children}</main>
    </div>
    <nav className="artico-bottom-nav" ref={quickNavRef} aria-label={t("Navegación rápida")} inert={mobileOpen}>
      {quickNav.map(item=><button key={item.path} type="button" aria-current={isActive(item.path)?'page':undefined} aria-label={t(item.label)} onClick={()=>navigate(item.path)}><Symbol name={item.icon}/><span>{t(item.path==='/dashboard'?'Inicio':item.path==='/ventas/nueva'?'POS':item.path==='/turnos-caja'?'Caja':item.label)}</span></button>)}
      <button type="button" ref={mobileToggle} aria-controls="artico-sidebar" aria-expanded={mobileOpen} onClick={()=>setMobileOpen(v=>!v)}><Symbol name="menu"/><span>{t("Más")}</span></button>
    </nav>
    <OperationDialog operation="logout" open={logout} onCancel={()=>setLogout(false)} onConfirm={()=>{setLogout(false);onLogout()}}/>
  </div>
}
