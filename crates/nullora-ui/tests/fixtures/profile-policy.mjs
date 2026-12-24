// Synthetic fixture mirrors serialized Policy::default() shape, not live settings.
export const bubble = (id='fixture', name='Fixture') => ({ id, name, enabled:true, preset:null, apps:[{name:'Synthetic',path:'Synthetic.exe'}] });
export const policy = (bubbles=[bubble()]) => ({
  schemaVersion:1, mode:'bubble', strict:'strict', speed:'fast', ownVds:true,
  rulesTimerS:12,okSuccesses:2,pauseDefaultMin:15,portalMin:2,bubbles,
  protectedSites:['example.com'],cmdRoots:['fixture.exe'],bubbleAction:'freeze',isolation:'A',
  interpByPath:false,autoQuarantineS:0,leaseS:3,extBlock:true,softCloseS:10,closeOnDown:false,
  autostart:true,bootRules:true,privateAddr:'all',ipv6:'disable',direct:false,directApps:[],exceptions:[],
  canaryMin:2,publicIntervalS:30,logDays:30,happRetry:false,holdMs:2000,checkTargets:['https://example.com/'],
});
export const prefs = {lang:'en',level:'basic',theme:'system',font:'inter',fxMode:'adaptive'};
export const appearance = {theme:'dark',font:'onest',accent:'#123abc',windowTint:'',zoom:130,contrast:true,fxMode:'minimal'};
export const profile = fields => ({format:'nullora-profile',version:1,...fields});