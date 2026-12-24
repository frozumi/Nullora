import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import { prepareTypographyActivation, validateTypographyActivation } from '../ui/js/typography-policy.js';

globalThis.window={__TAURI__:undefined};
const {createFontRuntime,validateFontCatalog}=await import('../ui/js/font-runtime.js');
delete globalThis.window;
const catalog=JSON.parse(readFileSync(new URL('../ui/fonts/catalog.json',import.meta.url),'utf8'));
const bytesByFilename=file=>new Uint8Array(readFileSync(new URL('../ui/fonts/'+file,import.meta.url)));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const tick=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const cfg=()=>({version:1,enabled:false,roles:Object.fromEntries(['body','heading','reader','mono'].map(role=>[role,{id:'legacy',weight:null,scale:100}]))});

// Test-only adapter substitutes known bundled bytes for optional entries. It
// tests the verification/queue protocol without any remote requests; actual
// optional byte/cmap/face evidence is separately verified in the browser fixture.
function fixture(){
  const manifest=structuredClone(catalog), cached=new Map(), properties=new Map(), attrs=new Map(), calls=[];
  const sample=bytesByFilename('SourceSans3.ttf');
  for(const entry of manifest.fonts.filter(f=>f.mode==='optional')){
    const bytes=sample.slice();entry.size=bytes.byteLength;entry.sha256=digest(bytes);cached.set(entry.id,bytes);
  }
  const loaded=new Set();
  class FakeFace {constructor(family,bytes,options){this.family=family;this.status='unloaded';this.weight=options.weight;this.bytes=bytes;}async load(){this.status='loaded';return this;}}
  const root={style:{setProperty:(k,v)=>properties.set(k,v),removeProperty:k=>properties.delete(k)},setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
  const doc={documentElement:root,fonts:{has:f=>loaded.has(f),add:f=>loaded.add(f),delete:f=>loaded.delete(f),async load(spec){return [...loaded].filter(f=>spec.includes(`"${f.family}"`));}}};
  let busy=false, overlap=0, readCount=0, downloads=0;
  const native={async fontBytes(id){calls.push('bytes:'+id);readCount++;if(busy){overlap++;return {status:'busy',bytes:null};}busy=true;await tick(8);const value=cached.get(id);busy=false;return value?{status:'ready',bytes:value.slice()}:{status:'missing',bytes:null};},
    async fontCacheStatus(id){calls.push('status:'+id);if(busy){overlap++;return {status:'busy'};}busy=true;await tick(8);const value=cached.get(id);busy=false;return value?{status:'ready',sha256:digest(value)}:{status:'missing'};},
    async downloadFont(id){downloads++;const value=cached.get(id);return value?{status:'ready',sha256:digest(value)}:{status:'missing'};}};
  const runtime=createFontRuntime({doc,FontFaceCtor:FakeFace,cryptoObject:webcrypto,readCatalog:async()=>manifest,readBundled:async filename=>bytesByFilename(filename),native});
  return {runtime,doc,manifest,cached,properties,attrs,calls,native,stats:()=>({busy,overlap,readCount,downloads})};
}

test('fixed catalog verifies all local bundled assets and rejects oversized/malformed optional metadata',()=>{
  assert.equal(validateFontCatalog(catalog).fonts.length,13);
  for(const f of catalog.fonts.filter(x=>x.mode==='bundled')){const bytes=bytesByFilename(f.filename);assert.equal(bytes.length,f.size);assert.equal(digest(bytes),f.sha256);}
  for(const f of catalog.fonts.filter(x=>x.mode!=='system')){const bytes=bytesByFilename(f.licenseFilename);assert.equal(bytes.length,f.licenseSize);assert.equal(digest(bytes),f.licenseSha256);}
  for(const patch of [{size:1048577},{filename:'../unsafe.ttf'},{url:'https://example.com/font.ttf'},{sha256:'bad'}]){
    const bad=structuredClone(catalog);Object.assign(bad.fonts.find(x=>x.mode==='optional'),patch);assert.equal(validateFontCatalog(bad),null);
  }
});

test('explicit proof serializes multiple distinct optional local cache reads, no downloads',async()=>{
  const f=fixture(), config=cfg();config.enabled=true;
  config.roles.body={id:'ibmplexsans',weight:500,scale:105};
  config.roles.heading={id:'literata',weight:600,scale:110};
  config.roles.mono={id:'jetbrainsmono',weight:400,scale:100};
  const prepared=prepareTypographyActivation(config,await f.runtime.catalog(),1);assert.equal(prepared.ok,true);
  const proof=await f.runtime.verify(prepared.request);
  assert.equal(validateTypographyActivation(prepared.request,proof).ok,true,proof);
  assert.equal(f.stats().overlap,0);assert.equal(f.stats().readCount,3);assert.equal(f.stats().downloads,0);
  assert.ok(f.runtime.fontStack('literata','heading').includes('NulloraLab-literata'));
});

test('strict recheck cannot reuse a non-rechecking memory face while cache became corrupt',async()=>{
  const f=fixture();assert.equal((await f.runtime.ensure('ibmplexsans')).status,'loaded');
  const corrupted=f.cached.get('ibmplexsans').slice();corrupted[corrupted.length-1]^=1;f.cached.set('ibmplexsans',corrupted);
  const normal=f.runtime.ensure('ibmplexsans'), strict=f.runtime.ensure('ibmplexsans',{recheck:true});
  assert.equal((await normal).status,'loaded');assert.equal((await strict).status,'hashMismatch');
  assert.equal(f.stats().readCount,2);assert.equal(f.stats().downloads,0);
  assert.ok(!f.runtime.fontStack('ibmplexsans','body').includes('NulloraLab-ibmplexsans'));
});

test('download is explicit, never queued after local lock, and does not commit preferences',async()=>{
  const f=fixture();await f.runtime.catalog();
  const checking=f.runtime.ensure('ibmplexsans');while(!f.stats().busy)await tick(1);
  assert.equal((await f.runtime.download('literata')).status,'busy');assert.equal(f.stats().downloads,0);
  await checking;assert.equal((await f.runtime.download('literata')).status,'loaded');assert.equal(f.stats().downloads,1);
  assert.equal(f.properties.size,0);assert.equal(f.attrs.size,0);assert.equal(f.runtime.snapshot().effective.status,'legacy');
});

test('actual proof requires matching loaded face, generic system stays unverified',async()=>{
  const f=fixture(),config=cfg();config.enabled=true;
  config.roles.heading={id:'sourcesans3',weight:600,scale:100};config.roles.reader={id:'system',weight:null,scale:100};
  const prepared=prepareTypographyActivation(config,await f.runtime.catalog(),4);assert.equal(prepared.ok,true);
  f.doc.fonts.load=async()=>[];const proof=await f.runtime.verify(prepared.request);
  assert.equal(proof.faces.find(x=>x.role==='heading').status,'loadError');
  assert.deepEqual(proof.faces.find(x=>x.role==='reader'),{role:'reader',id:'system',weight:null,sha256:null,status:'system',verified:false});
  assert.equal(validateTypographyActivation(prepared.request,proof).ok,false);
});

test('stale async Apply cannot override disabled/newer prefs; default no manifest access',async()=>{
  const f=fixture(), first=cfg();first.enabled=true;
  first.roles.body={id:'ibmplexsans',weight:500,scale:105};first.roles.heading={id:'exo2',weight:600,scale:110};
  const old=f.runtime.apply(first,{legacyFont:'golos'});await f.runtime.apply(cfg(),{legacyFont:'golos'});await old;
  assert.equal(f.runtime.snapshot().effective.status,'legacy');assert.equal(f.attrs.size,0);assert.equal(f.properties.size,0);
  await f.runtime.apply(first,{legacyFont:'golos'});assert.equal(f.runtime.snapshot().effective.status,'active');
  assert.match(f.properties.get('--font'),/NulloraLab-ibmplexsans/);assert.match(f.properties.get('--font-display'),/Golos Text/);
  assert.match(f.properties.get('--type-heading'),/NulloraLab-exo2/);assert.match(f.properties.get('--type-critical'),/Golos Text/);
  const corrupt=f.cached.get('ibmplexsans').slice();corrupt[corrupt.length-1]^=1;f.cached.set('ibmplexsans',corrupt);
  await f.runtime.apply(first,{legacyFont:'golos',force:true});assert.equal(f.runtime.snapshot().effective.status,'partial');
  assert.equal(f.runtime.snapshot().effective.roles.body.effectiveId,'legacy');assert.equal(f.properties.has('--font'),false);
  assert.match(f.properties.get('--type-heading'),/NulloraLab-exo2/);
});
