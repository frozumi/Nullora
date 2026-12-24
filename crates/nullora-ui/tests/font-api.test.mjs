import { test } from 'node:test';
import assert from 'node:assert/strict';

// Exact production IPC wrapper, inert bridge only. No font downloads,
// Windows cache/filesystem/native execution, or service calls in this test.
let response;
const calls=[];
globalThis.window={__TAURI__:{window:{getCurrentWindow:()=>null},dpi:{LogicalSize:class{}},
  core:{invoke:async(command,args)=>{calls.push({command,args});if(response instanceof Error)throw response;return response;}}}};
const api=await import('../ui/js/api.js');
const id='ibmplexsans', sha='3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3';
const reset=value=>{response=value;calls.length=0;};

test('fixed optional IDs only; unknown ID/path/hash cannot reach IPC',async()=>{
  reset({status:'ready',id,sha256:sha});
  for(const invalid of ['inter','system','https://example.invalid/font.ttf','../../private.ttf',null]){
    assert.equal((await api.fontCacheStatus(invalid)).status,'invalid');
    assert.equal((await api.downloadFont(invalid)).status,'invalid');
    assert.equal((await api.fontBytes(invalid)).status,'invalid');
  }
  assert.equal(calls.length,0);
  assert.deepEqual(await api.downloadFont(id),{id,status:'ready',sha256:sha});
  assert.deepEqual(calls,[{command:'download_font',args:{id}}]);
});

test('local readiness and byte read never call the downloader',async()=>{
  reset({id,status:'ready',sha256:sha,privatePath:'C:\\private'});
  assert.deepEqual(await api.fontCacheStatus(id),{id,status:'ready',sha256:sha});
  assert.deepEqual(calls,[{command:'font_cache_status',args:{id}}]);
  reset(new Uint8Array([0,1,0,0,0,0,0,0,0,0,0,0]).buffer);
  const bytes=await api.fontBytes(id);
  assert.equal(bytes.status,'ready');assert.ok(bytes.bytes instanceof Uint8Array);
  assert.deepEqual(calls,[{command:'font_bytes',args:{id}}]);
});

test('explicit download statuses and private/raw error redaction',async()=>{
  for(const status of ['busy','unreachable','timeout','httpError','tooLarge','sizeMismatch','hashMismatch','format','cacheError','cacheLimit','corrupt']){
    reset({id,status,message:'private path C:\\Fixture\\secret'});
    assert.deepEqual(await api.downloadFont(id),{id,status});
  }
  reset({id,status:'ready',sha256:'bad'});
  assert.equal((await api.downloadFont(id)).status,'cacheError');
  reset(new Error('C:\\private\\secret.ttf'));
  assert.deepEqual(await api.downloadFont(id),{id,status:'unreachable'});
  reset({id:'jetbrainsmono',status:'ready',sha256:sha});
  assert.equal((await api.downloadFont(id)).status,'cacheError');
});

test('native byte transport rejects oversize, wrong type and generic private errors',async()=>{
  for(const bytes of [new Uint8Array(1024*1024+1),new Uint8Array(11),'not binary',null]){
    reset(bytes);
    assert.deepEqual(await api.fontBytes(id),{status:'corrupt',bytes:null});
  }
  reset(new Error('corrupt'));
  assert.deepEqual(await api.fontBytes(id),{status:'corrupt',bytes:null});
  reset(new Error('secret location C:\\private.ttf'));
  assert.deepEqual(await api.fontBytes(id),{status:'cacheError',bytes:null});
});

test('synthetic browser preview never fetches runtime optional fonts',async()=>{
  globalThis.window={};
  globalThis.location={search:''};
  let fetchCalls=0;
  const oldFetch=globalThis.fetch;
  globalThis.fetch=()=>{fetchCalls++;throw new Error('network forbidden');};
  try{
    const preview=await import('../ui/js/api.js?font-preview-only');
    assert.deepEqual(await preview.fontCacheStatus(id),{id,status:'missing'});
    assert.deepEqual(await preview.downloadFont(id),{id,status:'unreachable'});
    assert.deepEqual(await preview.fontBytes(id),{status:'missing',bytes:null});
    assert.equal(fetchCalls,0);
  }finally{globalThis.fetch=oldFetch;}
});
