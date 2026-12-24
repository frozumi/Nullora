import * as api from './api.js';
import { prepareTypographyActivation } from './typography-policy.js';

const ROLES = ['body', 'heading', 'reader', 'mono'];
const IDS = ['inter', 'golos', 'onest', 'manrope', 'sourcesans3', 'rubik', 'exo2', 'ibmplexsans', 'nunitosans', 'montserrat', 'literata', 'jetbrainsmono', 'system'];
const OPTIONAL = new Set(['ibmplexsans', 'nunitosans', 'montserrat', 'literata', 'jetbrainsmono']);
const COMMIT = '99c71a05dd6b9e1224bd42d3ecef52ad91f72f65';
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:ttf|woff2)$/;
const SHA = /^[a-f0-9]{64}$/;
const MAX_BYTES = 1024 * 1024;
const SYSTEM_STACK = '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
const MONO_STACK = 'Consolas, "Cascadia Mono", ui-monospace, monospace';
const LEGACY = Object.freeze({ inter: '"Inter"', golos: '"Golos Text"', onest: '"Onest"', manrope: '"Manrope"', system: SYSTEM_STACK });
const SAMPLE = 'Nullora VPN ABC abc 0123456789 Ёё Йй Жж Щщ Ъъ Ыы Ээ Юю Яя № «Проверка» — …';
const statuses = new Set(['ready', 'missing', 'corrupt', 'cacheError', 'cacheLimit', 'invalid', 'busy', 'unreachable', 'timeout', 'httpError', 'tooLarge', 'sizeMismatch', 'hashMismatch', 'format', 'unsupported', 'loadError']);

const legacyStack = (id, role) => role === 'mono' ? MONO_STACK : Object.hasOwn(LEGACY, id) && id !== 'system' ? `${LEGACY[id]}, ${SYSTEM_STACK}` : id === 'system' ? SYSTEM_STACK : `${LEGACY.inter}, ${SYSTEM_STACK}`;
const aliasOf = (id) => `NulloraLab-${id}`;
const actualStack = (id, role) => `"${aliasOf(id)}", ${role === 'mono' ? MONO_STACK : SYSTEM_STACK}`;
const isWeight = (n, entry) => Number.isInteger(n) && n >= entry.weightMin && n <= entry.weightMax;
const statusOf = (value) => statuses.has(value) ? value : 'cacheError';
const publicState = (id, status, sha256 = null, verified = false) => ({ id, status, sha256, verified });

/** Local built-in manifest; the browser never uses its remote provenance URLs.
 *  All binary loads are fixed bundled filenames or the native known-id cache. */
export function validateFontCatalog(value) {
  if (!value || value.version !== 1 || value.sourceCommit !== COMMIT || !Array.isArray(value.fonts) || value.fonts.length !== IDS.length) return null;
  const seen = new Set(), entries = [];
  for (const raw of value.fonts) {
    if (!raw || !IDS.includes(raw.id) || seen.has(raw.id) || typeof raw.family !== 'string' || raw.family.length > 64 ||
        !Array.isArray(raw.roles) || raw.roles.length < 1 || new Set(raw.roles).size !== raw.roles.length || !raw.roles.every(role => ROLES.includes(role))) return null;
    seen.add(raw.id);
    if (raw.id === 'system') {
      if (raw.mode !== 'system' || raw.format !== 'system' || raw.filename !== null || raw.sha256 !== null || raw.size !== 0) return null;
    } else {
      const expected = OPTIONAL.has(raw.id) ? 'optional' : 'bundled';
      if (raw.mode !== expected || !SAFE_FILE.test(raw.filename) || !SHA.test(raw.sha256) ||
          !Number.isSafeInteger(raw.size) || raw.size < 12 || raw.size > MAX_BYTES ||
          !['ttf', 'woff2'].includes(raw.format) || !raw.filename.endsWith(`.${raw.format}`) ||
          !Number.isInteger(raw.weightMin) || !Number.isInteger(raw.weightMax) || raw.weightMin < 100 || raw.weightMax > 1000 || raw.weightMin > raw.weightMax ||
          !Number.isInteger(raw.cmapCount) || raw.cmapCount < 150 || !Array.isArray(raw.axes) ||
          !SHA.test(raw.licenseSha256) || typeof raw.licenseFilename !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.txt$/.test(raw.licenseFilename)) return null;
      if (expected === 'optional' && (raw.format !== 'ttf' || typeof raw.url !== 'string' || !raw.url.startsWith(`https://raw.githubusercontent.com/google/fonts/${COMMIT}/ofl/${raw.id}/`))) return null;
    }
    entries.push(Object.freeze({ ...raw, roles: Object.freeze([...raw.roles]), axes: Object.freeze((raw.axes || []).map(axis => Object.freeze({ ...axis }))) }));
  }
  return Object.freeze({ version: 1, sourceCommit: COMMIT, fonts: Object.freeze(entries) });
}

function exactBytes(value, expected) {
  const view = value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? new Uint8Array(value) : null;
  if (!view || view.byteLength !== expected || expected > MAX_BYTES) return null;
  return new Uint8Array(view); // immutable copy before the asynchronous hash
}

function matchesMagic(bytes, format) {
  return format === 'ttf' ? bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0 :
    format === 'woff2' && bytes[0] === 119 && bytes[1] === 79 && bytes[2] === 70 && bytes[3] === 50;
}

const hex = (buffer) => [...new Uint8Array(buffer)].map(n => n.toString(16).padStart(2, '0')).join('');

/** Injectable for isolated browser tests. No arbitrary URL, file path, shell or
 *  automatic optional download is reachable from this renderer. */
export function createFontRuntime({ doc, FontFaceCtor, cryptoObject, readCatalog, readBundled, native = {} }) {
  let catalogPromise = null, catalogState = 'idle', entries = new Map(), generation = 0;
  let legacyFont = 'inter', applyKey = '', applyPromise = Promise.resolve(null);
  let effective = { status: 'legacy', generation: 0, roles: {} };
  const states = new Map(), faces = new Map(), pending = new Map(), downloading = new Map(), listeners = new Set();
  const queue = [];
  let running = 0;
  // The native cache uses a single bounded verification lock. Serialize local
  // read-only rehashes across known IDs rather than spuriously failing an Apply
  // that includes two distinct cached roles. Never queue a network download.
  const nativeReads = [];
  let nativeMode = null;
  function nextNativeRead() {
    nativeMode = null;
    const next = nativeReads.shift();
    if (next) startNativeRead(next);
  }
  async function startNativeRead(job) {
    nativeMode = 'read';
    try { const result = await job.task(); nextNativeRead(); job.resolve(result); }
    catch (error) { nextNativeRead(); job.reject(error); }
  }
  function localNativeRead(task) {
    if (nativeMode === 'download' || nativeReads.length >= 10) return Promise.resolve({ status: 'busy' });
    return new Promise((resolve, reject) => {
      const job = { task, resolve, reject };
      if (nativeMode === 'read') nativeReads.push(job); else startNativeRead(job);
    });
  }
  async function explicitDownload(id) {
    // A confirmed click is not a standing approval to download later if busy.
    if (nativeMode || nativeReads.length) return { status: 'busy' };
    nativeMode = 'download';
    try { return await native.downloadFont(id); }
    finally { nextNativeRead(); }
  }
  function runLimited(task) {
    return new Promise((resolve, reject) => {
      const start = () => {
        running++;
        Promise.resolve().then(task).then(resolve, reject).finally(() => {
          running--; queue.shift()?.();
        });
      };
      if (running < 3) start(); else queue.push(start);
    });
  }
  const emit = event => { for (const listener of listeners) try { listener(event); } catch { /* display-only */ } };
  const put = (id, status, sha256 = null, verified = false) => {
    const state = publicState(id, status, sha256, verified);
    states.set(id, state); emit({ type: 'font', id, status }); return { ...state };
  };

  async function catalog() {
    if (!catalogPromise) {
      catalogState = 'loading';
      catalogPromise = Promise.resolve().then(readCatalog).then(value => {
        const valid = validateFontCatalog(value);
        if (!valid) throw new Error('font-catalog-invalid');
        entries = new Map(valid.fonts.map(entry => [entry.id, entry]));
        for (const entry of valid.fonts) if (!states.has(entry.id)) states.set(entry.id,
          publicState(entry.id, entry.mode === 'system' ? 'system' : entry.mode === 'bundled' ? 'bundled' : 'available'));
        catalogState = 'ready'; emit({ type: 'catalog' }); return valid;
      }).catch(() => {
        catalogState = 'error'; catalogPromise = null; emit({ type: 'catalog' }); throw new Error('font-catalog-unavailable');
      });
    }
    return catalogPromise;
  }

  function fontStack(id, role) {
    if (id === 'system') return role === 'mono' ? MONO_STACK : SYSTEM_STACK;
    if (faces.get(id)?.face.status === 'loaded' && entries.get(id)?.roles.includes(role) && doc.fonts?.has?.(faces.get(id).face)) return actualStack(id, role);
    return legacyStack(legacyFont, role);
  }

  function invalidate(id) {
    const existing = faces.get(id);
    if (existing) { doc.fonts?.delete?.(existing.face); faces.delete(id); }
    // The active CSS uses a safe trailing legacy/system stack even if a cached
    // file later fails verification. Mark the applied role honestly as fallback.
    let replaced = false;
    for (const [role, state] of Object.entries(effective.roles)) if (state.effectiveId === id) {
      effective.roles[role] = { ...state, effectiveId: 'legacy', status: 'fallback', weight: null, scale: 100 };
      clearRole(role); replaced = true;
    }
    if (replaced) { effective.status = 'partial'; emit({ type: 'effective' }); }
  }

  async function check(id) {
    try { await catalog(); } catch { return publicState(id, 'cacheError'); }
    const entry = entries.get(id);
    if (!entry || entry.mode !== 'optional') return publicState(id, 'invalid');
    if (typeof native.fontCacheStatus !== 'function') return put(id, 'unsupported');
    try {
      const result = await localNativeRead(() => native.fontCacheStatus(id));
      if (result?.status === 'ready' && result.sha256 === entry.sha256) {
        return faces.has(id) && faces.get(id).face.status === 'loaded' ? put(id, 'loaded', entry.sha256, true) : put(id, 'cached', entry.sha256);
      }
      if (result?.status !== 'busy') invalidate(id);
      return put(id, result?.status === 'ready' ? 'hashMismatch' : statusOf(result?.status));
    } catch { invalidate(id); return put(id, 'cacheError'); }
  }

  async function loadFace(entry, recheck) {
    const id = entry.id;
    const existing = faces.get(id);
    if (existing?.face.status === 'loaded' && doc.fonts?.has?.(existing.face) && !recheck) return put(id, 'loaded', entry.sha256, true);
    if (typeof FontFaceCtor !== 'function' || typeof cryptoObject?.subtle?.digest !== 'function' || !doc.fonts?.add || !doc.fonts?.has) return put(id, 'unsupported');
    put(id, 'loading');
    let value;
    try {
      if (entry.mode === 'bundled') value = await readBundled(entry.filename, entry.size);
      else {
        if (typeof native.fontBytes !== 'function') return put(id, 'unsupported');
        const response = await localNativeRead(() => native.fontBytes(id));
        if (response?.status !== 'ready') { if (response?.status !== 'busy') invalidate(id); return put(id, statusOf(response?.status)); }
        value = response.bytes;
      }
    } catch { invalidate(id); return put(id, 'cacheError'); }
    const bytes = exactBytes(value, entry.size);
    if (!bytes) { invalidate(id); return put(id, 'sizeMismatch'); }
    if (!matchesMagic(bytes, entry.format)) { invalidate(id); return put(id, 'format'); }
    let digest;
    try { digest = hex(await cryptoObject.subtle.digest('SHA-256', bytes)); }
    catch { invalidate(id); return put(id, 'unsupported'); }
    if (digest !== entry.sha256) { invalidate(id); return put(id, 'hashMismatch'); }
    // Rechecking a cache already loaded in memory still hashes the exact bytes,
    // but does not parse/install a duplicate FontFace on every Apply.
    if (existing?.face.status === 'loaded' && doc.fonts.has(existing.face)) return put(id, 'loaded', entry.sha256, true);
    try {
      const face = new FontFaceCtor(aliasOf(id), bytes.buffer, {
        style: 'normal', weight: `${entry.weightMin} ${entry.weightMax}`, display: 'swap',
      });
      await face.load();
      if (face.status !== 'loaded') throw new Error('face-not-loaded');
      doc.fonts.add(face);
      if (!doc.fonts.has(face)) { doc.fonts.delete?.(face); throw new Error('face-not-installed'); }
      faces.set(id, { face, sha256: entry.sha256 });
      return put(id, 'loaded', entry.sha256, true);
    } catch { invalidate(id); return put(id, 'loadError'); }
  }

  async function ensure(id, { recheck = false } = {}) {
    if (id === 'legacy') return publicState('legacy', 'legacy');
    if (id === 'system') return publicState('system', 'system');
    if (!IDS.includes(id)) return publicState(null, 'invalid');
    try { await catalog(); } catch { return put(id, 'cacheError'); }
    const entry = entries.get(id);
    if (!entry) return put(id, 'invalid');
    const previous = pending.get(id);
    if (previous) {
      if (!recheck || previous.recheck) return previous.job;
      // A gallery read can return an already-loaded memory face. An Apply proof
      // must never ride that non-rechecking job and skip the local byte rehash.
      await previous.job;
      return ensure(id, { recheck: true });
    }
    const record = { recheck: recheck === true, job: null };
    record.job = runLimited(() => loadFace(entry, record.recheck)).finally(() => {
      if (pending.get(id) === record) pending.delete(id);
    });
    pending.set(id, record);
    return record.job;
  }

  /** Explicit optional download ONLY: caller must obtain the user's consent.
   *  Native returns a cache status; a separate cache read+hash verifies the face.
   *  No CSS role changes or preference writes occur here. */
  async function download(id) {
    if (!OPTIONAL.has(id)) return publicState(null, 'invalid');
    try { await catalog(); } catch { return put(id, 'cacheError'); }
    if (downloading.has(id)) return downloading.get(id);
    if (typeof native.downloadFont !== 'function') return put(id, 'unsupported');
    const job = (async () => {
      put(id, 'downloading');
      try {
        const response = await explicitDownload(id);
        if (response?.status !== 'ready') return put(id, statusOf(response?.status));
        if (response.sha256 !== entries.get(id).sha256) return put(id, 'hashMismatch');
        if (pending.has(id)) await pending.get(id).job;
        return ensure(id, { recheck: true });
      } catch { return put(id, 'cacheError'); }
    })().finally(() => downloading.delete(id));
    downloading.set(id, job);
    return job;
  }

  async function prove(requirement) {
    const { role, id, weight } = requirement;
    const entry = entries.get(id);
    const fail = status => ({ role, id, weight, sha256: null, status, verified: false });
    if (!entry || !ROLES.includes(role) || !entry.roles.includes(role) || requirement.mode !== entry.mode || requirement.sha256 !== entry.sha256) return fail('invalid');
    if (entry.mode === 'system') return weight === null ? fail('system') : fail('invalid');
    if (!isWeight(weight, entry)) return fail('invalid');
    // Explicit activation rechecks optional cache bytes, even if a prior preview
    // had a FontFace loaded in memory. A cache miss/corruption cannot opt in.
    const state = await ensure(id, { recheck: entry.mode === 'optional' });
    if (state.status !== 'loaded' || !state.verified || state.sha256 !== entry.sha256) return fail(state.status);
    const record = faces.get(id);
    try {
      const matching = await doc.fonts.load(`${weight} 16px "${aliasOf(id)}"`, SAMPLE);
      if (!record || record.face.status !== 'loaded' || !doc.fonts.has(record.face) || !matching.includes(record.face)) return fail('loadError');
    } catch { return fail('loadError'); }
    return { role, id, weight, sha256: entry.sha256, status: 'loaded', verified: true };
  }

  async function verify(request) {
    if (!request || !Number.isSafeInteger(request.generation) || !Array.isArray(request.requirements) || request.requirements.length > ROLES.length) return { generation: -1, faces: [] };
    try { await catalog(); } catch { return { generation: request.generation, faces: [] }; }
    if (new Set(request.requirements.map(x=>x?.role)).size !== request.requirements.length || request.requirements.some(x=>!x || typeof x!=='object')) return { generation: request.generation, faces: [] };
    return { generation: request.generation, faces: await Promise.all(request.requirements.map(prove)) };
  }

  function clearRole(role) {
    const root = doc.documentElement;
    const style = root?.style;
    if (!style?.removeProperty) return;
    for (const prop of [`--type-${role}`, `--type-${role}-weight`, `--type-${role}-scale`]) style.removeProperty(prop);
    root.removeAttribute?.(`data-type-${role}`);
    if (role === 'body') style.removeProperty('--font');
  }

  function clearRoot() {
    const root = doc.documentElement;
    for (const role of ROLES) clearRole(role);
    root?.style?.removeProperty?.('--font-display');
    root?.style?.removeProperty?.('--type-critical');
    root?.removeAttribute?.('data-typography');
  }

  function roleVars(role, pick, stack) {
    const root = doc.documentElement, style = root?.style;
    if (!style?.setProperty) return;
    style.setProperty(`--type-${role}`, stack);
    if (pick.weight !== null) style.setProperty(`--type-${role}-weight`, String(pick.weight));
    style.setProperty(`--type-${role}-scale`, String(pick.scale / 100));
    root.setAttribute(`data-type-${role}`, 'active');
    if (role === 'body') style.setProperty('--font', stack);
  }

  function apply(config, { legacyFont: legacy = 'inter', force = false } = {}) {
    legacyFont = Object.hasOwn(LEGACY, legacy) ? legacy : 'inter';
    let key;
    try { key = JSON.stringify([config, legacyFont]); }
    catch { config = null; key = JSON.stringify([null, legacyFont]); }
    if (!force && key === applyKey) return applyPromise;
    applyKey = key;
    const current = ++generation;
    clearRoot(); // immediate honest fallback; never block page navigation
    effective = { status: 'legacy', generation: current, roles: {} };
    if (config?.enabled !== true) { emit({ type: 'effective' }); return applyPromise = Promise.resolve(snapshot().effective); }
    effective.status = 'loading'; emit({ type: 'effective' });
    applyPromise = (async () => {
      try {
        const manifest = await catalog();
        const prepared = prepareTypographyActivation(config, manifest, current);
        if (!prepared.ok) throw new Error('typography-invalid');
        const proof = await verify(prepared.request);
        if (current !== generation) return null;
        const root = doc.documentElement, roles = prepared.request.config.roles;
        // Critical controls and old display shorthands preserve the established
        // safe family, independent of decorative heading/reader/mono choices.
        const baseline = legacyStack(legacyFont, 'body');
        root.style.setProperty('--font-display', baseline);
        root.style.setProperty('--type-critical', baseline);
        root.style.setProperty('--type-reader', legacyStack(legacyFont, 'reader'));
        root.setAttribute('data-typography', 'active');
        let fallback = false;
        const roleStates = {};
        for (const role of ROLES) {
          const pick = roles[role];
          if (pick.id === 'legacy') { roleStates[role] = { requestedId: 'legacy', effectiveId: 'legacy', status: 'legacy', weight: null, scale: 100 }; continue; }
          const item = proof.faces.find(x => x.role === role && x.id === pick.id && x.weight === pick.weight);
          const entry = entries.get(pick.id);
          const valid = entry?.mode === 'system' ? item?.status === 'system' && item.verified === false && item.sha256 === null :
            item?.status === 'loaded' && item.verified === true && item.sha256 === entry?.sha256 && faces.has(pick.id);
          if (!valid) {
            fallback = true;
            roleStates[role] = { requestedId: pick.id, effectiveId: 'legacy', status: item?.status || 'fallback', weight: null, scale: 100 };
            continue;
          }
          roleVars(role, pick, fontStack(pick.id, role));
          roleStates[role] = { requestedId: pick.id, effectiveId: pick.id, status: item.status, weight: pick.weight, scale: pick.scale };
        }
        effective = { status: fallback ? 'partial' : 'active', generation: current, roles: roleStates };
      } catch {
        if (current !== generation) return null;
        clearRoot(); effective = { status: 'fallback', generation: current, roles: {} };
      }
      emit({ type: 'effective' }); return snapshot().effective;
    })();
    return applyPromise;
  }

  function snapshot() {
    return { catalogStatus: catalogState, statuses: Object.fromEntries([...states].map(([id, value]) => [id, { ...value }])),
      effective: { ...effective, roles: Object.fromEntries(Object.entries(effective.roles).map(([role, value]) => [role, { ...value }])) } };
  }
  return { catalog, check, ensure, download, verify, apply, fontStack, snapshot,
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}

function browserRuntime() {
  const local = filename => new URL(`../fonts/${filename}`, import.meta.url);
  return createFontRuntime({ doc: document, FontFaceCtor: globalThis.FontFace, cryptoObject: globalThis.crypto,
    readCatalog: async () => {
      const response = await fetch(local('catalog.json'), { redirect: 'error' });
      if (!response.ok) throw new Error('font-catalog-unavailable');
      return response.json();
    },
    readBundled: async (filename, size) => {
      if (!SAFE_FILE.test(filename) || size > MAX_BYTES) throw new Error('font-local-invalid');
      const response = await fetch(local(filename), { redirect: 'error' });
      if (!response.ok) throw new Error('font-local-unavailable');
      // These paths are fixed packaged assets; verify size and hash before the
      // renderer sees any font bytes.
      if (!response.body?.getReader) return response.arrayBuffer();
      const reader = response.body.getReader(), data = new Uint8Array(size);
      let offset = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (offset + value.byteLength > size) { await reader.cancel(); throw new Error('font-local-size'); }
          data.set(value, offset); offset += value.byteLength;
        }
        return data.subarray(0, offset);
      } finally { reader.releaseLock?.(); }
    }, native: api });
}

export const fontRuntime = typeof document === 'undefined' ? null : browserRuntime();
