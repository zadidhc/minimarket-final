/** A guard records where to read, never a request payload or work to replay. */
export const LOST = 'Se perdió la conexión con el servidor. No se enviarán más operaciones hasta recuperarla.';
export const UNCERTAIN = 'El servidor no confirmó el resultado. Compruébalo antes de repetir la operación.';
export const BLOCKED = 'Hay una operación sin confirmar en este módulo. No se enviará otra hasta verificar su resultado.';
const BUSY = 'Ya hay un envío en curso. Espera su respuesta.';
const guardKey = 'minimarket.write-guard.v1';
const permitted = new Set(['sales','cash-shifts','stock-receipts','stock-transfers','customers','suppliers','products','admin','organization','branches','business','categories','inventory']);
export type Failure = 'offline'|'uncertain'|'blocked'|'busy';
export class ConnectivityError extends Error {
  readonly kind: Failure;
  constructor(kind: Failure) {
    super(({offline:LOST,uncertain:UNCERTAIN,blocked:BLOCKED,busy:BUSY})[kind]);
    this.kind = kind;
  }
}
export type Guard = Readonly<{path:string;module:string;owner:string}>;
export type Verification = {url:string;matches:(data:unknown)=>boolean};
export type NetworkState = Readonly<{online:boolean;guards:readonly Guard[];revision:number}>;
type BrowserPort = {
  request: typeof fetch;
  storage?: Pick<Storage,'getItem'|'setItem'>;
  owner:()=>string;
  auth:()=>Record<string,string>;
  online:()=>boolean;
  timeout?:number;
};

function target(url:string):string {
  // All clients use same-origin paths. Query strings and fragments are not guard data.
  return url.split(/[?#]/)[0]!;
}
function moduleOf(path:string):string {
  if(/^\/api\/workspace\/inventory(?:\/|$)/.test(path))return 'inventory';
  if(/^\/api\/admin\/cash-registers(?:\/|$)/.test(path))return 'cash-registers';
  if(/^\/api\/admin\/role-access(?:\/|$)/.test(path))return 'role-access';
  const name = /^\/api\/([a-z-]+)(?:\/|$)/.exec(path)?.[1] ?? '';
  return permitted.has(name) ? name : 'other';
}
function key(g:Guard){return g.owner+':'+g.module}
function object(v:unknown):Record<string,unknown>|null{
  return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
}

/** Only uniquely identifiable, monotonic server states can release an uncertain write. */
export function terminalVerification(path:string):Verification|null {
  const m=/^\/api\/(sales|stock-receipts|stock-transfers)\/(\d+)\/(confirm|cancel|dispatch|receive)$/.exec(path);
  if(m){
    const [,family,id,action]=m;
    const states:Record<string,Record<string,string[]>>={
      sales:{confirm:['COMPLETADA'],cancel:['CANCELADA']},
      'stock-receipts':{confirm:['RECIBIDA'],cancel:['ANULADA']},
      'stock-transfers':{dispatch:['EN_TRANSITO','RECIBIDA'],receive:['RECIBIDA'],cancel:['CANCELADA']},
    };
    const expected=states[family!]?.[action!];
    if(!expected)return null;
    return {url:'/api/'+family+'/'+id,matches(data){
      const row=object(data);
      if(!row||String(row.id)!==id||!expected.includes(String(row.status)))return false;
      // A sale status alone is not proof of the financial result returned to the cashier.
      if(family==='sales'&&action==='confirm')return Boolean(object(row.receipt)&&Array.isArray(row.payments)&&row.payments.length);
      return true;
    }};
  }
  const shift=/^\/api\/cash-shifts\/(\d+)\/close$/.exec(path)?.[1];
  if(shift)return {url:'/api/cash-shifts/current',matches(data){
    const row=object(object(data)?.lastClosedShift);
    return Boolean(row&&String(row.id)===shift&&row.status==='CERRADO');
  }};
  return null;
}

export class ConnectivityGate {
  private readonly port:BrowserPort;
  private readonly guards=new Map<string,Guard>();
  private readonly pending=new Set<string>();
  private readonly listeners=new Set<()=>void>();
  private state:NetworkState;
  private owner:string;
  private checking:Promise<boolean>|null=null;

  constructor(port:BrowserPort) {
    this.port=port;
    this.owner=port.owner();
    try{
      const saved:unknown=JSON.parse(port.storage?.getItem(guardKey)??'[]');
      if(Array.isArray(saved))for(const item of saved){
        const row=object(item);
        if(!row||typeof row.owner!=='string'||typeof row.path!=='string'||!/^\/api\/[a-z0-9/-]+$/.test(row.path))continue;
        const guard:Guard={owner:row.owner,path:row.path,module:moduleOf(row.path)};
        this.guards.set(key(guard),guard);
      }
    }catch{/* unavailable storage: enforce in memory */}
    this.state={online:port.online(),guards:this.activeGuards(),revision:0};
  }

  private activeGuards=()=>[...this.guards.values()].filter(g=>g.owner===this.port.owner()&&!this.pending.has(key(g)));
  private save(){
    try{this.port.storage?.setItem(guardKey,JSON.stringify([...this.guards.values()]));}catch{/* enforce in memory */}
  }
  private update(online=this.state.online,revision=this.state.revision){
    this.state={online,guards:this.activeGuards(),revision};
    this.listeners.forEach(f=>f());
  }
  snapshot=()=>this.state;
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn)}};
  markLost=()=>{if(this.state.online)this.update(false)};
  scopeChanged=()=>{
    const owner=this.port.owner(), changed=owner!==this.owner;
    this.owner=owner;
    this.update(this.state.online,changed?0:this.state.revision);
  };
  isSuspended=(url:string)=>!this.state.online||this.guards.has(this.port.owner()+':'+moduleOf(target(url)));

  private clear(g:Guard) {
    if(this.guards.get(key(g))===g){this.guards.delete(key(g));this.save()}
  }
  private signal(input?:AbortSignal|null):AbortSignal{
    const timeout=AbortSignal.timeout(this.port.timeout??12_000);
    return input?AbortSignal.any([input,timeout]):timeout;
  }
  private async verifyOne(g:Guard,read:(url:string)=>Promise<Response>=url=>this.read(url)):Promise<unknown|undefined>{
    const plan=terminalVerification(g.path);
    if(!plan||g.owner!==this.port.owner())return;
    try{
      const response=await read(plan.url);
      if(!response.ok)return;
      const data:unknown=await response.json();
      if(plan.matches(data)&&g.owner===this.port.owner()){
        if(this.guards.get(key(g))===g){this.clear(g);this.update(this.state.online,this.state.revision+1)}
        return data;
      }
    }catch{/* no evidence: leave guard locked */}
  }
  private read=async(url:string)=>this.request(url,{method:'GET',headers:this.port.auth(),cache:'no-store'});
  /** Passive recovery checks the public endpoint only; it does not refresh the session. */
  checkHealth=():Promise<boolean>=>{
    if(this.checking)return this.checking;
    this.checking=(async()=>{
      try{
        const r=await this.port.request('/api/health',{method:'GET',cache:'no-store',signal:this.signal()});
        const body=object(await r.json());
        if(!r.ok||body?.status!=='ok'||body.service!=='minimarket-backend'){this.markLost();return false}
        if(!this.state.online)this.update(true);
        return true;
      }catch{this.markLost();return false}
    })().finally(()=>{this.checking=null});
    return this.checking;
  };

  verify=async():Promise<boolean>=>{
    if(!await this.checkHealth())return false;
    await Promise.all(this.activeGuards().map(g=>this.verifyOne(g)));
    return this.state.online;
  };
  async request(url:string,init:RequestInit={}):Promise<Response>{
    const method=(init.method??'GET').toUpperCase();
    const preview=method==='POST'&&target(url)==='/api/workspace/inventory/movements/preview';
    // This single POST only calculates a projection; it does not write or reserve stock.
    if(preview&&(!this.port.online()||!this.state.online)){
      this.markLost();throw new ConnectivityError('offline');
    }
    const writing=!preview&&!['GET','HEAD','OPTIONS'].includes(method);
    let g:Guard|undefined;
    if(writing){
      if(!this.port.online())this.markLost();
      if(!this.state.online)throw new ConnectivityError('offline');
      const path=target(url);
      const candidate={owner:this.port.owner(),path,module:moduleOf(path)};
      if(this.pending.size)throw new ConnectivityError('busy');
      if(this.guards.has(key(candidate)))throw new ConnectivityError('blocked');
      g=candidate;
      this.pending.add(key(g));
      this.guards.set(key(g),g);
      // An interrupted tab/reload while the request is in flight becomes uncertain, not replayable.
      this.save();
    }
    try{
      const response=await this.port.request(url,{...init,signal:this.signal(init.signal)});
      const gateway=response.status>=500;
      if(gateway){
        // A structured error means the app responded, but does not prove what committed.
        const appProblem=object(await response.clone().json().catch(()=>null));
        if(!appProblem||typeof appProblem.error!=='string'){this.markLost();throw new ConnectivityError('offline')}
      }
      if(g){
        if(response.status===202||response.status>=500)throw new ConnectivityError('uncertain');
        if(response.status!==204){
          // A response can be lost or truncated after headers. Check the body before claiming success.
          const content:unknown=await response.clone().json();
          if(!object(content)&&!Array.isArray(content))throw new ConnectivityError('uncertain');
        }
        this.clear(g);
      }else if(response.ok&&(method==='GET'||preview)&&response.status!==204){
        if(!response.headers.get('content-type')?.toLowerCase().includes('json'))throw new ConnectivityError('offline');
        const candidates=this.activeGuards().flatMap(guard=>{
          const plan=terminalVerification(guard.path);
          return plan?.url===target(url)?[{guard,plan}]:[];
        });
        if(candidates.length){
          const body:unknown=await response.clone().json().catch(()=>null);
          for(const {guard,plan} of candidates)if(plan.matches(body)&&this.guards.get(key(guard))===guard&&guard.owner===this.port.owner()){
            this.clear(guard);this.update(this.state.online,this.state.revision+1);
          }
        }
      }
      return response;
    }catch(error){
      if(!g){
        if(!init.signal?.aborted)this.markLost();
        throw init.signal?.aborted?error:new ConnectivityError('offline');
      }
      // Transport errors and broken bodies are ambiguous for writes; never replay.
      if(!(error instanceof ConnectivityError)||error.kind==='offline')this.markLost();
      this.pending.delete(key(g));
      this.update();
      if(this.state.online){
        await this.verifyOne(g);
        // A confirmed state is exposed by the original GET route for display, not as the lost POST response.
      }
      throw new ConnectivityError('uncertain');
    }finally{
      if(g)this.pending.delete(key(g));
    }
  }
}
