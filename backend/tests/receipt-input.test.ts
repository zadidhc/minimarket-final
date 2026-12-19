import {describe,expect,it} from 'vitest';
import {ReceiptError,validateNewReceipt} from '../src/modules/procurement/domain/StockReceipt.js';

const input=(quantity:unknown,unitCost:unknown)=>({supplierId:'1',items:[{productId:'1',quantity,unitCost}]});

describe('Datos decimales de recepción',()=>{
  it('rechaza cantidades que no son decimales explícitos ni representables en tres posiciones',()=>{
    for(const quantity of [true,null,'',[],[1],'0x10',0.00000000001,0.0001,1.0000000001]){
      expect(()=>validateNewReceipt(input(quantity,1))).toThrow(ReceiptError);
    }
  });
  it('no reemplaza un costo vacío ni un booleano por un importe cero',()=>{
    for(const unitCost of [false,null,undefined,'','  ',[],[0],'0x10',0.00000000001,1.0000000001]){
      expect(()=>validateNewReceipt(input(1,unitCost))).toThrow('el costo unitario debe estar');
    }
  });
  it('admite cero explícito y las escalas máximas previstas',()=>{
    expect(validateNewReceipt(input('1.125','0')).items[0]).toMatchObject({quantity:1.125,unitCost:0});
    expect(validateNewReceipt(input(9999.999,999.9999)).items[0]).toMatchObject({quantity:9999.999,unitCost:999.9999});
  });
});
