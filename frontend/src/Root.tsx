import {t,useLocale,useCurrencyPreference} from './i18n';
import { useEffect,useRef, useState } from 'react';
import App from './App';
import { clearSession, loadSession, saveSession, SESSION_EXPIRED_EVENT, type Session, type SessionUser } from './auth/session';
import { LoginPage } from './components/auth/LoginPage';
import { ArticoShell, navFor, Symbol } from './components/artico/ArticoShell';
import type {WorkspaceContextValue} from './components/artico/WorkspaceContext';
import {hasScopedOverview,workspaceContextMode} from './components/artico/workspaceContextPolicy';
import {BusinessPage,BranchesPage,type Business} from './components/artico/Organization';
import { AdminPage, InventoryPage, PricesPage, readApi, type Overview } from './components/artico/Management';
import {DirtyFormContext,type DirtyForm} from './components/ui/useBeforeUnload';
import {OperationDialog} from './components/ui/OperationDialog';
import {crudRoute,detailRouteId} from './components/ui/formPolicy';
import { Users } from './components/artico/Users';
import { ReceivingPage, isReceiptPath } from './components/artico/Receiving';
import { WarehouseHome } from './components/artico/WarehouseHome';
import { SalePreparationPage } from './components/artico/SalePreparationPage';
import { SuppliersPage, isSupplierPath } from './components/artico/Suppliers';
import { CustomersPage, isCustomerPath } from './components/artico/Customers';
import { TransfersPage, TRANSFERS_PATH } from './components/artico/Transfers';
import { CashShiftsPage } from './components/artico/CashShiftsPage';

const LOGIN_PATH='/login';
const isProductPath=(path:string)=>path==='/productos'||path==='/productos/nuevo'||/^\/productos\/editar\/[^/]+$/.test(path);
const isUserPath=(path:string)=>crudRoute('/usuarios',path).kind!=='other';
const isBranchPath=(path:string)=>crudRoute('/sucursales',path).kind!=='other';
const inventoryPath=(path:string)=>path==='/inventario'||detailRouteId('/inventario',path)!==null;
const pricePath=(path:string)=>path==='/precios'||detailRouteId('/precios',path)!==null;
const isAllowed=(user:SessionUser,path:string)=>{
  const role=user.role;
  const available=navFor(role,user.permissions);
  return available.some(item=>item.path===path)
    || (available.some(item=>item.path==='/proveedores')&&isSupplierPath(path))
    || (available.some(item=>item.path==='/clientes')&&isCustomerPath(path))
    || (role==='ADMINISTRADOR'&&(isProductPath(path)||isUserPath(path)||isBranchPath(path)))
    || (role==='ALMACENERO'&&(isReceiptPath(path)||inventoryPath(path)))
    || ((role==='ALMACENERO'||role==='CAJERO')&&pricePath(path));
};
const home=(role:string)=>navFor(role)[0].path;

export default function Root(){
  useLocale();
  useCurrencyPreference();
  const [session,setSession]=useState<Session|null>(()=>loadSession());
  const [notice,setNotice]=useState('');
  const [welcome,setWelcome]=useState('');
  const [path,setPath]=useState(()=>window.location.pathname);
  const [branch,setBranch]=useState('');
  const overviewBranch=hasScopedOverview(path)?branch:'';
  const [business,setBusiness]=useState<Business|null>(null);
  const [data,setData]=useState<Overview|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const dirtyForm=useRef<DirtyForm|null>(null);
  const [pendingRoute,setPendingRoute]=useState<{target:string;index?:number}|null>(null);
  const currentPath=useRef(path);
  const historyIndex=useRef(Number.isInteger(window.history.state?.articoIndex)?Number(window.history.state.articoIndex):0);
  const restoring=useRef(false);
  const pendingPop=useRef<{target:string;index:number}|null>(null);
  const navigate=(target:string,replace=false)=>{
    if(window.location.pathname!==target){
      if(replace)window.history.replaceState({articoIndex:historyIndex.current},'',target);
      else{historyIndex.current++;window.history.pushState({articoIndex:historyIndex.current},'',target)}
    }
    currentPath.current=target;setPath(target);
    window.scrollTo(0,0);
  };
  const navigateFromShell=(target:string)=>{
    if(target===currentPath.current)return;
    if(dirtyForm.current)setPendingRoute({target});
    else navigate(target);
  };
  useEffect(()=>{
    window.history.replaceState({...window.history.state,articoIndex:historyIndex.current},'',window.location.href);
    const pop=(event:PopStateEvent)=>{
      const target=window.location.pathname;
      const index=event.state?.articoIndex;
      if(restoring.current){restoring.current=false;setPendingRoute(pendingPop.current);pendingPop.current=null;return}
      if(target===currentPath.current){if(Number.isInteger(index))historyIndex.current=index;return}
      if(dirtyForm.current){
        if(Number.isInteger(index)&&index!==historyIndex.current){
          restoring.current=true;pendingPop.current={target,index};
          window.history.go(historyIndex.current-index);
        }else{
          window.history.pushState({articoIndex:historyIndex.current},'',currentPath.current);
          setPendingRoute({target});
        }
      }else{
        if(Number.isInteger(index))historyIndex.current=index;
        currentPath.current=target;setPath(target)
      }
    };
    window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop);
  },[]);
  useEffect(()=>{
    if(!session&&path!==LOGIN_PATH)navigate(LOGIN_PATH,true);
    else if(session&&!isAllowed(session.user,path))navigate(home(session.user.role),true);
  },[path,session]);
  useEffect(()=>{
    const expired=()=>{setPendingRoute(null);setSession(null);setData(null);setBusiness(null);setBranch('');setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');navigate(LOGIN_PATH,true)};
    window.addEventListener(SESSION_EXPIRED_EVENT,expired);
    return()=>window.removeEventListener(SESSION_EXPIRED_EVENT,expired);
  },[]);
  useEffect(()=>{
    if(!session||session.user.role!=='ADMINISTRADOR')return;
    let active=true;
    setLoading(true);setError('');
    readApi<Overview>('/api/admin/overview'+(overviewBranch?'?branchId='+encodeURIComponent(overviewBranch):'')).then(d=>{if(active)setData(d)}).catch(e=>{if(active){setData(null);setError(e instanceof Error?e.message:'No se pudo consultar el panel.')}}).finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[session,overviewBranch,path,retry]);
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
  const mode=workspaceContextMode(session.user.role,path);
  const branches=data?.branches.map(b=>({id:String(b.id),code:String(b.code),name:String(b.name)}))??[];
  const context:WorkspaceContextValue=mode==='assigned'?{kind:'assigned',name:session.user.branchName}
    :mode==='filter'&&branches.length?{kind:'filter',branches,value:branch,onChange:setBranch}
    :{kind:'global',scope:mode==='catalog'?'catalog':mode==='filter'?'branches':'business'};
  return <DirtyFormContext.Provider value={dirtyForm}><ArticoShell user={session.user} business={business} path={path} navigate={navigateFromShell} onLogout={logout} context={context}>
    {isAllowed(session.user,path)&&isSupplierPath(path)?<SuppliersPage path={path} navigate={navigate}/>:
      isAllowed(session.user,path)&&isCustomerPath(path)?<CustomersPage path={path} navigate={navigate}/>:
      isAllowed(session.user,path)&&path===TRANSFERS_PATH?<TransfersPage user={session.user}/>:
      isAllowed(session.user,path)&&path==='/turnos-caja'?<CashShiftsPage navigate={navigateFromShell}/>:
      admin&&path==='/negocio'?<BusinessPage onSaved={businessSaved}/>:admin&&isBranchPath(path)?<BranchesPage path={path} navigate={navigate} onChanged={()=>setRetry(v=>v+1)}/>:admin&&isUserPath(path)?<Users path={path} navigate={navigate} currentUser={session.user} branchId={branch} onBranchChange={setBranch}/>:admin&&isProductPath(path)?<App user={session.user} onLogout={logout} pathname={path} navigate={navigate} welcome={welcome}/>:admin?loading?<div className="loading-state" role="status">{t("Consultando datos del negocio…")}</div>:error||!data?<div className="artico-panel artico-error-panel" role="alert"><Symbol name="info"/><h2>{t("No se pudo consultar el panel")}</h2><p>{t(error||'No hay información disponible.')}</p><button className="artico-primary" onClick={()=>setRetry(v=>v+1)}>{t("Reintentar")}</button><button className="artico-text-button" onClick={()=>navigate('/productos')}>{t("Ir al catálogo")}</button></div>:<AdminPage path={path} data={data} branch={branch} navigate={navigate}/>:path==='/almacen'&&session.user.role==='ALMACENERO'?<WarehouseHome navigate={navigate}/>:path==='/ventas/nueva'&&session.user.role==='CAJERO'?<SalePreparationPage navigate={navigateFromShell}/>:inventoryPath(path)&&session.user.role==='ALMACENERO'?<InventoryPage path={path} navigate={navigate}/>:isReceiptPath(path)&&session.user.role==='ALMACENERO'?<ReceivingPage path={path} navigate={navigate} branchName={session.user.branchName??''}/>:<PricesPage path={path} navigate={navigate} warehouse={session.user.role==='ALMACENERO'}/>}
  </ArticoShell>
  <OperationDialog operation="discard" open={pendingRoute!==null} onCancel={()=>setPendingRoute(null)}
    onConfirm={()=>{if(!pendingRoute)return;dirtyForm.current?.discard();dirtyForm.current=null;setPendingRoute(null);if(pendingRoute.index!==undefined)window.history.go(pendingRoute.index-historyIndex.current);else navigate(pendingRoute.target)}}/>
  </DirtyFormContext.Provider>;
}
