import test from 'node:test';
import assert from 'node:assert/strict';
import {effectivePriceCents,quantityMilli,lineCents} from '../src/components/artico/saleSelectionPolicy.ts';
const p={id:'1',status:'ACTIVO',code:'A',name:'Producto',unitOfMeasure:'NIU',categoryName:'Prueba',salePrice:8.50,promotionalPrice:7.90,promotionStartAt:'2026-12-01T00:00:00Z',promotionEndAt:'2026-12-31T23:59:59Z'};
test('sale selection selects only a valid promotion during its interval',()=>{
 assert.equal(effectivePriceCents(p,Date.parse('2026-12-19')),790);
 assert.equal(effectivePriceCents(p,Date.parse('2027-01-01')),850);
 assert.equal(effectivePriceCents({...p,status:'INACTIVO'}),null);
 assert.equal(effectivePriceCents({...p,salePrice:-1}),null);
 assert.equal(effectivePriceCents({...p,promotionalPrice:10},Date.parse('2026-12-19')),850);
});
test('quantity validation distinguishes units and measured products',()=>{
 assert.equal(quantityMilli('2','NIU'),2000);
 assert.equal(quantityMilli('1,125','KGM'),1125);
 for(const value of ['','0','-1','1.5','1e2','100000','1.1234'])assert.equal(quantityMilli(value,'NIU'),null);
 assert.equal(quantityMilli('1.1234','KGM'),null);
});
test('sale selection rounds each line in cents without binary currency accumulation',()=>{
 assert.equal(lineCents(790,2000),1580);assert.equal(lineCents(335,1250),419);
 assert.equal(lineCents(10,500),5);
});

import {cartReducer,cartSummary,cartIncreaseBlockReason,catalogAddMilli,initialCart,hasActivePromotion} from '../src/components/artico/saleSelectionPolicy.ts';
test('cart keeps rounded subtotal, real promotion savings and total consistent',()=>{
 const active={...p,promotionStartAt:'2000-01-01',promotionEndAt:'2099-01-01'};
 assert.equal(hasActivePromotion(active),true);
 let cart=cartReducer(initialCart,{type:'add',product:active});
 cart=cartReducer(cart,{type:'add',product:{...p,id:'2',salePrice:2,promotionalPrice:null}});
 cart=cartReducer(cart,{type:'add',product:{...p,id:'3',salePrice:4.8,promotionalPrice:null}});
 assert.deepEqual(cartSummary(cart.items),{valid:true,gross:1530,total:1470,discount:60});
 cart=cartReducer(cart,{type:'step',id:'1',delta:1});
 assert.equal(cartSummary(cart.items).total,2260);
 cart=cartReducer(cart,{type:'quantity',id:'1',value:'0'});
 assert.equal(cartSummary(cart.items).valid,false);
});
test('undo restores quantity, price and position, but never duplicates a re-added product',()=>{
 const product={...p,promotionalPrice:null};
 let cart=cartReducer(initialCart,{type:'add',product});
 cart=cartReducer(cart,{type:'step',id:'1',delta:1});
 cart=cartReducer(cart,{type:'add',product:{...product,id:'2'}});
 const before=cart.items;
 cart=cartReducer(cart,{type:'remove',id:'1'});
 assert.equal(cart.items.length,1);
 cart=cartReducer(cart,{type:'undo'});
 assert.deepEqual(cart.items,before);
 cart=cartReducer(cart,{type:'remove',id:'1'});
 cart=cartReducer(cart,{type:'add',product});
 cart=cartReducer(cart,{type:'undo'});
 assert.equal(cart.items.length,2);
 assert.equal(cart.items.filter(i=>i.product.id==='1').length,1);
 assert.deepEqual(cartReducer(cart,{type:'clear'}),initialCart);
});

test('catalog Add and cart plus share the same maximum and invalid-quantity rules',()=>{
 const product={...p,unitOfMeasure:'LTR'};
 let cart=cartReducer(initialCart,{type:'add',product});
 assert.equal(cartIncreaseBlockReason(0),null);
 assert.equal(cartIncreaseBlockReason(null),'invalid');
 assert.equal(cartIncreaseBlockReason(quantityMilli('9998','LTR')),null);
 assert.equal(cartIncreaseBlockReason(quantityMilli('9999,5','LTR')),'limit');
 cart=cartReducer(cart,{type:'quantity',id:product.id,value:'9998'});
 cart=cartReducer(cart,{type:'add',product});
 assert.equal(cart.items[0].quantity,'9999');
 assert.equal(cartIncreaseBlockReason(quantityMilli(cart.items[0].quantity,'LTR')),'limit');
 assert.equal(cartReducer(cart,{type:'add',product}),cart);
 assert.deepEqual(cartReducer(cart,{type:'step',id:product.id,delta:1}),cart);
 cart=cartReducer(cart,{type:'quantity',id:product.id,value:'0'});
 assert.equal(cartReducer(cart,{type:'add',product}),cart);
 assert.deepEqual(cartReducer(cart,{type:'step',id:product.id,delta:1}),cart);
});

test('POS can start a fractional measured line but never a fractional unit',()=>{
 const measured={...p,unitOfMeasure:'KGM'};
 const milli=catalogAddMilli(measured,'0.125',0);
 assert.equal(milli,125);
 assert.equal(cartReducer(initialCart,{type:'add',product:measured,milli}).items[0].quantity,'0.125');
 assert.equal(catalogAddMilli(p,'0.125',0),1000);
 assert.equal(catalogAddMilli(measured,'1.125',0),1000);
 assert.equal(catalogAddMilli(measured,'0.125',125),1000);
 assert.equal(cartReducer(initialCart,{type:'add',product:p,milli}),initialCart);
});
