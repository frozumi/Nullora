// Release metadata is not package verification. Only the native opener receives
// a validated stable tag; an API-supplied URL is never used for navigation.
const OFFICIAL_REPO = 'frozumi/Nullora';
const RELEASE_STATES = new Set(['available', 'current', 'ahead']);
const OTHER_STATES = new Set(['unpublished', 'unconfigured', 'unreachable', 'rate_limited', 'invalid', 'busy', 'error']);
const MAX_NOTES = 16000;

function stableVersion(value) {
  if (typeof value !== 'string' || value.length > 64) return null;
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  if (!match || match[0] !== value) return null;
  const parts = match.slice(1).map(Number);
  return parts.every(part => Number.isInteger(part) && part <= 0xffffffff) ? parts : null;
}

function installedCore(value) {
  if (typeof value !== 'string' || value.length > 80) return null;
  const [beforeBuild, build, ...extra] = value.split('+');
  const validIds = (text, pre) => typeof text === 'string' && text.split('.').every(part =>
    part.length > 0 && !/[^A-Za-z0-9-]/.test(part) && !(pre && /^0[0-9]+$/.test(part)));
  if (extra.length || (build !== undefined && !validIds(build, false))) return null;
  const dash = beforeBuild.indexOf('-');
  const prerelease = dash >= 0;
  if (prerelease && !validIds(beforeBuild.slice(dash + 1), true)) return null;
  const parts = stableVersion(prerelease ? beforeBuild.slice(0, dash) : beforeBuild);
  return parts ? { parts, prerelease } : null;
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

const installedVersion = value => typeof value === 'string' && value.trim() && value.length <= 80 ? value.trim() : null;
const safeTime = (value, fallback) => Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000 ? value : fallback;
const plain = (value, limit) => typeof value === 'string' ? value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, limit) : '';

export function normalizeUpdateReply(reply, time = Date.now()) {
  const data = reply && typeof reply === 'object' ? reply : {};
  const initial = {
    installed: installedVersion(data.currentVersion),
    latest: null, status: OTHER_STATES.has(data.status) ? data.status : 'invalid',
    checkedAt: safeTime(data.checkedAt, time), release: null,
  };
  if (!RELEASE_STATES.has(data.status)) return initial;

  const local = installedCore(data.currentVersion);
  const remote = stableVersion(data.tag);
  const declared = stableVersion(data.latestVersion);
  // A malformed or inconsistent success must not reveal an opener.
  if (typeof data.repository !== 'string' || data.repository.toLowerCase() !== OFFICIAL_REPO.toLowerCase()
    || !local || !remote || !declared || compare(remote, declared) !== 0) return initial;
  const ordering = compare(remote, local.parts);
  const expected = ordering > 0 || (ordering === 0 && local.prerelease) ? 'available' : ordering < 0 ? 'ahead' : 'current';
  if (expected !== data.status) return initial;
  const publishedAt = typeof data.publishedAt === 'string' && data.publishedAt.length <= 64
    && Number.isFinite(Date.parse(data.publishedAt)) ? data.publishedAt : null;
  const notes = plain(data.notes, MAX_NOTES);
  return {
    ...initial,
    status: expected,
    latest: remote.join('.'),
    release: Object.freeze({
      tag: data.tag, name: plain(data.name, 240), publishedAt, notes,
      notesTruncated: data.notesTruncated === true || (typeof data.notes === 'string' && data.notes.length > MAX_NOTES),
    }),
  };
}

function errorStatus(error) {
  const code = String(error?.message ?? error);
  if (code === 'unreachable' || code === 'offline') return 'unreachable';
  if (code === 'unavailable' || code === 'rate_limited') return 'rate_limited';
  if (OTHER_STATES.has(code)) return code;
  return 'error';
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('unreachable')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

export function createUpdateCenter({ check, open, now = Date.now, timeoutMs = 20000 }) {
  let state = Object.freeze({status:'idle', installed:null, latest:null, checkedAt:null, release:null, opening:false, openError:false});
  const listeners = new Set();

  function emit(patch) {
    state = Object.freeze({...state, ...patch});
    for (const listener of listeners) listener(state);
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    setInstalled(version) {
      const current = installedVersion(version);
      if (current && !state.installed) emit({installed:current});
    },
    async checkNow() {
      if (state.status === 'checking' || state.opening) return false;
      emit({status:'checking', latest:null, release:null, openError:false});
      try {
        const reply = normalizeUpdateReply(await withTimeout(check(), timeoutMs), now());
        emit({...reply, installed:reply.installed || state.installed});
        return true;
      } catch (error) {
        emit({status:errorStatus(error), checkedAt:now(), latest:null, release:null});
        return false;
      }
    },
    async openRelease() {
      if (state.opening || !RELEASE_STATES.has(state.status) || !state.release) return false;
      const tag = state.release.tag;
      emit({opening:true, openError:false});
      try {
        await withTimeout(open(tag), timeoutMs);
        emit({opening:false});
        return true;
      } catch {
        emit({opening:false, openError:true});
        return false;
      }
    },
  };
}
