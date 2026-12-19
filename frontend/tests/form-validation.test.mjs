import test from 'node:test';
import assert from 'node:assert/strict';
import {businessErrors,branchErrors} from '../src/components/artico/organizationValidation.ts';
const business={trade_name:'Ártico',legal_name:'Ártico SAC',ruc:'20000000001',tax_regime:'RMT',phone:'',email:'',tax_address:''};
const branch={code:'S02',name:'Sucursal',address:'Av. Principal',phone:'',establishment_code:'0002',tax_configuration:'GENERAL',ubigeo_code:''};
test('business requires identity fields and validates optional formats only when present',()=>{
  assert.deepEqual(businessErrors(business),{});
  const e=businessErrors({...business,trade_name:'  ',ruc:'abcdefghijk',phone:'abc',email:'invalid',tax_regime:'OTRO'});
  for(const field of ['trade_name','ruc','phone','email','tax_regime'])assert.ok(e[field],field);
});
test('branch validates codes, address and DDL tax setting',()=>{
  assert.deepEqual(branchErrors(branch),{});
  const e=branchErrors({...branch,code:'S 02',name:'',address:'',establishment_code:'12',tax_configuration:'OTRO'});
  for(const field of ['code','name','address','establishment_code','tax_configuration'])assert.ok(e[field],field);
});
test('optional location must be complete if a department was selected',()=>{
  assert.ok(branchErrors(branch,'15').ubigeo_code);
  assert.deepEqual(branchErrors({...branch,ubigeo_code:'150101'},'15'),{});
  assert.deepEqual(branchErrors(branch),{});
});

test('Peruvian contact format rejects incomplete and malformed contact values',()=>{
  for(const phone of ['123456','--------','999111','+51 123','99999999','abcdefgh'])assert.ok(businessErrors({...business,phone}).phone,phone);
  for(const phone of ['987654321','062123456','+51987654321','+51 62 123456','+51 999 111 222',''])assert.equal(businessErrors({...business,phone}).phone,undefined,phone);
  for(const email of ['a@dominio','a..b@example.com','a@-dominio.com','a@dominio..com','a@dominio.c','a@dominio.123','a@b c.com'])assert.ok(businessErrors({...business,email}).email,email);
  for(const email of ['ana+ventas@ejemplo.com','ventas@sub.ejemplo.pe',''])assert.equal(businessErrors({...business,email}).email,undefined,email);
});
