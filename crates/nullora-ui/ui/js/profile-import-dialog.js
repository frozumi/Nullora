import { t } from './i18n.js';
import { dialog } from './ui.js';

function node(tag, className = '', value = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  return element;
}

function choice(type, name, value, title, lead = '') {
  const label = node('label', 'profile-import-choice');
  const input = node('input');
  input.type = type;
  input.name = name;
  input.value = value;
  const copy = node('span', 'profile-import-choice-copy');
  copy.append(node('span', 'profile-import-choice-title', title));
  if (lead) copy.append(node('span', 'profile-import-choice-lead', lead));
  label.append(input, copy);
  return { label, input };
}

function count(counts, field) {
  const value = counts?.[field];
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function addCount(list, key, value) {
  if (value === null) return;
  const row = node('div', 'profile-import-count');
  row.append(node('dt', '', t(key)), node('dd', '', String(value)));
  list.append(row);
}

function safeBubbleName(value) {
  // Avoid accidentally echoing an endpoint, path or control characters in
  // local profile previews. Other names retain their ordinal-only label.
  return typeof value === 'string' && /^[\p{L}\p{M}\p{N}\p{Zs} _()+&-]{1,60}$/u.test(value) ? value : '';
}

export async function showImportReview(description) {
  if (!description || !['profile', 'legacy'].includes(description.kind)) return null;
  // The renderer receives only a local summary, never source text, paths,
  // endpoints, application names or raw IDs from the file.
  const legacy = description.kind === 'legacy';
  const body = node('div', 'profile-import-review');
  const available = description.available || {};
  const policyAvailable = description.policyAvailable === true;
  const selected = new Map();
  const counts = description.counts || {};
  const conflictCount = count(counts, 'conflicts') || 0;
  const conflictOrdinals = [...new Set((Array.isArray(description.conflictOrdinals) ? description.conflictOrdinals : [])
    .filter((n) => Number.isSafeInteger(n) && n > 0 && n <= count(counts, 'incoming')))];
  const conflictEntries = new Map((Array.isArray(description.conflictEntries) ? description.conflictEntries : [])
    .filter((entry) => entry && conflictOrdinals.includes(entry.ordinal))
    .map((entry) => [entry.ordinal, [safeBubbleName(entry.currentName), safeBubbleName(entry.incomingName)]]));
  let conflictMode = 'keep';
  let conflictBox = null;
  let ordinalOptions = [];
  let modeControls = [];
  let conflictHint = null;

  function addCategory(key, title, lead, requiresPolicy = false) {
    const option = choice('checkbox', 'import-category', key, t(title), t(lead));
    option.input.disabled = requiresPolicy && !policyAvailable;
    selected.set(key, option.input);
    body.append(option.label);
    return option.input;
  }

  function readOrdinals() {
    return conflictMode === 'some' ? ordinalOptions.filter((input) => input.checked).map((input) => Number(input.value)) : [];
  }

  function selection() {
    const checked = (key) => selected.get(key)?.checked === true && !selected.get(key).disabled;
    return {
      bubbles: checked('bubbles'),
      settings: checked('settings'),
      protection: checked('protection'),
      interface: checked('interface'),
      appearance: checked('appearance'),
      collision: checked('bubbles') && conflictMode === 'replace' ? 'replace' : 'keep',
      replaceOrdinals: checked('bubbles') ? readOrdinals() : [],
      legacyReplace: checked('legacyReplace'),
    };
  }

  function hasChanges() {
    const s = selection();
    const bubbleChanges = s.bubbles && ((count(counts, 'add') || 0) > 0 ||
      (conflictCount > 0 && (s.collision === 'replace' || s.replaceOrdinals.length > 0)));
    return Boolean(s.legacyReplace || s.settings || s.protection || s.interface || s.appearance || bubbleChanges);
  }

  function syncConflicts() {
    if (!conflictBox) return;
    const bubbleSelected = selection().bubbles;
    conflictBox.hidden = !bubbleSelected;
    if (!bubbleSelected) {
      conflictMode = 'keep';
      for (const control of modeControls) control.checked = control.value === 'keep';
      for (const control of ordinalOptions) control.checked = false;
    }
    const individual = conflictBox.querySelector('.profile-import-ordinals');
    if (individual) {
      individual.hidden = conflictMode !== 'some';
      if (individual.hidden) for (const control of ordinalOptions) control.checked = false;
    }
    if (conflictHint) {
      const noNew = (count(counts, 'add') || 0) === 0;
      const noReplacement = conflictMode !== 'replace' && readOrdinals().length === 0;
      conflictHint.hidden = !(bubbleSelected && noNew && noReplacement);
    }
  }

  if (legacy) {
    addCategory('legacyReplace', 'import.legacyReplace', 'import.legacyReplaceHint', true);
    const facts = node('dl', 'profile-import-counts');
    addCount(facts, 'import.incoming', count(counts, 'incoming'));
    addCount(facts, 'import.removed', count(counts, 'removed'));
    if (facts.children.length) body.append(facts);
    if (!policyAvailable) body.append(node('p', 'profile-import-note', t('import.policyUnavailable')));
  } else {
    if (available.bubbles) {
      const bubbles = addCategory('bubbles', 'import.categories.bubbles', 'import.categories.bubblesHint', true);
      const facts = node('dl', 'profile-import-counts');
      addCount(facts, 'import.added', count(counts, 'add'));
      addCount(facts, 'import.conflicts', count(counts, 'conflicts'));
      addCount(facts, 'import.incoming', count(counts, 'incoming'));
      addCount(facts, 'import.identical', count(counts, 'identical'));
      if (facts.children.length) body.append(facts);
      if (policyAvailable && count(counts, 'add') === 0 && count(counts, 'conflicts') === 0) {
        bubbles.disabled = true;
        body.append(node('p', 'profile-import-note', t('import.bubblesUnchanged')));
      }

      if (conflictCount > 0 && policyAvailable) {
        conflictBox = node('fieldset', 'profile-import-collisions');
        conflictBox.append(node('legend', '', t('import.conflictLegend', { n: conflictCount })));
        const options = [['keep', t('import.keepConflicts')]];
        if (conflictOrdinals.length) options.push(['some', t('import.chooseConflicts')]);
        options.push(['replace', t('import.replaceConflicts')]);
        for (const [mode, title] of options) {
          const option = choice('radio', 'import-collision', mode, title);
          option.input.checked = mode === 'keep';
          modeControls.push(option.input);
          conflictBox.append(option.label);
          option.input.addEventListener('change', () => {
            if (option.input.checked) conflictMode = mode;
            syncConflicts();
          });
        }
        if (conflictOrdinals.length) {
          const individual = node('fieldset', 'profile-import-ordinals');
          individual.append(node('legend', '', t('import.ordinalLegend')));
          for (const ordinal of conflictOrdinals) {
            const [current, incoming] = conflictEntries.get(ordinal) || ['', ''];
            const lead = current && incoming && current !== incoming ? t('import.conflictLabel', { current, incoming }) :
              (current || incoming);
            const option = choice('checkbox', 'import-replace-ordinal', String(ordinal), t('import.replaceOrdinal', { n: ordinal }), lead);
            ordinalOptions.push(option.input);
            option.input.addEventListener('change', syncConflicts);
            individual.append(option.label);
          }
          conflictBox.append(individual);
        }
        conflictHint = node('p', 'profile-import-note', t('import.noBubbleChanges'));
        conflictBox.append(conflictHint);
        body.append(conflictBox);
        bubbles.addEventListener('change', syncConflicts);
        syncConflicts();
      }
    }
    const granularSettings = typeof available.protection === 'boolean' || typeof available.interface === 'boolean';
    if (available.protection) addCategory('protection', 'import.categories.protection', 'import.categories.protectionHint', true);
    if (available.interface) addCategory('interface', 'import.categories.interface', 'import.categories.interfaceHint');
    if (!granularSettings && available.settings) {
      addCategory('settings', 'import.categories.settings', 'import.categories.settingsHint', description.hasProtection);
    }
    if (available.appearance) addCategory('appearance', 'import.categories.appearance', 'import.categories.appearanceHint');
    if (description.requiresPolicy && !policyAvailable) {
      body.append(node('p', 'profile-import-note', t('import.policyUnavailable')));
    }
  }

  const result = await dialog({
    title: t(legacy ? 'import.legacyTitle' : 'import.reviewTitle'),
    lead: t(legacy ? 'import.legacyLead' : 'import.reviewLead'),
    body,
    actions: [
      { label: t('import.cancel'), value: false, initialFocus: true },
      { label: t('import.apply'), value: true, kind: 'solid', enabled: hasChanges },
    ],
  });
  return result === true && hasChanges() ? selection() : null;
}
