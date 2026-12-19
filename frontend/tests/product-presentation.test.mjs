import test from 'node:test';
import assert from 'node:assert/strict';
import {productImageUrl,stockTone} from '../src/components/artico/productPresentationPolicy.ts';
test('accepts public HTTP(S) links and rejects blank, relative, executable and credentialed URLs',()=>{
 assert.equal(productImageUrl(' https://example.com/photo.jpg '),'https://example.com/photo.jpg');
 for(const input of [undefined,null,'','/image.png','https://','javascript:alert(1)','https://u:p@example.com/photo.png','data:image/png;base64,eA=='])assert.equal(productImageUrl(input),null);
});
test('distinguishes unavailable data, no stock, low stock and available',()=>{
 assert.equal(stockTone(undefined),'unknown');
 for(const stock of ['','unknown','Infinity'])assert.equal(stockTone({stock,low:false}),'unknown');
 assert.equal(stockTone({stock:'0.000',low:true}),'none');
 assert.equal(stockTone({stock:'0.250',low:true}),'low');
 assert.equal(stockTone({stock:'7.000',low:false}),'available');
});
