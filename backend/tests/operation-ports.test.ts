import { describe, expect, it, vi } from 'vitest';
import { SaleService } from '../src/modules/sales/application/use-cases/SaleService.js';
import type { SaleRepository } from '../src/modules/sales/application/ports/SaleRepository.js';
import type { SaleDetail } from '../src/modules/sales/domain/Sale.js';
import { TransferService, type TransferDetail, type TransferPort } from '../src/modules/transfers/application/TransferService.js';
import type { AuthUser } from '../src/modules/auth/domain/User.js';
import type { TransactionPort } from '../src/shared/application/ports/TransactionPort.js';

const cashier={id:'4',branchId:'7'};
const draft:SaleDetail={
  id:'12',number:'20',occurredAt:'2026-12-19T15:00:00-05:00',status:'PENDIENTE',
  customer:null,subtotal:'5.00',vat:'0.00',total:'5.00',receipt:null,payments:[],
  items:[{id:'9',productId:'1',code:'LIM-001',name:'Producto QA',unitOfMeasure:'NIU',quantity:'1.000',unitPrice:'5.00',unitDiscount:'0.00',total:'5.00'}],
};
function sales(){
  const tx=Symbol('opaque tx');
  const run:TransactionPort={run:async fn=>fn(tx)};
  const repo={
    availability:vi.fn<SaleRepository['availability']>().mockResolvedValue([]),
    list:vi.fn<SaleRepository['list']>().mockResolvedValue([]),
    lockShift:vi.fn<SaleRepository['lockShift']>().mockResolvedValue('5'),
    lockSale:vi.fn<SaleRepository['lockSale']>().mockResolvedValue('PENDIENTE'),
    get:vi.fn<SaleRepository['get']>().mockResolvedValue(draft),
    save:vi.fn<SaleRepository['save']>().mockResolvedValue('12'),
    close:vi.fn<SaleRepository['close']>().mockResolvedValue(undefined),
    cancel:vi.fn<SaleRepository['cancel']>().mockResolvedValue(undefined),
  };
  return {service:new SaleService(repo,run),repo,tx};
}
const payment={receiptType:'BOLETA',itemIds:['9'],payments:[{method:'EFECTIVO',amount:'5.00',cashReceived:'5.00'}]};

describe('Venta · orquestación por puertos sin HTTP ni base',()=>{
  it('comprueba revisión y cobro dentro de la misma transacción y devuelve una lectura final',async()=>{
    const {service,repo,tx}=sales();
    const completed={...draft,status:'COMPLETADA' as const};
    repo.get.mockResolvedValueOnce(draft).mockResolvedValueOnce(completed);
    expect(await service.confirm(cashier,'12',payment)).toEqual(completed);
    expect(repo.lockShift).toHaveBeenCalledWith(cashier,tx);
    expect(repo.lockSale).toHaveBeenCalledWith('5','12',tx);
    expect(repo.close).toHaveBeenCalledWith(cashier,draft,expect.objectContaining({itemIds:['9']}),tx);
    expect(repo.get).toHaveBeenLastCalledWith(cashier,'12',tx);
  });
  it('una línea ya reemplazada o un total incompleto no llegan al puerto de escritura',async()=>{
    const {service,repo}=sales();
    await expect(service.confirm(cashier,'12',{...payment,itemIds:['29']})).rejects.toMatchObject({statusCode:409});
    await expect(service.confirm(cashier,'12',{...payment,payments:[{method:'EFECTIVO',amount:'4.99',cashReceived:'5.00'}]})).rejects.toThrow();
    expect(repo.close).not.toHaveBeenCalled();
  });
  it('solo guarda y cancela un pendiente; no altera una venta completada',async()=>{
    const {service,repo,tx}=sales();
    await service.save(cashier,'12',{items:[{productId:'1',quantity:'1'}]});
    expect(repo.save).toHaveBeenCalledWith(cashier,'5','12',expect.objectContaining({items:[expect.objectContaining({productId:'1'})]}),tx);
    repo.lockSale.mockResolvedValueOnce('COMPLETADA');
    await expect(service.cancel(cashier,'12')).rejects.toMatchObject({statusCode:409});
    expect(repo.cancel).not.toHaveBeenCalled();
    await service.cancel(cashier,'12');
    expect(repo.cancel).toHaveBeenCalledWith('12',tx);
  });
});

const operator:AuthUser={id:'4',username:'qa',fullName:'Operador QA',role:'ALMACENERO',branchId:'7',branchName:'Principal',permissions:['inventory:read','inventory:write']};
const transferDraft={originBranchId:'7',destinationBranchId:'8',reason:'Reposición',items:[{productId:'1',quantity:'2.000'}]};
const transfer:TransferDetail={id:'19',originBranchId:'7',destinationBranchId:'8',originName:'Principal',destinationName:'Sucursal',reason:'Reposición',
  notes:null,status:'PENDIENTE',userName:'Operador QA',occurredAt:'2026-12-19T15:00:00-05:00',items:[]};
function transfers(){
  const port={
    list:vi.fn<TransferPort['list']>().mockResolvedValue([]),
    detail:vi.fn<TransferPort['detail']>().mockResolvedValue(transfer),
    save:vi.fn<TransferPort['save']>().mockResolvedValue(transfer),
    options:vi.fn<TransferPort['options']>().mockResolvedValue({branches:[],products:[],batches:[]}),
    action:vi.fn<TransferPort['action']>().mockResolvedValue(transfer),
  };
  return {service:new TransferService(port),port};
}

describe('Transferencia · orquestación por puertos sin HTTP ni base',()=>{
  it('no consulta opciones ni escribe un borrador para origen no asignado',async()=>{
    const {service,port}=transfers();
    await expect(service.options(operator,'8')).rejects.toMatchObject({code:'TRANSFER_FORBIDDEN_BRANCH'});
    await expect(service.save(operator,{...transferDraft,originBranchId:'9'})).rejects.toMatchObject({code:'TRANSFER_FORBIDDEN_BRANCH'});
    expect(port.options).not.toHaveBeenCalled();
    expect(port.save).not.toHaveBeenCalled();
  });
  it('propaga identidad y alcance del borrador y del despacho',async()=>{
    const {service,port}=transfers();
    expect(await service.save(operator,transferDraft)).toEqual(transfer);
    expect(port.save).toHaveBeenCalledWith({branchId:'7',admin:false},'4',expect.objectContaining({originBranchId:'7',destinationBranchId:'8'}),undefined);
    await service.action(operator,'19','dispatch');
    expect(port.action).toHaveBeenCalledWith({branchId:'7',admin:false},'4','19','dispatch');
  });
  it('conserva alcance administrativo y devuelve cursor sin incluir la fila de aviso',async()=>{
    const {service,port}=transfers();
    port.list.mockResolvedValue(Array.from({length:51},(_,i)=>({...transfer,id:String(101-i)})));
    const admin={...operator,role:'ADMINISTRADOR'};
    const list=await service.list(admin,'130');
    expect(list.items).toHaveLength(50);
    expect(list.next).toBe('52');
    expect(port.list).toHaveBeenCalledWith({branchId:'7',admin:true},'130');
    await service.detail(admin,'19');
    expect(port.detail).toHaveBeenCalledWith({branchId:'7',admin:true},'19');
  });
});
