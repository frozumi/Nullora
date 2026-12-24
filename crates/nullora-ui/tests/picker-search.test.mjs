import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPickerSearch, normalizePickerReply } from '../ui/js/picker-search.js';
const ok=(items=[],flags={})=>({status:'ok',items,incomplete:false,truncated:false,...flags});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};

test('new input immediately fences old response even during debounce',async()=>{
 const a=deferred(),b=deferred(),seen=[];
 const c=createPickerSearch({request:q=>q==='old'?a.promise:b.promise,publish:s=>seen.push(s)});
 const first=c.search('old');c.invalidate('new');a.resolve(ok([{path:'old'}]));await first;
 assert.equal(seen.at(-1).status,'loading');assert.equal(seen.at(-1).query,'new');
 const second=c.search('new');b.resolve(ok([{path:'new'}]));await second;
 assert.equal(seen.at(-1).items[0].path,'new');
});
test('out of order results, rejection and disposal cannot overwrite newer state',async()=>{
 const a=deferred(),b=deferred(),seen=[];
 const c=createPickerSearch({request:q=>q==='alpha'?a.promise:b.promise,publish:s=>seen.push(s)});
 const one=c.search('alpha'),two=c.search('beta');b.resolve(ok([{path:'B'}]));await two;
 a.resolve({status:'error'});await one;assert.equal(seen.at(-1).items[0].path,'B');
 const last=seen.length;c.dispose();await c.search('beta');assert.equal(seen.length,last);
});
test('empty, invalid, partial, truncation and malformed/error are distinct',()=>{
 assert.equal(normalizePickerReply(ok()).status,'ok');
 assert.equal(normalizePickerReply(ok([],{incomplete:true})).incomplete,true);
 assert.equal(normalizePickerReply(ok([],{truncated:true})).truncated,true);
 assert.equal(normalizePickerReply({status:'invalid'}).status,'invalid');
 for(const malformed of [null,[],{status:'ok',items:[]},{status:'ok',items:null,incomplete:false,truncated:false},{status:'error',items:[{}]}]) assert.equal(normalizePickerReply(malformed).status,'error');
 const huge=normalizePickerReply(ok(Array.from({length:60},()=>({}))));assert.equal(huge.items.length,40);assert.equal(huge.truncated,true);
});
test('alternate layout only after successful complete empty search, clearly marked',async()=>{
 const calls=[],seen=[];const c=createPickerSearch({request:async q=>{calls.push(q);return q==='first'?ok():ok([{path:'alt'}])},publish:s=>seen.push(s),alternate:q=>q==='first'?'other':null});
 await c.search('first');assert.deepEqual(calls,['first','other']);assert.equal(seen.at(-1).alternate,'other');
 const err=createPickerSearch({request:async q=>{calls.push(q);return {status:'error'}},publish:s=>seen.push(s),alternate:()=> 'other'});await err.search('error');assert.equal(calls.at(-1),'error');assert.equal(seen.at(-1).status,'error');
 const partial=createPickerSearch({request:async q=>{calls.push(q);return ok([],{incomplete:true})},publish:s=>seen.push(s),alternate:()=> 'other'});await partial.search('partial');assert.equal(calls.at(-1),'partial');assert.equal(seen.at(-1).incomplete,true);
});
test('empty and invalid query do not invoke discovery',async()=>{
 let calls=0;const seen=[];const c=createPickerSearch({request:async()=>{calls++;return ok()},publish:s=>seen.push(s)});
 await c.search('  ');assert.equal(seen.at(-1).status,'idle');
 for(const invalid of ['a','a'.repeat(1000),'\u202eApp','C:/App.exe','foo\nbar']){await c.search(invalid);assert.equal(seen.at(-1).status,'invalid',invalid);}
 assert.equal(calls,0);
});
