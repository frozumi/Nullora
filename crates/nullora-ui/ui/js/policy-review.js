// Advisory view of persisted executable selections, not a reconstruction of system rules
// or a second authorisation gate. In particular, short names and environment paths may
// resolve differently on Windows; equal selectors do not prove equal running processes.
const control = /[\x00-\x1f\x7f-\x9f]/;
const asciiLower = (text) => text.replace(/[A-Z]/g, (char) => char.toLowerCase());

function executable(path) {
  if (typeof path !== 'string' || path.length === 0 || [...path].length > 260 ||
      control.test(path) || path.includes('..') || !/\.exe$/i.test(path)) return null;
  const normalized = path.replaceAll('/', '\\');
  const sections = normalized.split('\\');
  const local = /^[a-zA-Z]:\\[^\\]/.test(normalized) && !normalized.includes('\\\\') &&
    !/[:*?"<>|]/.test(normalized.slice(3));
  const bare = !/[:\\]/.test(normalized);
  const env = /^%[^%]+%/.test(normalized) && !normalized.includes('\\\\');
  if (!bare && !local && !env) return null;
  const resolved = local && !sections.includes('.');
  const file = sections.at(-1);
  return {
    key: asciiLower(normalized),
    executable: file,
    parent: resolved && sections.length > 2 ? sections.at(-2) : '',
    unresolved: !resolved,
  };
}

function knownPolicy(policy) {
  return Boolean(policy && ['bubble', 'whole'].includes(policy.mode) && Array.isArray(policy.bubbles));
}

function snapshot(policy) {
  if (!knownPolicy(policy)) return null;
  const groups = new Map();
  const selected = new Map();
  for (const group of policy.bubbles) {
    if (!group || typeof group.id !== 'string' || !group.id || groups.has(group.id) ||
        typeof group.enabled !== 'boolean' || !Array.isArray(group.apps)) return null;
    groups.set(group.id, group);
    for (const app of group.apps) {
      const file = executable(app?.path);
      if (!file || typeof app.name !== 'string' || !app.name || [...app.name].length > 80 || control.test(app.name)) return null;
      if (!group.enabled) continue;
      const name = /[:\\/]/.test(app.name) ? file.executable : app.name;
      if (!selected.has(file.key)) selected.set(file.key, { ...file, name, groups: new Set() });
      selected.get(file.key).groups.add(group.id);
    }
  }
  return { groups, selected };
}

function equalJson(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value, i) => equalJson(value, b[i]));
  }
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && equalJson(a[key], b[key]));
}

export function samePolicy(a, b) {
  // Equality guards the baseline even when an older service returns selectors
  // this advisory view cannot safely interpret.
  return knownPolicy(a) && knownPolicy(b) && equalJson(a, b);
}

function metadata({ id, enabled, apps, ...rest }) {
  return rest;
}

function otherChanges(before, after, oldGroups, newGroups) {
  const { mode: beforeMode, bubbles: beforeBubbles, ...oldSettings } = before;
  const { mode: afterMode, bubbles: afterBubbles, ...newSettings } = after;
  if (!equalJson(oldSettings, newSettings)) return true;
  for (const [id, group] of oldGroups) {
    const next = newGroups.get(id);
    if (next && !equalJson(metadata(group), metadata(next))) return true;
    if (!next && group.enabled && group.vpnServer) return true;
  }
  for (const [id, group] of newGroups) {
    if (!oldGroups.has(id) && group.enabled && group.vpnServer) return true;
  }
  return false;
}

// Only disambiguate duplicate file names. Return a short folder hint instead of
// an absolute path, and a local ordinal if even the last folder name collides.
function fileHints(entries) {
  const byName = new Map();
  for (const entry of entries.values()) {
    const base = entry.executable.toLowerCase();
    if (!byName.has(base)) byName.set(base, []);
    byName.get(base).push(entry);
  }
  const hints = new Map();
  for (const matches of byName.values()) {
    if (matches.length < 2) continue;
    const parents = new Map();
    for (const entry of matches) {
      const folder = entry.parent.toLowerCase();
      parents.set(folder, (parents.get(folder) || 0) + 1);
    }
    matches.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    for (const [i, entry] of matches.entries()) {
      const folder = entry.parent;
      const unique = folder && parents.get(folder.toLowerCase()) === 1;
      hints.set(entry.key, unique ? folder : [folder, '#' + (i + 1)].filter(Boolean).join(' · '));
    }
  }
  return hints;
}

export function policyReview(before, after) {
  const old = snapshot(before);
  const next = snapshot(after);
  if (!old || !next) return null;

  const entries = new Map([...old.selected, ...next.selected]);
  const hints = fileHints(entries);
  const display = ({ name, executable, key }) => ({ name, executable, suffix: hints.get(key) || '' });
  const removed = [], added = [], retainedElsewhere = [];
  let membershipChanged = false;
  for (const [key, prior] of old.selected) {
    const current = next.selected.get(key);
    if (!current) {
      removed.push(display(prior));
      continue;
    }
    if ([...prior.groups].some((id) => !current.groups.has(id))) {
      retainedElsewhere.push(display(current));
      membershipChanged = true;
    }
    if ([...current.groups].some((id) => !prior.groups.has(id))) membershipChanged = true;
  }
  for (const [key, current] of next.selected) {
    if (!old.selected.has(key)) added.push(display(current));
  }

  const changedGroups = { disabled: 0, enabled: 0, removed: 0, added: 0 };
  for (const [id, group] of old.groups) {
    const current = next.groups.get(id);
    if (group.enabled && !current) changedGroups.removed++;
    else if (group.enabled && !current.enabled) changedGroups.disabled++;
    else if (!group.enabled && current?.enabled) changedGroups.enabled++;
  }
  for (const [id, group] of next.groups) {
    if (group.enabled && !old.groups.has(id)) changedGroups.added++;
  }
  return {
    beforeMode: before.mode, afterMode: after.mode,
    removed, added, retainedElsewhere,
    selectedBefore: old.selected.size, selectedAfter: next.selected.size,
    changedGroups,
    changedOther: otherChanges(before, after, old.groups, next.groups),
    hasAmbiguousPaths: [...entries.values()].some((entry) => entry.unresolved),
    hasSelectionChanges: before.mode !== after.mode || removed.length > 0 || added.length > 0 ||
      membershipChanged || Object.values(changedGroups).some(Boolean),
  };
}
