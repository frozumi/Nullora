import { test } from 'node:test';
import assert from 'node:assert/strict';

// Exact frontend transport module with inert IPC double. No native command,
// process list, filesystem, Windows service, or network is invoked.
const calls=[];
let answer=null;
globalThis.window={__TAURI__:{
  window:{getCurrentWindow:()=>null},dpi:{LogicalSize:class{}},
  core:{invoke:async(command,args)=>{calls.push({command,args});if(answer instanceof Error)throw answer;return answer;}},
}};
const api=await import('../ui/js/api.js');
const reset=value=>{calls.length=0;answer=value;};
const path=String.raw`C:\Fixture\App.exe`;

test('invalid and empty search never reaches IPC; valid query is bounded',async()=>{
  reset({status:'ok',items:[],incomplete:false,truncated:false});
  for(const query of [null,'','a',' %TEMP% ','C:\\private','test\n','x'.repeat(101)]) {
    assert.equal((await api.searchApps(query)).status,'invalid');
  }
  assert.equal(calls.length,0);
  assert.deepEqual(await api.repairCandidates(' Editor '),{status:'ok',items:[],incomplete:false,truncated:false});
  assert.deepEqual(calls,[{command:'discover',args:{query:'Editor'}}]);
});

test('partial and truncated are not clean zero results',async()=>{
  const items=Array.from({length:43},(_,i)=>({name:'Fixture',path:String.raw`C:\Fixture\A`+i+'\\App.exe'}));
  reset({status:'ok',items,incomplete:false,truncated:false});
  const result=await api.repairCandidates('Editor'); assert.equal(result.items.length,40);
  assert.equal(result.incomplete,true);assert.equal(result.truncated,true);
  reset({status:'ok',items:[],incomplete:true,truncated:false});
  assert.equal((await api.searchApps('Editor')).incomplete,true);
  reset(new Error('Sensitive synthetic C:\\Fixture\\private.exe'));
  assert.deepEqual(await api.repairCandidates('Editor'),{status:'error',items:[],incomplete:true,truncated:false});
  reset({invalid:true});
  assert.equal((await api.searchApps('Editor')).status,'error');
});

test('metadata result explicitly distinguishes found missing denied unsupported unknown, no raw error',async()=>{
  for(const status of ['found','missing','denied','unsupported','unknown']){
    reset({status,reason:'Sensitive C:\\private.exe',path:'private',signature:'valid'});
    assert.deepEqual(await api.checkAppPath(path),{status});
    assert.deepEqual(calls,[{command:'check_app_path',args:{path}}]);
  }
  reset(new Error('Sensitive C:\\private.exe'));
  assert.equal((await api.checkAppPath(path)).status,'unknown');
  reset({status:'denied'});
  assert.equal((await api.inspectApp(path)).exists,null);
  reset({status:'missing'});
  assert.equal((await api.inspectApp(path)).exists,false);
});

test('selected batch max 50, same order, inconsistent or failed reply unknown',async()=>{
  reset({status:'ok',results:[{status:'found'},{status:'denied'}]});
  const paths=[path,String.raw`C:\Fixture\Second.exe`];
  assert.deepEqual(await api.checkAppPaths(paths),{status:'ok',results:[{status:'found'},{status:'denied'}]});
  assert.deepEqual(calls,[{command:'check_app_paths',args:{paths}}]);
  reset({});
  assert.equal((await api.checkAppPaths(Array(51).fill(path))).status,'invalid');
  assert.equal((await api.checkAppPaths([])).status,'invalid');
  assert.equal(calls.length,0);
  reset({status:'ok',results:[]});
  assert.equal((await api.checkAppPaths(paths)).status,'error');
  reset({status:'ok',results:[{status:'found'},{unsure:true}]});
  assert.equal((await api.checkAppPaths(paths)).results[1].status,'unknown');
});

test('candidate rendering icon fallback cannot invoke resource extraction',async()=>{
  reset(new Error('should not be called'));
  assert.equal(await api.appIconBytes(path),null);
  assert.deepEqual(calls,[]);
});
