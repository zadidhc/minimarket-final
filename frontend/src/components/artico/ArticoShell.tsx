import {t,useLocale,localDateLocale} from '../../i18n';
import { useEffect, useState, type ReactNode } from 'react';
import {LanguagePicker} from './LanguagePicker';
import type { SessionUser } from '../../auth/session';
import { ConfirmDialog } from '../ui/ConfirmDialog';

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
export function navFor(role:string):NavItem[]{
  if(role==='ADMINISTRADOR')return adminNav;
  if(role==='ALMACENERO')return [
    {path:'/inventario',label:'Existencias',icon:'inventory'},
    {path:'/precios',label:'Catálogo de productos',icon:'inventory_2'},
  ];
  return [{path:'/precios',label:'Consulta de precios',icon:'search'}];
}
export const roleLabel=(role:string)=>role==='ADMINISTRADOR'?'Administrador':role==='ALMACENERO'?'Almacenero':'Cajero';
export function ArticoShell({user,path,navigate,onLogout,children,branchControl,business}:{
  user:SessionUser;path:string;navigate:(path:string)=>void;onLogout:()=>void;children:ReactNode;branchControl?:ReactNode;business?:{trade_name:string;logo_url:string|null}|null
}){
  const [logoFailed,setLogoFailed]=useState(false);
  useEffect(()=>setLogoFailed(false),[business?.logo_url]);
  const [collapsed,setCollapsed]=useState(false);
  const [mobileOpen,setMobileOpen]=useState(false);
  const [logout,setLogout]=useState(false);
  useEffect(()=>{setMobileOpen(false)},[path]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setMobileOpen(false)};
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
  },[]);
  const initials=user.fullName.split(' ').filter(Boolean).slice(0,2).map(v=>v[0]).join('').toUpperCase();
  const nav=navFor(user.role);
  const isActive=(route:string)=>route===path||(route==='/productos'&&path.startsWith('/productos/'));
  return <div className={`workspace-shell ${collapsed?'sidebar-collapsed':''} ${mobileOpen?'mobile-nav-open':''}`}>
    <a className="skip" href="#artico-content">{t("Saltar al contenido")}</a>
    {mobileOpen&&<button className="artico-overlay" onClick={()=>setMobileOpen(false)} aria-label={t("Cerrar menú")}/>}
    <aside className="artico-sidebar" aria-label={t("Menú principal")}>
      <div className="artico-logo"><span className="artico-logo-icon">{business?.logo_url&&!logoFailed?<img className="artico-brand-image" src={business.logo_url} alt={t("Logotipo del negocio")} onError={()=>setLogoFailed(true)}/>:<Symbol name="storefront"/>}</span><div className="artico-nav-text"><strong title={business?.trade_name}>{business?.trade_name||"Minimarket Ártico"}</strong><small>{t(user.role==='ADMINISTRADOR'?'Admin Multi-Sucursal':roleLabel(user.role))}</small></div></div>
      <nav className="artico-nav">
        {nav.map(item=><button type="button" key={item.path} title={t(item.label)} className={isActive(item.path)?'selected':''} aria-current={isActive(item.path)?'page':undefined} onClick={()=>navigate(item.path)}><Symbol name={item.icon}/><span className="artico-nav-text">{t(item.label)}</span></button>)}
      </nav>
      <div className="artico-account"><div className="artico-avatar">{initials}</div><div className="artico-nav-text"><strong>{user.fullName}</strong><small>{t("Sesión activa")}</small></div><button type="button" className="artico-exit" onClick={()=>setLogout(true)} aria-label={t("Cerrar sesión")}><Symbol name="logout"/></button></div>
    </aside>
    <div className="artico-main">
      <header className="artico-topbar">
        <button type="button" className="artico-icon-button desktop-menu" title={t(collapsed?'Expandir menú':'Contraer menú')} onClick={()=>setCollapsed(v=>!v)} aria-label={t(collapsed?'Expandir menú':'Contraer menú')}><Symbol name="menu"/></button>
        <button type="button" className="artico-icon-button mobile-menu" onClick={()=>setMobileOpen(v=>!v)} aria-expanded={mobileOpen} aria-label={t("Abrir menú")}><Symbol name="menu"/></button>
        <div className="artico-mobile-brand">{business?.logo_url&&!logoFailed?<img src={business.logo_url} alt="" onError={()=>setLogoFailed(true)}/>:<Symbol name="storefront"/>}<strong>{business?.trade_name||"Minimarket Ártico"}</strong></div><div className="artico-location"><Symbol name="location_on"/><span className="location-label">{t("Sucursal:")}</span>{branchControl||<strong>{user.branchName||t('Asignada')}</strong>}</div>
        <div className="artico-topright"><LanguagePicker/><span className="artico-divider"/><span className="artico-avatar">{initials}</span><div className="artico-top-user"><strong>{user.fullName}</strong><small>{t(roleLabel(user.role))}</small></div><button className="artico-icon-button" type="button" onClick={()=>setLogout(true)} title={t("Cerrar sesión")} aria-label={t("Cerrar sesión")}><Symbol name="logout"/></button></div>
      </header>
      <div className="artico-content" id="artico-content" tabIndex={-1}>{children}</div>
    </div>
    <ConfirmDialog open={logout} title={t("¿Cerrar sesión?")} message={t("Se cerrará la sesión. Los borradores locales de productos sin guardar se eliminarán.")} confirmLabel={t("Cerrar sesión")} cancelLabel={t("Cancelar")} variant="default" onCancel={()=>setLogout(false)} onConfirm={()=>{setLogout(false);onLogout()}}/>
  </div>
}
