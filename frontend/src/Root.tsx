import {t,useLocale,useCurrencyPreference} from './i18n';
import { useEffect, useState } from 'react';
import App from './App';
import { clearSession, loadSession, saveSession, SESSION_EXPIRED_EVENT, type Session } from './auth/session';
import { LoginPage } from './components/auth/LoginPage';
import { ArticoShell, navFor, Symbol } from './components/artico/ArticoShell';
import {BusinessPage,BranchesPage,type Business} from './components/artico/Organization';
import { AdminPage, InventoryPage, PricesPage, readApi, type Overview } from './components/artico/Management';
import { Users } from './components/artico/Users';
import { ReceivingPage, isReceiptPath } from './components/artico/Receiving';

const LOGIN_PATH='/login';
const isProductPath=(path:string)=>path==='/productos'||path==='/productos/nuevo'||/^\/productos\/editar\/[^/]+$/.test(path);
const isAllowed=(role:string,path:string)=>navFor(role).some(item=>item.path===path)||(role==='ADMINISTRADOR'&&isProductPath(path))||(role==='ALMACENERO'&&isReceiptPath(path));
const home=(role:string)=>navFor(role)[0].path;

export default function Root(){
  useLocale();
  useCurrencyPreference();
  const [session,setSession]=useState<Session|null>(()=>loadSession());
  const [notice,setNotice]=useState('');
  const [welcome,setWelcome]=useState('');
  const [path,setPath]=useState(()=>window.location.pathname);
  const [branch,setBranch]=useState('');
  const [business,setBusiness]=useState<Business|null>(null);
  const [data,setData]=useState<Overview|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const navigate=(target:string,replace=false)=>{
    if(window.location.pathname!==target){
      if(replace)window.history.replaceState(null,'',target);
      else window.history.pushState(null,'',target);
    }
    setPath(target);
    window.scrollTo(0,0);
  };
  useEffect(()=>{const pop=()=>setPath(window.location.pathname);window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[]);
  useEffect(()=>{
    if(!session&&path!==LOGIN_PATH)navigate(LOGIN_PATH,true);
    else if(session&&!isAllowed(session.user.role,path))navigate(home(session.user.role),true);
  },[path,session]);
  useEffect(()=>{
    const expired=()=>{setSession(null);setData(null);setBusiness(null);setBranch('');setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');navigate(LOGIN_PATH,true)};
    window.addEventListener(SESSION_EXPIRED_EVENT,expired);
    return()=>window.removeEventListener(SESSION_EXPIRED_EVENT,expired);
  },[]);
  useEffect(()=>{
    if(!session||session.user.role!=='ADMINISTRADOR')return;
    let active=true;
    setLoading(true);setError('');
    readApi<Overview>('/api/admin/overview'+(branch?'?branchId='+encodeURIComponent(branch):'')).then(d=>{if(active)setData(d)}).catch(e=>{if(active){setData(null);setError(e instanceof Error?e.message:'No se pudo consultar el panel.')}}).finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[session,branch,path,retry]);
  useEffect(()=>{
    if(!session)return;
    let active=true;let request=0;
    const refresh=()=>{const current=++request;readApi<Business>('/api/workspace/business').then(value=>{if(active&&current===request)setBusiness(value)}).catch(()=>{})};
    refresh();window.addEventListener('focus',refresh);
    const storage=(e:StorageEvent)=>{if(e.key==='minimarket.business.changed')refresh()};
    window.addEventListener('storage',storage);
    return()=>{active=false;window.removeEventListener('focus',refresh);window.removeEventListener('storage',storage)};
  },[session]);
  const businessSaved=(value:Business)=>{
    setBusiness(value);setData(old=>old?{...old,business:value}:old);
    try{localStorage.setItem('minimarket.business.changed',String(Date.now()))}catch{/* optional cross-tab refresh */}
  };
  const login=(next:Session)=>{
    saveSession(next);setNotice('');setWelcome('¡Hola, '+next.user.fullName.split(' ')[0]+'!');setData(null);setBusiness(null);setError('');setBranch('');setSession(next);navigate(home(next.user.role));
  };
  const logout=()=>{
    const token=session?.token;
    try{const prefix='minimarket.catalog.draft.v1.'+session?.user.id+':';for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(prefix))sessionStorage.removeItem(key)}}catch{/* storage may be unavailable */}
    clearSession();setSession(null);setData(null);setBusiness(null);setBranch('');setNotice('Cerraste sesión correctamente.');navigate(LOGIN_PATH);
    if(token)fetch('/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
  };
  if(!session)return <LoginPage notice={notice} onLogin={login}/>;
  const admin=session.user.role==='ADMINISTRADOR';
  return <ArticoShell user={session.user} business={business} path={path} navigate={navigate} onLogout={logout} branchControl={admin&&isProductPath(path)?<strong>{t("Catálogo global")}</strong>:admin&&data?<select aria-label={t("Filtrar sucursal")} value={branch} onChange={event=>setBranch(event.target.value)}><option value="">{t('Todas')} ({data.branches.length})</option>{data.branches.map(b=><option key={String(b.id)} value={String(b.id)}>{String(b.code)} — {String(b.name)}</option>)}</select>:undefined}>
    {admin&&path==='/negocio'?<BusinessPage onSaved={businessSaved}/>:admin&&path==='/sucursales'?<BranchesPage onChanged={()=>setRetry(v=>v+1)}/>:admin&&path==='/usuarios'?<Users currentUser={session.user} branchId={branch} onBranchChange={setBranch}/>:admin&&isProductPath(path)?<App user={session.user} onLogout={logout} pathname={path} navigate={navigate} welcome={welcome}/>:admin?loading?<div className="loading-state" role="status">{t("Consultando datos del negocio…")}</div>:error||!data?<div className="artico-panel artico-error-panel" role="alert"><Symbol name="info"/><h2>{t("No se pudo consultar el panel")}</h2><p>{t(error||'No hay información disponible.')}</p><button className="artico-primary" onClick={()=>setRetry(v=>v+1)}>{t("Reintentar")}</button><button className="artico-text-button" onClick={()=>navigate('/productos')}>{t("Ir al catálogo")}</button></div>:<AdminPage path={path} data={data} branch={branch} navigate={navigate}/>:path==='/inventario'&&session.user.role==='ALMACENERO'?<InventoryPage/>:isReceiptPath(path)&&session.user.role==='ALMACENERO'?<ReceivingPage path={path} navigate={navigate} branchName={session.user.branchName??''}/>:<PricesPage/>}
  </ArticoShell>;
}
