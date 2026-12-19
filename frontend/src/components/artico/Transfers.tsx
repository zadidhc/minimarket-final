import {Feedback} from '../ui/Feedback';
import {apiFetch, connection, useConnection} from '../../network/browserConnection';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {authHeader,notifySessionExpired,type SessionUser} from '../../auth/session';
import {formatBusinessTimestamp,formatCalendarDate,formatNumber,t,useLocale} from '../../i18n';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {FormActions,FormField,FormPage} from '../ui/FormComponents';
import {useBeforeUnload} from '../ui/useBeforeUnload';
import {ArticoButton} from './Controls';
import {EntryScrollTable} from './EntryScrollTable';
import {Title} from './Management';
import './transfers.css';

export const TRANSFERS_PATH='/transferencias';
const api='/api/stock-transfers';
type Head={id:string;originBranchId:string;destinationBranchId:string;originName:string;destinationName:string;status:string;reason:string|null;notes:string|null;userName:string;occurredAt:string};
type Line={id:string;productId:string;productCode:string;productName:string;quantity:string;batchId:string|null;batchCode:string|null;expirationDate:string|null};
type Detail=Head&{items:Line[]};
type DraftLine={key:number;productId:string;batchId:string;quantity:string};
type Options={branches:{id:string;name:string}[];products:{id:string;code:string;name:string;stock:string;tracksExpiration:boolean;unitOfMeasure:string}[];batches:{id:string;productId:string;code:string;expirationDate:string;stock:string}[]};
type Action='dispatch'|'receive'|'cancel';
const labels={
  es:{title:'Transferencias',intro:'Traslada mercadería entre sucursales y consulta su estado.',new:'Nueva transferencia',edit:'Editar borrador',detail:'Detalle de transferencia',origin:'Sucursal de origen',destination:'Sucursal de destino',reason:'Motivo',notes:'Observaciones',product:'Producto',code:'Código interno',quantity:'Cantidad',lot:'Lote de origen',stock:'Existencia:',adding:'Agregar línea',remove:'Quitar línea',none:'No hay transferencias registradas.',choose:'Selecciona una opción',chooseBranch:'Selecciona primero la sucursal de origen.',emptyOptions:'No hay existencias disponibles para transferir en esta sucursal.',needBranches:'Se necesitan al menos dos sucursales activas para transferir.',lines:'Productos de la transferencia',save:'Guardar borrador',saved:'Borrador guardado; no se descontó inventario.',dispatched:'Transferencia despachada; se descontó el origen.',received:'Transferencia recibida; se actualizó el destino.',cancelled:'Borrador cancelado; no se modificó inventario.',view:'Ver detalle',status:'Estado',date:'Registrada',actor:'Registrada por',previous:'Volver al inicio',next:'Más transferencias',back:'Volver al listado',loading:'Cargando…',dispatch:'Despachar transferencia',receive:'Confirmar recepción',cancel:'Cancelar transferencia',dispatchHint:'Se descontarán las existencias del origen una sola vez.',receiveHint:'Las existencias ingresarán al destino una sola vez.',cancelHint:'Se cancelará el borrador sin afectar existencias.',failure:'No se pudo completar la operación.',retry:'Recargar listado',busy:'Procesando…',confirmTitle:'Confirmar operación',pending:'Pendiente',transit:'En tránsito',done:'Recibida',void:'Cancelada'},
  en:{title:'Transfers',intro:'Move stock between branches and check its status.',new:'New transfer',edit:'Edit draft',detail:'Transfer details',origin:'Origin branch',destination:'Destination branch',reason:'Reason',notes:'Notes',product:'Product',code:'Internal code',quantity:'Quantity',lot:'Origin batch',stock:'Stock:',adding:'Add line',remove:'Remove line',none:'No transfers have been recorded.',choose:'Select an option',chooseBranch:'Select the origin branch first.',emptyOptions:'This branch has no stock available to transfer.',needBranches:'Transfers need at least two active branches.',lines:'Transfer items',save:'Save draft',saved:'Draft saved; no stock was deducted.',dispatched:'Transfer dispatched; stock was deducted from the origin.',received:'Transfer received; destination stock was updated.',cancelled:'Draft cancelled; stock did not change.',view:'View details',status:'Status',date:'Recorded',actor:'Recorded by',previous:'Back to first page',next:'More transfers',back:'Back to list',loading:'Loading…',dispatch:'Dispatch transfer',receive:'Confirm receipt',cancel:'Cancel transfer',dispatchHint:'Stock will be deducted from the origin once.',receiveHint:'Stock will be added to the destination once.',cancelHint:'The draft will be cancelled without affecting stock.',failure:'The operation could not be completed.',retry:'Reload list',busy:'Working…',confirmTitle:'Confirm action',pending:'Pending',transit:'In transit',done:'Received',void:'Cancelled'},
} as const;
type Language=keyof typeof labels;
const errorCopy:Record<string,readonly [string,string]>={
  TRANSFER_INVALID_FORM:['Completa los campos obligatorios y agrega al menos un producto.','Complete the required fields and add at least one product.'],
  TRANSFER_DISTINCT_BRANCHES:['Origen y destino deben ser sucursales distintas.','The origin and destination must be different branches.'],
  TRANSFER_BRANCH_UNAVAILABLE:['Una sucursal no está activa o disponible para esta operación.','A branch is not active or available for this operation.'],
  TRANSFER_FORBIDDEN_BRANCH:['Tu sucursal no puede ejecutar esta operación.','Your branch cannot perform this action.'],
  TRANSFER_INVALID_QUANTITY:['Ingresa una cantidad positiva válida; los productos por unidad se transfieren en números enteros.','Enter a valid positive quantity; items sold by unit require whole numbers.'],
  TRANSFER_DUPLICATE_LINE:['No repitas el mismo producto y lote.','Do not repeat a product and batch.'],
  TRANSFER_PRODUCT_UNAVAILABLE:['Un producto ya no está disponible en el origen.','A product is no longer available at the origin.'],
  TRANSFER_BATCH_INVALID:['Selecciona un lote válido del inventario de origen.','Select a valid batch from origin stock.'],
  TRANSFER_NOT_FOUND:['No se encontró la transferencia.','The transfer was not found.'],
  TRANSFER_STATE_CONFLICT:['El estado cambió y ya no se puede ejecutar esta operación.','The status changed and this action is no longer available.'],
  TRANSFER_INSUFFICIENT_STOCK:['No hay existencias suficientes en la sucursal de origen.','There is not enough stock at the origin branch.'],
  TRANSFER_INSUFFICIENT_BATCH:['Un lote no tiene existencias suficientes.','A batch has insufficient stock.'],
  TRANSFER_DESTINATION_LIMIT:['La cantidad supera el máximo de existencias del destino.','The quantity exceeds the destination stock limit.'],
  TRANSFER_MISSING_DISPATCH:['No se encontró el movimiento de salida; contacta al administrador.','The outbound movement was not found; contact an administrator.'],
};
const lineDefault={productId:'',batchId:'',quantity:''};
const actionHint={dispatch:'dispatchHint',receive:'receiveHint',cancel:'cancelHint'} as const;
const actionNotice={dispatch:'dispatched',receive:'received',cancel:'cancelled'} as const;
type Notice=keyof typeof labels.es;
const statusKeys:Record<string,Notice>={PENDIENTE:'pending',EN_TRANSITO:'transit',RECIBIDA:'done',CANCELADA:'void'};

async function request<T>(suffix='',method='GET',body?:unknown):Promise<T>{
  const res=await apiFetch(api+suffix,{method,headers:{...authHeader(),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(res.status===401)notifySessionExpired();
  const json=await res.json().catch(()=>null);
  if(!res.ok)throw new Error(json?.error??'');
  return json as T;
}

export function TransfersPage({user}:{user:SessionUser}){
  const locale:Language=useLocale();
  const {revision}=useConnection();
  const suspended=connection.isSuspended(api);
  const l=labels[locale];
  const readable=Boolean(user.permissions?.includes('inventory:read'));
  const writable=Boolean(user.permissions?.includes('inventory:write'));
  const admin=user.role==='ADMINISTRADOR', assigned=user.branchId??'';
  const [screen,setScreen]=useState<'list'|'form'|'detail'>('list');
  const [notice,setNotice]=useState<Notice|null>(null);
  const [fault,setFault]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [cursor,setCursor]=useState('');
  const [next,setNext]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  const [list,setList]=useState<Head[]|null>(null);
  const [detail,setDetail]=useState<Detail|null>(null);
  const [action,setAction]=useState<Action|null>(null);
  useEffect(()=>{if(suspended&&!busy)setAction(null)},[suspended,busy]);
  const [origin,setOrigin]=useState(admin?'':assigned);
  const [destination,setDestination]=useState('');
  const [reason,setReason]=useState('');
  const [notes,setNotes]=useState('');
  const [editing,setEditing]=useState<string|null>(null);
  const [options,setOptions]=useState<Options|null>(null);
  const [lines,setLines]=useState<DraftLine[]>([{key:1,...lineDefault}]);
  const sequence=useRef(1), heading=useRef<HTMLHeadingElement>(null), pending=useRef(false);
  const actionTrigger=useRef<HTMLElement|null>(null);
  const verifiedRevision=useRef(revision);
  useEffect(()=>{
    if(verifiedRevision.current===revision)return;
    verifiedRevision.current=revision;
    if(screen==='detail'&&detail)void show(detail.id);
  },[revision]);
  const showFault=(error:unknown)=>setFault(error instanceof Error ? error.message : '');
  const errorText=fault!==null?(errorCopy[fault]?.[locale==='es'?0:1]??l.failure):'';
  const [fieldErrors,setFieldErrors]=useState<Record<string,string>>({});
  const [dirty,setDirty]=useState(false);
  const [discard,setDiscard]=useState(false);
  useBeforeUnload(screen==='form'&&dirty,()=>setDirty(false));
  const fieldError=(key:string)=>errorCopy[fieldErrors[key]??'']?.[locale==='es'?0:1];
  useEffect(()=>{
    if(screen!=='list'||!readable)return;
    let active=true;
    setList(null);setFault(null);
    request<{items:Head[];next:string|null}>(cursor?'?before='+cursor:'').then(data=>{
      if(active){setList(data.items);setNext(data.next);}
    }).catch(error=>{if(active){showFault(error);setList([]);setNext(null);}});
    return()=>{active=false;};
  },[screen,cursor,reload,readable]);
  useEffect(()=>{
    if(screen!=='form'||!readable)return;
    let active=true;setOptions(null);
    request<Options>('/options'+(origin?'?origin='+origin:'')).then(data=>{
      if(active)setOptions(data);
    }).catch(error=>{if(active)showFault(error);});
    return()=>{active=false;};
  },[screen,origin,readable,reload]);
  useEffect(()=>{
    if(notice&&screen==='detail')heading.current?.focus();
  },[notice,screen]);
  const left=()=>{setScreen('list');setFault(null);setNotice(null);setAction(null);setDirty(false);setDiscard(false);};
  const leaveForm=()=>{if(dirty)setDiscard(true);else left();};
  const toForm=(current?:Detail)=>{
    setNotice(null);setFault(null);setFieldErrors({});setDirty(false);setEditing(current?.id??null);
    setOrigin(current?.originBranchId??(admin?'':assigned));setDestination(current?.destinationBranchId??'');
    setReason(current?.reason??'');setNotes(current?.notes??'');
    setLines(current?.items.map(i=>({key:++sequence.current,productId:i.productId,batchId:i.batchId??'',quantity:i.quantity}))??[{key:++sequence.current,...lineDefault}]);
    setScreen('form');
  };
  const updateLine=(key:number,patch:Partial<DraftLine>)=>{setDirty(true);setLines(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));};
  const show=async(id:string)=>{
    if(pending.current)return;
    pending.current=true;setBusy(true);setFault(null);setNotice(null);
    try{setDetail(await request<Detail>('/'+id));setScreen('detail');}catch(error){showFault(error);}
    finally{pending.current=false;setBusy(false);}
  };
  const save=async(event:FormEvent)=>{
    event.preventDefault();
    if(pending.current||suspended)return;
    setFault(null);
    const errors:Record<string,string>={};
    if(origin===destination)errors.destination='TRANSFER_DISTINCT_BRANCHES';
    const keys=new Set<string>();
    for(const line of lines){
      const key=line.productId+':'+line.batchId;
      if(keys.has(key))errors['product-'+line.key]='TRANSFER_DUPLICATE_LINE';
      keys.add(key);
      const qty=Number(line.quantity.replace(',','.'));
      const unit=options?.products.find(p=>p.id===line.productId)?.unitOfMeasure;
      if(!/^\d{1,4}(?:[.,]\d{1,3})?$/.test(line.quantity)||qty<=0||(unit==='NIU'&&!Number.isInteger(qty)))errors['quantity-'+line.key]='TRANSFER_INVALID_QUANTITY';
    }
    setFieldErrors(errors);
    if(Object.keys(errors).length){requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.transfer-form [aria-invalid=true]')?.focus());return;}
    pending.current=true;setBusy(true);
    try{
      const saved=await request<Detail>(editing?'/'+editing:'',editing?'PUT':'POST',{originBranchId:origin,destinationBranchId:destination,reason,notes,
        items:lines.map(({productId,batchId,quantity})=>({productId,batchId:batchId||null,quantity:quantity.replace(',','.')}))});
      setDetail(saved);setScreen('detail');setDirty(false);setNotice('saved');
    }catch(error){showFault(error);}
    finally{setBusy(false);pending.current=false;}
  };
  const apply=async()=>{
    if(!action||!detail||pending.current||suspended)return;
    const current=action;
    pending.current=true;setBusy(true);setFault(null);
    try{
      setDetail(await request<Detail>('/'+detail.id+'/'+current,'POST'));setNotice(actionNotice[current]);setAction(null);
    }catch(error){showFault(error);setAction(null);requestAnimationFrame(()=>actionTrigger.current?.focus());}
    finally{setBusy(false);pending.current=false;}
  };
  const confirm=(operation:Action)=>{actionTrigger.current=document.activeElement as HTMLElement;setFault(null);setAction(operation);};
  const badge=(status:string)=><span className={'artico-status '+(status==='RECIBIDA'?'good':status==='CANCELADA'?'neutral':'warn')}>{l[statusKeys[status]??'pending']}</span>;
  if(!readable)return <Feedback tone="error" title="Transferencias no disponibles" detail={errorCopy.TRANSFER_FORBIDDEN_BRANCH?.[locale==='es'?0:1]}/>;
  return <section className="transfer-page" aria-busy={busy}>
    {notice&&<Feedback tone="success" title="Transferencia actualizada" detail={l[notice]}/>}
    {fault!==null&&<Feedback tone="error" title="Revisa la transferencia" detail={errorText}/>}
    {screen==='list'&&<>
      <Title title={l.title} text={l.intro} action={writable&&<ArticoButton variant="primary" icon="add" onClick={()=>toForm()} disabled={busy}>{l.new}</ArticoButton>}/>
      {list===null?<p role="status">{l.loading}</p>:list.length===0?<p>{l.none}</p>:
        <EntryScrollTable labelledBy="transfer-list-label"><table>
          <caption id="transfer-list-label" className="transfer-sr">{l.title}</caption>
          <thead><tr><th scope="col">#</th><th scope="col">{l.origin}</th><th scope="col">{l.destination}</th><th scope="col">{l.date}</th><th scope="col">{l.status}</th><th scope="col">{l.view}</th></tr></thead>
          <tbody>{list.map(row=><tr key={row.id}><th scope="row">{row.id}</th><td>{row.originName}</td><td>{row.destinationName}</td><td>{formatBusinessTimestamp(row.occurredAt)}</td><td>{badge(row.status)}</td><td>
            <ArticoButton compact disabled={busy} aria-label={l.view+' '+row.id} onClick={()=>void show(row.id)}>{l.view}</ArticoButton></td></tr>)}</tbody>
        </table></EntryScrollTable>}
      <div className="transfer-actions">
        {fault!==null&&<ArticoButton onClick={()=>setReload(v=>v+1)}>{l.retry}</ArticoButton>}
        {cursor&&<ArticoButton onClick={()=>setCursor('')}>{l.previous}</ArticoButton>}
        {next&&<ArticoButton onClick={()=>setCursor(next)}>{l.next}</ArticoButton>}
      </div>
    </>}
    {screen==='form'&&<FormPage title={editing?l.edit:l.new} back backLabel={l.back} onBack={leaveForm} busy={busy}>
      <form className="transfer-form" onChange={()=>setDirty(true)} onSubmit={event=>void save(event)}>
        {options===null&&fault===null&&<p role="status">{l.loading}</p>}
        {options!==null&&options.branches.length<2&&<Feedback tone="warning" title="Sucursales insuficientes" detail={l.needBranches}/>}
        {options===null&&fault!==null&&<ArticoButton onClick={()=>{setFault(null);setReload(r=>r+1);}}>{t('Reintentar')}</ArticoButton>}
        <div className="transfer-fields">
          {admin?<FormField id="transfer-origin" label={l.origin} required><select value={origin} disabled={busy||!options}
            onChange={event=>{setOrigin(event.target.value);setDestination('');setFault(null);setLines([{key:++sequence.current,...lineDefault}]);}}>
            <option value="">{l.choose}</option>{options?.branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select></FormField>:<div className="standard-field"><strong>{l.origin}</strong><span>{user.branchName}</span></div>}
          <FormField id="transfer-destination" label={l.destination} required error={fieldError('destination')}><select value={destination}
            onChange={e=>{setDestination(e.target.value);setFieldErrors({});}} disabled={busy||!options}>
            <option value="">{l.choose}</option>{options?.branches.filter(b=>b.id!==origin).map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select></FormField>
          <FormField id="transfer-reason" label={l.reason} required><input value={reason} maxLength={50} disabled={busy} onChange={event=>setReason(event.target.value)}/></FormField>
          <FormField id="transfer-notes" label={l.notes}><textarea value={notes} maxLength={1000} disabled={busy} rows={2} onChange={event=>setNotes(event.target.value)}/></FormField>
        </div>
        {options&&(!origin||options.products.length===0)&&<p>{origin?l.emptyOptions:l.chooseBranch}</p>}
        <h2>{l.lines}</h2>
        {lines.map((line,index)=>{
          const product=options?.products.find(p=>p.id===line.productId);
          const batches=options?.batches.filter(b=>b.productId===line.productId);
          const selectedBatch=batches?.find(b=>b.id===line.batchId);
          return <fieldset key={line.key} className="artico-panel transfer-line" disabled={busy}>
            <legend>{l.product} {index+1}</legend>
            <div className="transfer-fields">
              <FormField id={'transfer-product-'+line.key} label={l.product} required error={fieldError('product-'+line.key)}>
                <select value={line.productId} onChange={e=>{updateLine(line.key,{productId:e.target.value,batchId:''});setFieldErrors({});}} disabled={!origin||!options?.products.length}>
                  <option value="">{l.choose}</option>{line.productId&&options&&!product&&<option disabled value={line.productId}>{detail?.items.find(i=>i.productId===line.productId)?.productName??line.productId} ({l.emptyOptions})</option>}
                  {options?.products.map(p=><option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
                </select>
              </FormField>
              {product?.tracksExpiration&&<FormField id={'transfer-batch-'+line.key} label={l.lot} required>
                <select value={line.batchId} onChange={e=>updateLine(line.key,{batchId:e.target.value})}>
                  <option value="">{l.choose}</option>{batches?.map(b=><option key={b.id} value={b.id}>{b.code} · {formatCalendarDate(b.expirationDate)} · {formatNumber(b.stock)}</option>)}
                </select>
              </FormField>}
              <FormField id={'transfer-quantity-'+line.key} label={l.quantity} required error={fieldError('quantity-'+line.key)}
                hint={product?l.stock+' '+formatNumber(selectedBatch?.stock??product.stock):undefined}>
                <input inputMode="decimal" maxLength={8} value={line.quantity} onChange={e=>{updateLine(line.key,{quantity:e.target.value});setFieldErrors({});}}/>
              </FormField>
            </div>
            {lines.length>1&&<ArticoButton icon="remove" aria-label={l.remove+' '+(index+1)} onClick={()=>{setDirty(true);setLines(all=>all.filter(row=>row.key!==line.key));}}>{l.remove}</ArticoButton>}
          </fieldset>;
        })}
        <div className="transfer-actions"><ArticoButton icon="add" disabled={busy||!origin||!options?.products.length||lines.length>=100}
          onClick={()=>{setDirty(true);const key=++sequence.current;setLines(rows=>[...rows,{key,...lineDefault}]);requestAnimationFrame(()=>document.getElementById('transfer-product-'+key)?.focus());}}>{l.adding}</ArticoButton></div>
        <FormActions onCancel={leaveForm} submitLabel={l.save} busy={busy} submitDisabled={!origin||!options||options.branches.length<2||!options.products.length}/>
        <ConfirmDialog open={discard} title={t('Descartar cambios')} message={locale==='es'?'Si sales, perderás los cambios sin guardar.':'If you leave, unsaved changes will be lost.'} confirmLabel={t('Descartar')} onConfirm={left} onCancel={()=>setDiscard(false)} variant="warning"/>
      </form>
    </FormPage>}
    {screen==='detail'&&detail&&<FormPage title={l.detail} back backLabel={l.back} onBack={left} busy={busy}>
      <h2 tabIndex={-1} ref={heading}>#{detail.id} {badge(detail.status)}</h2>
      <dl className="transfer-fields transfer-summary">
        <div><dt>{l.origin}</dt><dd>{detail.originName}</dd></div><div><dt>{l.destination}</dt><dd>{detail.destinationName}</dd></div>
        <div><dt>{l.date}</dt><dd>{formatBusinessTimestamp(detail.occurredAt)}</dd></div><div><dt>{l.actor}</dt><dd>{detail.userName}</dd></div>
        <div><dt>{l.reason}</dt><dd>{detail.reason||'—'}</dd></div><div><dt>{l.notes}</dt><dd>{detail.notes||'—'}</dd></div>
      </dl>
      <EntryScrollTable labelledBy="transfer-detail-label"><table>
        <caption id="transfer-detail-label" className="transfer-sr">{l.lines}</caption>
        <thead><tr><th scope="col">{l.code}</th><th scope="col">{l.product}</th><th scope="col">{l.lot}</th><th scope="col">{l.quantity}</th></tr></thead>
        <tbody>{detail.items.map(row=><tr key={row.id}><td className="entry-mono" data-column="code">{row.productCode}</td><th scope="row">{row.productName}</th>
          <td>{row.batchCode??'—'}{row.expirationDate&&<small className="transfer-expiry">{formatCalendarDate(row.expirationDate)}</small>}</td><td>{formatNumber(row.quantity)}</td></tr>)}</tbody>
      </table></EntryScrollTable>
      {writable&&<div className="transfer-actions">
        {detail.status==='PENDIENTE'&&(admin||assigned===detail.originBranchId)&&<>
          <ArticoButton disabled={busy} onClick={()=>toForm(detail)}>{l.edit}</ArticoButton>
          <ArticoButton disabled={busy||suspended} variant="danger" onClick={()=>confirm('cancel')}>{l.cancel}</ArticoButton>
          <ArticoButton disabled={busy||suspended} variant="primary" onClick={()=>confirm('dispatch')}>{l.dispatch}</ArticoButton>
        </>}
        {detail.status==='EN_TRANSITO'&&(admin||assigned===detail.destinationBranchId)&&
          <ArticoButton disabled={busy||suspended} variant="primary" onClick={()=>confirm('receive')}>{l.receive}</ArticoButton>}
      </div>}
      <ConfirmDialog open={action!==null} title={l.confirmTitle} message={action?l[actionHint[action]]:''}
        confirmLabel={action?l[action]:undefined} variant={action==='cancel'?'danger':'warning'} loading={busy}
        onCancel={()=>{if(!busy)setAction(null);}} onConfirm={()=>void apply()}/>
    </FormPage>}
  </section>;
}
