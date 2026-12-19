import {describe,expect,it} from 'vitest';
import {supplierId,validateSupplier} from '../src/modules/procurement/domain/Supplier.js';

const valid={ruc:'20900000231',legalName:' Proveedor QA S.A.C. ',representativeName:' Pilar Torres ',phone:' +51 987654321 ',email:' compras@example.invalid ',address:' Calle 6 '};

describe('RF-09 dominio de proveedores',()=>{
  it('normaliza contacto, RUC y campos opcionales sin cambiar la identificación',()=>{
    expect(validateSupplier(valid)).toEqual({
      ruc:'20900000231',legalName:'Proveedor QA S.A.C.',representativeName:'Pilar Torres',phone:'+51 987654321',
      email:'compras@example.invalid',address:'Calle 6',
    });
    expect(validateSupplier({ruc:valid.ruc,legalName:valid.legalName,representativeName:valid.representativeName})).toMatchObject({phone:null,email:null,address:null});
  });
  it('rechaza RUC inválido, representante vacío y contacto mal formado',()=>{
    for(const input of [
      {...valid,ruc:'123'}, {...valid,ruc:20900000231}, {...valid,legalName:' '}, {...valid,representativeName:' '},
      {...valid,phone:'999abc'}, {...valid,email:'@mal'}, {...valid,address:'x'.repeat(501)},
    ])expect(()=>validateSupplier(input)).toThrow();
    expect(()=>supplierId('NaN')).toThrow('Proveedor no encontrado.');
  });
});
