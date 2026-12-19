import {describe, expect, it} from 'vitest';
import {parseConfirm,parseDraft,validatePaymentTotal,validateReviewedItems} from '../src/modules/sales/domain/Sale.js';

describe('Reglas monetarias y de identificación de ventas',()=>{
  it('normaliza milésimas y rechaza duplicados o valores fuera del DDL',()=>{
    expect(parseDraft({items:[{productId:'1',quantity:'1,125'}]}).items[0]).toEqual({productId:'1',quantity:'1.125',milli:1125});
    expect(()=>parseDraft({items:[{productId:'1',quantity:'10000'}]})).toThrow();
    expect(()=>parseDraft({items:[{productId:'1',quantity:'1'},{productId:'1',quantity:'2'}]})).toThrow();
  });
  it('usa el importe aplicado y no el efectivo entregado',()=>{
    const input = parseConfirm({receiptType:'BOLETA',itemIds:['1'],payments:[{method:'EFECTIVO',amount:'4.20',cashReceived:'5.00'},{method:'YAPE',amount:'1.80',verified:true}]});
    expect(()=>validatePaymentTotal(input,'6.00',null)).not.toThrow();
    expect(()=>validatePaymentTotal(input,'6.80',null)).toThrow();
    expect(()=>parseConfirm({receiptType:'BOLETA',itemIds:['1'],payments:[{method:'YAPE',amount:'1.80',verified:false}]})).toThrow();
    expect(()=>parseConfirm({receiptType:'BOLETA',itemIds:['1'],payments:[{method:'EFECTIVO',amount:'1.80',cashReceived:'1.70'}]})).toThrow();
  });
  it('exige IDs únicos del borrador revisado antes de pagar',()=>{
    const input={receiptType:'BOLETA',payments:[{method:'EFECTIVO',amount:'1.00',cashReceived:'1.00'}]};
    expect(()=>parseConfirm(input)).toThrow('Carga el borrador');
    expect(()=>parseConfirm({...input,itemIds:['1','1']})).toThrow('líneas repetidas');
    const confirmed=parseConfirm({...input,itemIds:['1','2']});
    expect(()=>validateReviewedItems(confirmed,[{id:'2'},{id:'1'}])).not.toThrow();
    expect(()=>validateReviewedItems(confirmed,[{id:'1'},{id:'3'}])).toThrow('El borrador cambió');
  });
  it('distingue el umbral estrictamente superior a 700 y el RUC de factura',()=>{
    const cash = (receiptType:string,amount:string)=>parseConfirm({receiptType,itemIds:['1'],payments:[{method:'EFECTIVO',amount,cashReceived:amount}]});
    expect(()=>validatePaymentTotal(cash('BOLETA','700.00'),'700.00',null)).not.toThrow();
    expect(()=>validatePaymentTotal(cash('BOLETA','700.01'),'700.01',null)).toThrow();
    const buyer={id:'1',type:'RUC',number:'20131312955',name:'Prueba'};
    expect(()=>validatePaymentTotal(cash('FACTURA','10.00'),'10.00',buyer)).not.toThrow();
    expect(()=>validatePaymentTotal(cash('FACTURA','10.00'),'10.00',{...buyer,number:'20131312956'})).toThrow();
  });
});
