import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canonicalBindingAddress,configuredPeerKey,normalizeBindingPeer,normalizeBindingHints,recognizedVpnExe,reservedTransportExe} from '../ui/js/binding-peer.js';

const peer={programPath:String.raw`C:\Fixture\VPN\xray.exe`,address:'203.0.113.8',port:443,proto:'tcp'};
test('exact canonical key mirrors backend, mapped IPv6 equivalent and different full path distinct',()=>{
  const mapped={...peer,programPath:'c:/fixture/vpn/XRAY.exe',address:'::FFFF:203.0.113.8'};
  assert.equal(configuredPeerKey(peer),configuredPeerKey(mapped));
  assert.equal(normalizeBindingPeer(mapped).peer.address,'203.0.113.8');
  assert.equal(configuredPeerKey({...peer,address:'2001:0DB8:0:0:0:0:0:1'}),configuredPeerKey({...peer,address:'2001:db8::1'}));
  assert.notEqual(configuredPeerKey(peer),configuredPeerKey({...peer,programPath:String.raw`D:\Fixture\VPN\xray.exe`}));
  assert.notEqual(configuredPeerKey(peer),configuredPeerKey({...peer,port:8443}));
  assert.equal(configuredPeerKey({...peer,programPath:String.raw`C:\Ä\xray.exe`}),configuredPeerKey({...peer,programPath:String.raw`c:\ä\xray.exe`}));
});
test('unicast validation excludes malformed, hostname, mapped loopback/multicast, broadcast, scope',()=>{
  for(const address of ['127.0.0.1','0.0.0.0','255.255.255.255','224.1.1.1','::','::1','ff02::1','::ffff:127.0.0.1','::ffff:224.1.1.1',
    '::ffff:255.255.255.255','::ffff:0.0.0.0','fe80::1%12','vpn.example','https://example.invalid','010.0.0.1','203.0.113.8 ','[2001:db8::1]']) assert.equal(canonicalBindingAddress(address),null,address);
  for(const address of ['203.0.113.8','192.168.1.2','2001:db8::5','fe80::1'])assert.ok(canonicalBindingAddress(address));
});
test('observations only strict recognized TCP and exact path, no custom or broad guessing',()=>{
  for(const invalid of [{...peer,proto:'udp'},{...peer,port:0},{...peer,port:65536},{...peer,port:'443'},
    {...peer,programPath:'xray.exe'},{...peer,programPath:'%TEMP%\\xray.exe'},{...peer,programPath:'\\\\server\\xray.exe'},
    {...peer,programPath:'C:\\..\\xray.exe'},{...peer,programPath:'C:\\VPN\\xray.exe:alt.exe'},
    {...peer,programPath:'C:\\%temp%\\xray.exe'},{...peer,extra:true}])assert.equal(normalizeBindingPeer(invalid,{observed:true}),null);
  const old={...peer,programPath:String.raw`C:\Fixture\Custom.exe`};
  assert.ok(normalizeBindingPeer(old));assert.equal(normalizeBindingPeer(old,{observed:true}),null);
  assert.ok(recognizedVpnExe('Mihomo.exe'));assert.equal(recognizedVpnExe('neKoray.exe'),false);
  assert.ok(configuredPeerKey({...peer,proto:'udp'},{allowUdp:true}));
  assert.equal(configuredPeerKey({...peer,proto:'udp'}),null);assert.ok(reservedTransportExe('nullora-svc.exe'));
});
test('hints envelope and cap honest; exact duplicates dedupe but same basename different path retained',()=>{
  const other={...peer,programPath:String.raw`D:\Fixture\xray.exe`};
  const duplicate={...peer,address:'::ffff:203.0.113.8'};
  let r=normalizeBindingHints({pipe:'preview',data:[peer,duplicate,other]},'preview');
  assert.equal(r.kind,'results');assert.equal(r.peers.length,2);
  assert.equal(normalizeBindingHints({pipe:'wrong',data:[peer]},'preview').kind,'error');
  assert.equal(normalizeBindingHints({pipe:'preview',data:{}},'preview').kind,'error');
  assert.equal(normalizeBindingHints({pipe:'preview',data:[]},'preview').kind,'empty');
  r=normalizeBindingHints({pipe:'preview',data:[peer,{...peer,proto:'udp'}]},'preview');
  assert.equal(r.kind,'partial');assert.equal(r.peers.length,1);assert.equal(r.invalid,1);
  const many=Array.from({length:13},(_,i)=>({...peer,port:4000+i}));
  r=normalizeBindingHints({pipe:'preview',data:many.slice(0,12)},'preview');
  assert.equal(r.kind,'results');assert.equal(r.truncated,true);assert.equal(r.peers.length,12);
  r=normalizeBindingHints({pipe:'preview',data:many},'preview');
  assert.equal(r.kind,'partial');assert.equal(r.truncated,true);assert.equal(r.peers.length,12);
});
