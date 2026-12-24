// Invalidate immediately on input, not after debounce. Only the current query's
// own result can become selectable; an error is never presented as no results.
const LIMIT=40;
const empty=status=>({status,items:[],incomplete:false,truncated:false});
export function pickerQuery(value) {
  const raw=typeof value==='string'?value:'';
  const query=raw.trim();
  if (!query) return {status:'idle',query};
  const n=[...query].length;
  if (raw.length>200 || n<2 || n>100 || !/[\p{L}\p{N}]/u.test(query) || /[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffd\\/:%*?"<>|]/u.test(raw)) return {status:'invalid',query};
  return {status:'loading',query};
}
export function normalizePickerReply(reply) {
  if (reply?.status==='invalid') return empty('invalid');
  if (reply?.status!=='ok' || !Array.isArray(reply.items) || typeof reply.incomplete!=='boolean' || typeof reply.truncated!=='boolean') return empty('error');
  return {status:'ok',items:reply.items.slice(0,LIMIT),incomplete:reply.incomplete,truncated:reply.truncated || reply.items.length>LIMIT};
}
export function createPickerSearch({request,publish,alternate=()=>null}) {
  let epoch=0,disposed=false;
  const state=(value)=>{if(!disposed) publish(value);};
  function invalidate(value) {
    const parsed=pickerQuery(value);
    epoch++;
    state({...empty(parsed.status),query:parsed.query,alternate:null});
    return parsed;
  }
  async function search(value) {
    if (disposed) return;
    const parsed=invalidate(value),my=epoch;
    if (parsed.status!=='loading') return;
    const current=()=>!disposed&&my===epoch;
    const fetch=async q=>{try{return normalizePickerReply(await request(q));}catch{return empty('error');}};
    let reply=await fetch(parsed.query),alternative=null;
    if (!current()) return;
    if (reply.status==='ok'&&!reply.items.length&&!reply.incomplete&&!reply.truncated) {
      const candidate=alternate(parsed.query),alt=pickerQuery(candidate);
      if (alt.status==='loading'&&alt.query!==parsed.query) {
        alternative=alt.query;
        reply=await fetch(alternative);
        if (!current()) return;
      }
    }
    state({...reply,query:parsed.query,alternate:alternative});
  }
  return {invalidate,search,dispose(){disposed=true;epoch++;}};
}
