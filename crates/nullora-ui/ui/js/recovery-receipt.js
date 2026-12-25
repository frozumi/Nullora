// Per-entry results are only about the open request, not route or application health.
const outcomes=new Set(['requested','alreadyRunning','skipped','launchFailed']);
export function reviewedOutage(app, scope) {
  if(!app || app.canReopen!==true || typeof app.path!=='string' || !app.path.trim() ||
     typeof app.revision!=='string' || !app.revision.length || app.revision.length>80 ||
     typeof scope!=='string' || !/^\d{1,20}$/.test(scope)) return null;
  return {path:app.path,revision:app.revision,scope};
}
export function recoveryReceipts(reply,count) {
  const unknown=()=>({outcome:'unknown',unconfirmed:false});
  if(!Array.isArray(reply?.results)||reply.results.length!==count) return Array.from({length:count},unknown);
  return reply.results.map(r=>{
    if(!r||!outcomes.has(r.outcome))return unknown();
    if(r.outcome==='requested'||r.outcome==='alreadyRunning') {
      if(typeof r.acknowledged!=='boolean')return unknown();
      return {outcome:r.outcome,unconfirmed:!r.acknowledged};
    }
    return r.acknowledged===null?{outcome:r.outcome,unconfirmed:false}:unknown();
  });
}
