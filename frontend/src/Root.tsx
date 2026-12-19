import {t,useLocale,useCurrencyPreference} from './i18n';
import { useEffect,useRef, useState,type ReactNode } from 'react';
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
import { CashierHome,CashierSalesHistory } from './components/artico/CashierWorkspace';
import { CashierReceipts } from './components/artico/CashierReceipts';
import { SuppliersPage, isSupplierPath } from './components/artico/Suppliers';
import { CustomersPage, isCustomerPath } from './components/artico/Customers';
import { TransfersPage, TRANSFERS_PATH } from './components/artico/Transfers';
import { CashShiftsPage } from './components/artico/CashShiftsPage';
import { CashRegistersPage } from './components/artico/CashRegistersPage';
import { CategoriesPage,isCategoryPath } from './components/artico/Categories';
import { RoleAccessPage } from './components/artico/RoleAccessPage';
import { ReportsPage } from './components/artico/ReportsPage';
import { InventoryMovementPage,INVENTORY_MOVE_PATH } from './components/artico/InventoryControls';

const LOGIN_PATH='/login';
const isProductPath=(path:string)=>path==='/productos'||path==='/productos/nuevo'||/^\/productos\/editar\/[^/]+$/.test(path);
const isUserPath=(path:string)=>crudRoute('/usuarios',path).kind!=='other';
const isBranchPath=(path:string)=>crudRoute('/sucursales',path).kind!=='other';
const inventoryPath=(path:string)=>path==='/inventario'||detailRouteId('/inventario',path)!==null;
const pricePath=(path:string)=>path==='/precios'||detailRouteId('/precios',path)!==null;
const routeId=(root:string,path:string)=>path.startsWith(root+'/')&&/^[1-9]\d{0,18}$/.test(path.slice(root.length+1))&&BigInt(path.slice(root.length+1))<=9223372036854775807n?path.slice(root.length+1):null;
const isAllowed=(user:SessionUser,path:string)=>{
  const available=navFor(user.role,user.permissions);
  const offers=(p:string)=>available.some(item=>item.path===p);
  return offers(path)
    || (offers('/proveedores')&&isSupplierPath(path))
    || (offers('/clientes')&&isCustomerPath(path))
    || (offers('/categorias')&&isCategoryPath(path))
    || (offers('/productos')&&isProductPath(path)&&Boolean(user.permissions?.includes('catalog:write')))
    || (offers('/usuarios')&&isUserPath(path))
    || (offers('/sucursales')&&isBranchPath(path))
    || (offers('/entradas')&&isReceiptPath(path))
    || (offers('/inventario')&&(inventoryPath(path)||(path===INVENTORY_MOVE_PATH&&Boolean(user.permissions?.includes('inventory:write')))))
    || (offers('/precios')&&pricePath(path))
    || (offers('/ventas/nueva')&&routeId('/ventas/nueva',path)!==null)
    || (offers('/comprobantes')&&routeId('/comprobantes',path)!==null);
};
const home=(user:SessionUser)=>navFor(user.role,user.permissions)[0].path;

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
    else if(session&&!isAllowed(session.user,path))navigate(home(session.user),true);
  },[path,session]);
  useEffect(()=>{
    const expired=()=>{setPendingRoute(null);setSession(null);setData(null);setBusiness(null);setBranch('');setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');navigate(LOGIN_PATH,true)};
    window.addEventListener(SESSION_EXPIRED_EVENT,expired);
    return()=>window.removeEventListener(SESSION_EXPIRED_EVENT,expired);
  },[]);
  useEffect(()=>{
    if(!session||session.user.role!=='ADMINISTRADOR'||!session.user.permissions?.includes('dashboard:view'))return;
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
    saveSession(next);setNotice('');setWelcome('¡Hola, '+next.user.fullName.split(' ')[0]+'!');setData(null);setBusiness(null);setError('');setBranch('');setSession(next);navigate(home(next.user));
  };
  const logout=()=>{
    const token=session?.token;
    try{const prefix='minimarket.catalog.draft.v1.'+session?.user.id+':';for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith(prefix))sessionStorage.removeItem(key)}}catch{/* storage may be unavailable */}
    clearSession();setSession(null);setData(null);setBusiness(null);setBranch('');setNotice('Sesión cerrada en este dispositivo.');navigate(LOGIN_PATH);
    if(token)fetch('/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
  };
  if(!session)return <LoginPage notice={notice} onLogin={login}/>;
  const admin=session.user.role==='ADMINISTRADOR';
  const mode=workspaceContextMode(session.user.role,path);
  const branches=data?.branches.map(b=>({id:String(b.id),code:String(b.code),name:String(b.name)}))??[];
  const context:WorkspaceContextValue=mode==='assigned'?{kind:'assigned',name:session.user.branchName}
    :mode==='filter'&&branches.length?{kind:'filter',branches,value:branch,onChange:setBranch}
    :{kind:'global',scope:mode==='catalog'?'catalog':mode==='filter'?'branches':'business'};
  let content:ReactNode=null;
  if(isAllowed(session.user,path)){
    if(path==='/sin-acceso')content=<section className="artico-panel" role="status"><h1>{t('Sin acceso operativo')}</h1><p>{t('Tu rol no tiene módulos habilitados. Consulta al administrador.')}</p></section>;
    else if(isSupplierPath(path))content=<SuppliersPage path={path} navigate={navigate}/>;
    else if(isCustomerPath(path))content=<CustomersPage path={path} navigate={navigate}/>;
    else if(isCategoryPath(path))content=<CategoriesPage path={path} navigate={navigate}/>;
    else if(path===TRANSFERS_PATH)content=<TransfersPage user={session.user}/>;
    else if(path===INVENTORY_MOVE_PATH)content=<InventoryMovementPage navigate={navigate}/>;
    else if(inventoryPath(path))content=<InventoryPage path={path} navigate={navigate}/>;
    else if(path==='/turnos-caja')content=<CashShiftsPage navigate={navigateFromShell}/>;
    else if(admin&&path==='/cajas')content=<CashRegistersPage branchId={branch} hasShellBranchFilter={branches.length>0}/>;
    else if(admin&&path==='/roles')content=<RoleAccessPage/>;
    else if(admin&&path==='/reportes')content=<ReportsPage branch={branch}/>;
    else if(admin&&path==='/negocio')content=<BusinessPage onSaved={businessSaved}/>;
    else if(admin&&isBranchPath(path))content=<BranchesPage path={path} navigate={navigate} onChanged={()=>setRetry(v=>v+1)}/>;
    else if(admin&&isUserPath(path))content=<Users path={path} navigate={navigate} currentUser={session.user} branchId={branch} onBranchChange={setBranch}/>;
    else if(admin&&isProductPath(path))content=<App user={session.user} onLogout={logout} pathname={path} navigate={navigate} welcome={welcome}/>;
    else if(admin)content=loading?<div className="loading-state" role="status">{t("Consultando datos del negocio…")}</div>:error||!data?<div className="artico-panel artico-error-panel" role="alert"><Symbol name="info"/><h2>{t("No se pudo consultar el panel")}</h2><p>{t(error||'No hay información disponible.')}</p><button className="artico-primary" onClick={()=>setRetry(v=>v+1)}>{t("Reintentar")}</button></div>:<AdminPage path={path} data={data} branch={branch} navigate={navigate}/>;
    else if(path==='/almacen')content=<WarehouseHome navigate={navigate}/>;
    else if(path==='/cajero')content=<CashierHome navigate={navigateFromShell} user={session.user}/>;
    else if(path==='/ventas')content=<CashierSalesHistory navigate={navigateFromShell}/>;
    else if(path==='/comprobantes'||routeId('/comprobantes',path))content=<CashierReceipts path={path} navigate={navigateFromShell}/>;
    else if(path==='/ventas/nueva'||routeId('/ventas/nueva',path))content=<SalePreparationPage key={path} saleId={routeId('/ventas/nueva',path)} navigate={navigateFromShell}/>;
    else if(isReceiptPath(path))content=<ReceivingPage path={path} navigate={navigate} branchName={session.user.branchName??''}/>;
    else content=<PricesPage path={path} navigate={navigate} warehouse={session.user.role==='ALMACENERO'} stockMode={session.user.role==='ALMACENERO'&&session.user.permissions?.includes('inventory:read')?'physical':session.user.role==='CAJERO'&&session.user.permissions?.includes('sales:manage')?'sellable':undefined}/>;
  }
  return <DirtyFormContext.Provider value={dirtyForm}><ArticoShell user={session.user} business={business} path={path} navigate={navigateFromShell} onLogout={logout} context={context}>
    {content}
  </ArticoShell>
  <OperationDialog operation="discard" open={pendingRoute!==null} onCancel={()=>setPendingRoute(null)}
    onConfirm={()=>{if(!pendingRoute)return;dirtyForm.current?.discard();dirtyForm.current=null;setPendingRoute(null);if(pendingRoute.index!==undefined)window.history.go(pendingRoute.index-historyIndex.current);else navigate(pendingRoute.target)}}/>
  </DirtyFormContext.Provider>;
}
