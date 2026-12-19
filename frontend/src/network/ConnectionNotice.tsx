import {Feedback} from '../components/ui/Feedback';
import {useEffect,useRef,useState} from 'react';
import {t,useLocale} from '../i18n';
import {connection,useConnection} from './browserConnection';
import {LOST} from './connectivity';
import './connection.css';

const labels:Record<string,string>={
  sales:'Punto de venta','cash-shifts':'Turno de caja','stock-receipts':'Entradas de mercadería',
  'stock-transfers':'Transferencias',customers:'Clientes',suppliers:'Proveedores',products:'Catálogo',categories:'Categorías',inventory:'Existencias','cash-registers':'Cajas','role-access':'Roles y permisos',
  admin:'Administración',organization:'Negocio',branches:'Sucursales',business:'Negocio',other:'Operaciones',
};
export function ConnectionNotice(){
  useLocale();
  const state=useConnection();
  const [checking,setChecking]=useState(false);
  const [checked,setChecked]=useState(false);
  const box=useRef<HTMLElement>(null);
  const impaired=!state.online||state.guards.length>0;
  const bannerVisible=impaired||checked||state.revision>0;
  const actionMessage=!state.online?LOST:state.guards.length?'Resultado pendiente de verificación. Las escrituras siguen bloqueadas en estos módulos.':state.revision>0?'Se verificó el estado registrado en el servidor. Consulta el detalle antes de continuar.':'Conexión recuperada. Puedes volver a enviar operaciones.';
  useEffect(()=>{
    connection.scopeChanged();
    if(!navigator.onLine)connection.markLost();
    const lost=()=>connection.markLost();
    const check=()=>{void connection.checkHealth()};
    window.addEventListener('offline',lost);window.addEventListener('online',check);
    return()=>{window.removeEventListener('offline',lost);window.removeEventListener('online',check)};
  },[]);
  useEffect(()=>{
    if(state.online)return;
    setChecked(true);
    const id=window.setInterval(()=>{if(navigator.onLine)void connection.checkHealth()},8_000);
    return()=>window.clearInterval(id);
  },[state.online]);
  useEffect(()=>{
    if(!impaired)return;
    // Wait briefly for any native confirmation dialog to finish closing before shifting focus.
    let attempts=0;
    const attempt=()=>{
      if(document.querySelector('dialog[open]')&&++attempts<8)return;
      window.clearInterval(wait);
      box.current?.focus();
    };
    const wait=window.setInterval(attempt,60);
    return()=>window.clearInterval(wait);
  },[state.online,state.guards.length,impaired]);
  return bannerVisible?<section className={'connection-notice'+(impaired?' connection-impaired':'')} ref={box} tabIndex={-1} aria-label={t('Estado de conexión y operaciones')}>
    <Feedback tone={!state.online?'connection':state.guards.length?'warning':'success'}
      title={!state.online?'Conexión interrumpida':state.guards.length?'Resultado por confirmar':state.revision>0?'Resultado verificado':'Servidor disponible'}
      announce={impaired?'assertive':'polite'} detail={<>
        <p>{t(actionMessage)}</p>
        {state.guards.length>0&&<>
          <p>{state.guards.map(g=>t(labels[g.module]??labels.other!)).join(' · ')}</p>
          <p>{t('Si la consulta no permite confirmar el resultado, conserva el bloqueo y consulta a administración. No repitas el envío.')}</p>
        </>}
      </>} actions={impaired&&<button type="button" className="artico-btn artico-btn--secondary" disabled={checking} onClick={()=>{
        setChecking(true);setChecked(true);
        void connection.verify().finally(()=>{setChecking(false);requestAnimationFrame(()=>box.current?.focus())});
      }}>{t(checking?'Comprobando conexión…':'Comprobar conexión y resultado')}</button>}/>
  </section>:null;
}
