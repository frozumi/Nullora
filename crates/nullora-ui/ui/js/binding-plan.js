import { classifySelector } from './selector-plan.js';
import { exactCoverageContext } from './coverage-evidence.js';
import { samePolicy } from './policy-review.js';
import { configuredPeerKey, normalizeBindingPeer, reservedTransportExe } from './binding-peer.js';
import { configuredPolicyRisks, riskSelectorRelation } from './organizer-plan.js';

export { canonicalBindingAddress, configuredPeerKey, normalizeBindingPeer, normalizeBindingHints } from './binding-peer.js';
const MAX_POLICY_BYTES = 256*1024;
const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const ascii = value => String(value).replace(/[A-Z]/g,c=>c.toLowerCase());
const hasPin = bubble => bubble?.vpnServer !== null && bubble?.vpnServer !== undefined;
const fail = (code,count=0) => ({ok:false,code,count});

export function bindingReadOnly(bubble, snapshot = {}, { requireFresh = true } = {}) {
  const { policy, status } = snapshot;
  if (!bubble || !Array.isArray(policy?.bubbles)) return 'stale';
  const matches=policy.bubbles.filter(b=>b?.id===bubble.id);
  if (matches.length!==1 || !samePolicy({mode:'bubble',bubbles:[bubble]},{mode:'bubble',bubbles:matches})) return 'stale';
  if (bubble.enabled !== true) return 'disabled';
  if (snapshot.offline || snapshot.forbidden) return 'offline';
  if (snapshot.policyPending || status?.busy) return 'busy';
  if (!['bubble','whole'].includes(policy.mode) || status?.mode !== policy.mode || typeof status.dryRun !== 'boolean' ||
      (requireFresh && snapshot.policyFresh !== true) || typeof snapshot.pipe !== 'string' || !snapshot.pipe ||
      (hasPin(bubble) && !configuredPeerKey(bubble.vpnServer))) return 'stale';
  if (policy.mode === 'whole') return 'whole';
  return null;
}

function reportedTunnel(status) {
  return plain(status?.tunnel) && typeof status.tunnel.alias === 'string' && status.tunnel.alias.trim().length > 0;
}

// Only generic configured/observed fields may leave the explicit inspector.
// Neither an Auto selection nor a peer readiness observation proves traffic
// routing, protection, or that a third-party VPN switched servers.
export function bindingSummary(bubble, snapshot = {}) {
  const configured = !bubble ? 'unknown' : !hasPin(bubble) ? 'auto' :
    configuredPeerKey(bubble.vpnServer) ? 'pinned' : 'unknown';
  const readOnly = bindingReadOnly(bubble,snapshot);
  if (readOnly === 'disabled' || readOnly === 'whole') return {configured,observed:readOnly,readOnly};
  if (readOnly) return {configured,observed:'unknown',readOnly};
  const {status} = snapshot;
  if (status.dryRun === true) return {configured,observed:'test',readOnly};
  if (configured === 'auto') {
    return {configured,observed:reportedTunnel(status)?'tunnel':status.tunnel===null?'notReported':'unknown',readOnly};
  }
  let observed = 'unknown';
  if (configured === 'pinned' && plain(status.bubbleServers) && Object.hasOwn(status.bubbleServers,bubble.id)) {
    const value = status.bubbleServers[bubble.id];
    if (value === false) observed = 'waiting';
    if (value === true && exactCoverageContext(snapshot)) observed = 'reported';
  }
  return {configured,observed,readOnly};
}

function selectedTransportRisk(policy, peer) {
  let known=0, possible=0;
  const exact=classifySelector(peer.programPath);
  for (const bubble of policy.bubbles) {
    for (const app of bubble.apps) {
      const selector=classifySelector(app.path);
      const relation=riskSelectorRelation(app.path,peer.programPath);
      // A recognized VPN basename is globally reserved by the service, even
      // when the application selector is broad or used in another bubble.
      if ((selector.ok && reservedTransportExe(selector.basename) && ascii(selector.basename)===ascii(exact.basename)) ||
          relation==='same'||relation==='overlap') known++;
      else if (relation==='unknown'||relation==='possible') possible++;
    }
  }
  return {known,possible};
}
function fitPolicy(policy) {
  try {return new TextEncoder().encode(JSON.stringify(policy,null,2)).length<=MAX_POLICY_BYTES;}catch{return false;}
}

// No store, IPC or DOM dependency: propose an immutable draft changing exactly
// one enabled Bubble's configured peer. Auto clears only that field.
export function bindingPlan(policy,bubbleId,choice) {
  if (!plain(policy)||policy.mode!=='bubble'||!Array.isArray(policy.bubbles)||typeof bubbleId!=='string'||
      !plain(choice)) return fail('invalid');
  if (policy.bubbles.length>32 || new Set(policy.bubbles.map(b=>b?.id)).size!==policy.bubbles.length ||
      !policy.bubbles.every(b=>plain(b)&&typeof b.id==='string'&&typeof b.enabled==='boolean'&&
        Array.isArray(b.apps)&&b.apps.length<=50&&b.apps.every(a=>plain(a)&&typeof a.path==='string')))
    return fail('invalid');
  const matches=policy.bubbles.filter(b=>b?.id===bubbleId);
  if (matches.length!==1) return fail('stale');
  const original=matches[0];
  if (original.enabled!==true) return fail('readonly');
  if (hasPin(original)&&!configuredPeerKey(original.vpnServer)) return fail('invalid');
  if (choice.kind==='keep') return {ok:true,nextPolicy:null,warnings:{uncertain:0,reserved:0}};
  const oldKey=configuredPeerKey(original.vpnServer);
  let normalized=null;
  if (choice.kind==='observed') {
    normalized=normalizeBindingPeer(choice.peer,{observed:true});
    if (!normalized) return fail('invalid');
  } else if (choice.kind!=='auto') return fail('invalid');
  const key=normalized?.key ?? null;
  if (key===oldKey) return {ok:true,nextPolicy:null,warnings:{uncertain:0,reserved:0}};
  // Validate configured risk analysis before touching app rows; no raw
  // endpoints leave this planner except the actual reviewed policy draft.
  const baselineRisks=configuredPolicyRisks(policy,{focusBubbleId:bubbleId});
  if (!baselineRisks.ok) return fail('invalid');
  const next=structuredClone(policy);
  const target=next.bubbles.find(b=>b.id===bubbleId);
  if (normalized) target.vpnServer={...normalized.peer};
  else delete target.vpnServer;
  const risks=configuredPolicyRisks(next,{focusBubbleId:bubbleId});
  if (!risks.ok) return fail('invalid');
  if (normalized && risks.conflictCount>0) return fail('conflict',risks.conflictCount);
  let transportPossible=0;
  if (normalized) {
    const transport=selectedTransportRisk(policy,normalized.peer);
    if (transport.known>0) return fail('reserved',transport.known);
    transportPossible=transport.possible;
  }
  if (!fitPolicy(next)) return fail('size');
  return {
    ok:true,nextPolicy:next,peerKey:key,
    warnings:{uncertain:risks.possibleCount+risks.reservedPossibleCount+transportPossible,
      reserved:risks.reservedCount},
  };
}
