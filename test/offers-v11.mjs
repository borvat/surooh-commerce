// Node 24, run from the project root using node --test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const ts = path => stripTypeScriptTypes(readFileSync(path,'utf8'),{mode:'transform'});
const moduleUrl = source => 'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const offer = {offerId:'a',ean:'123',condition:{category:'NEW'},fulfilment:{method:'FBR'},
  pricing:{bundlePrices:[{quantity:1,unitPrice:5}]},stock:{amount:4},onHoldByRetailer:false,
  countryAvailabilities:[{countryCode:'NL',forSale:true},{countryCode:'BE',forSale:false}]};
function transport(t, replies) {
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url, init)=>{
    if(url==='https://login.bol.com/token') return Response.json({access_token:'test',expires_in:3600});
    assert.equal(init.method??'GET','GET');
    calls.push([url,new Headers(init.headers).get('accept')]);
    assert.ok(replies.length,'unexpected request');
    const data=replies.shift();
    return data instanceof Response ? data : Response.json(data);
  });
  return calls;
}
const v11='application/vnd.retailer.v11+json';
const v10='application/vnd.retailer.v10+json';
const base='https://api.bol.com/retailer/offers';

const bol=await import(moduleUrl(ts('src/lib/bol.server.ts')));
test('NL and BE, missing corrected stock, no invented price',async t=>{
  const calls=transport(t,[offer,{...offer,pricing:{bundlePrices:[{quantity:2,unitPrice:4}]}}]);
  const o=await bol.fetchOfferDetail('test','a');
  assert.deepEqual(o.countries,['NL']);
  assert.equal(o.correctedStock,null);
  assert.equal(o.condition,'NEW');
  assert.equal((await bol.fetchOfferDetail('test','a')).unitPrice,null);
  assert.deepEqual(calls[0],[base+'/a',v11]);
});
const first={offers:[offer],page:{nextCursor:'x&+'}};
test('page through all offers and preserve multiple offers per EAN',async t=>{
  const calls=transport(t,[first,{offers:[{...offer,offerId:'b',onHoldByRetailer:true}],page:{}}]);
  const rows=await bol.listBolOffers('test');
  assert.equal(rows.length,2);
  assert.equal(rows[1].forSale,false);
  assert.deepEqual(calls[1],[base+'?page-size=100&cursor=x%26%2B',v11]);
});
test('reject duplicate ID, cursor loop, incomplete, empty, failed second page',async t=>{
  transport(t,[first,first,first,{offers:[],page:first.page},{offers:[]},{offers:[],page:{}},first,new Response(null,{status:429})]);
  for(let i=0;i<5;i++) await assert.rejects(bol.listBolOffers('test'));
});
test('non-offers retain v10, remote updates remain blocked',async t=>{
  const calls=transport(t,[{}]);
  await bol.fetchRetailer('test');
  await assert.rejects(bol.updateOffer('test','a',{stock:0}));
  assert.deepEqual(calls.map(c=>c[1]),[v10]);
});
