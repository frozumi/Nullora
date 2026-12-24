import { checkAppPath, repairCandidates } from '../api.js';
import { t } from '../i18n.js';
import { captureRepairTarget, classifySelector, normalizeCandidate, planRepairSelector } from '../selector-plan.js';
import { saveProfilePolicy, store } from '../store.js';
import { dialog, toast } from '../ui.js';

const FILE_STATES = new Set(['found', 'missing', 'denied', 'unsupported', 'unknown']);
const OUTCOMES = new Set(['applied', 'pending', 'stale', 'busy', 'offline', 'unknown', 'notApplied', 'candidateChanged']);

function node(tag, className = '', value = '') {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = value;
  return e;
}

function action(label, attribute, callback) {
  const b = node('button', 'btn', label);
  b.type = 'button';
  b.setAttribute(attribute, '');
  b.addEventListener('click', callback);
  return b;
}

function sourceText(source) {
  return t(['running', 'installed', 'manual'].includes(source) ? `repair.source.${source}` : 'repair.source.unknown');
}

function fileStatus(element, status, candidate = false) {
  const key = FILE_STATES.has(status) || ['checking', 'broad', 'env', 'invalid'].includes(status) ? status : 'unknown';
  element.dataset[candidate ? 'repairCandidateStatus' : 'repairStatus'] = key;
  element.replaceChildren(node('strong', '', t(`repair.status.${key}`)),
    node('p', '', t(`repair.statusHint.${key}`)));
}

function planError(code) {
  return t(code === 'STALE' || code === 'AMBIGUOUS' ? 'repair.stale' :
    code === 'COLLISION' ? 'repair.collision' : code === 'NOOP' ? 'repair.same' :
    code === 'MISSING' ? 'repair.statusHint.missing' : code === 'PRESENCE' ? 'repair.statusHint.unknown' :
    code === 'SIZE' ? 'err.policyTooLarge' : 'repair.invalidPath');
}

function canReview(isActive) {
  return isActive() && Boolean(store.policy) && store.policyFresh === true &&
    !store.offline && !store.forbidden && !store.policyPending && !store.status?.busy;
}

async function observe(path) {
  try {
    const result = await checkAppPath(path);
    return FILE_STATES.has(result?.status) ? result.status : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function openAppRepair(bubbleId, rowIndex, expectedOriginal, { isActive = () => true } = {}) {
  if (!canReview(isActive)) {
    toast(t('repair.unavailable'), 'warn');
    return { outcome: 'notApplied' };
  }
  const captured = captureRepairTarget(store.policy, bubbleId, rowIndex);
  if (!captured.ok || captured.target.original.path !== expectedOriginal?.path ||
      captured.target.original.name !== expectedOriginal?.name) {
    toast(t('repair.stale'), 'warn');
    return { outcome: 'stale' };
  }
  const { baseline, target } = captured;
  const original = target.original;
  const selector = classifySelector(original.path);
  const body = node('div', 'app-repair');
  const current = node('section', 'app-repair-original');
  current.setAttribute('data-repair-original', '');
  current.append(node('h3', '', t('repair.original')), node('p', 'app-repair-name', original.name));
  const oldStatus = node('div', 'app-repair-status');
  oldStatus.setAttribute('role', 'status');
  current.append(oldStatus, node('p', 'app-repair-path', original.path));
  body.append(current);

  const search = node('section', 'app-repair-search');
  search.append(node('h3', '', t('repair.candidates')), node('p', 'app-repair-hint', t('repair.candidateHint')));
  const searchButton = action(t('repair.search'), 'data-repair-search', find);
  searchButton.disabled = !selector.ok;
  const searchStatus = node('p', 'app-repair-hint');
  searchStatus.setAttribute('role', 'status');
  searchStatus.setAttribute('data-repair-search-status', '');
  const results = node('div', 'app-repair-candidates');
  search.append(searchButton, searchStatus, results);
  body.append(search);

  const manual = node('details', 'app-repair-manual-details');
  manual.append(node('summary', '', t('repair.manual')));
  const fieldLabel = node('label', 'app-repair-field');
  fieldLabel.append(node('span', '', t('repair.manualLabel')));
  const field = node('input', 'field');
  field.type = 'text';
  field.spellcheck = false;
  field.maxLength = 1024;
  field.placeholder = 'C:\\Apps\\Program.exe';
  field.setAttribute('data-repair-manual', '');
  fieldLabel.append(field);
  const manualCheck = action(t('repair.checkCandidate'), 'data-repair-check-candidate', chooseManual);
  manual.append(fieldLabel, node('p', 'app-repair-hint', t('repair.manualHint')), manualCheck);
  body.append(manual);

  const selected = node('section', 'app-repair-selected');
  selected.setAttribute('data-repair-selected', '');
  selected.hidden = true;
  const selectedName = node('p', 'app-repair-name');
  const selectedPath = node('p', 'app-repair-path');
  const selectedSource = node('p', 'app-repair-hint');
  const selectedPrevious = node('p', 'app-repair-path');
  const selectedPathLabel = node('p', 'app-repair-hint', t('repair.newPath'));
  const selectedPreviousLabel = node('p', 'app-repair-hint', t('repair.previousPath'));
  const selectedStatus = node('div', 'app-repair-status');
  selectedStatus.setAttribute('role', 'status');
  selectedStatus.setAttribute('data-repair-candidate-status', '');
  const selectedNote = node('p', 'app-repair-hint');
  selectedNote.setAttribute('role', 'status');
  const selectedHeading = node('h3', '', t('repair.selected'));
  selectedHeading.tabIndex = 0;
  selectedPrevious.textContent = original.path;
  selected.append(selectedHeading, selectedName, selectedPathLabel, selectedPath, selectedStatus,
    selectedPreviousLabel, selectedPrevious, selectedSource, selectedNote,
    node('p', 'app-repair-hint', t('repair.onlyThisRow')));
  body.append(selected);

  let closed = false, searchSequence = 0, choiceSequence = 0;
  let chosen = null, chosenStatus = null, nextPlan = null;
  const visible = () => !closed && body.isConnected && !body.closest('[inert]') && isActive();
  const sync = () => body.dispatchEvent(new Event('change', { bubbles: true }));

  function clearChoice() {
    choiceSequence++;
    chosen = null;
    chosenStatus = null;
    nextPlan = null;
    for (const input of results.querySelectorAll('input[type="radio"]')) input.checked = false;
    selected.hidden = true;
    selectedNote.textContent = '';
    sync();
  }

  function candidateRow(candidate, index) {
    const label = node('label', 'app-repair-candidate');
    const radio = node('input');
    radio.type = 'radio';
    radio.name = 'repair-candidate';
    radio.value = String(index);
    radio.setAttribute('data-repair-candidate', '');
    radio.disabled = candidate.system === true;
    const copy = node('span', 'app-repair-candidate-copy');
    copy.append(node('span', 'app-repair-name', candidate.name || candidate.basename),
      node('span', 'app-repair-path', candidate.path),
      node('span', 'app-repair-hint', sourceText(candidate.source)));
    if (radio.disabled) copy.append(node('span', 'app-repair-hint', t('repair.systemCandidate')));
    label.append(radio, copy);
    let pointerSelected = false;
    radio.addEventListener('click', event => { pointerSelected = event.detail > 0; });
    radio.addEventListener('change', () => {
      if (radio.checked) void choose(candidate, pointerSelected ? radio : null);
      pointerSelected = false;
    });
    return label;
  }

  async function find() {
    if (!visible() || !selector.ok) return;
    const my = ++searchSequence;
    clearChoice();
    results.replaceChildren();
    searchButton.disabled = true;
    searchStatus.textContent = t('repair.searching');
    searchStatus.dataset.repairSearchStatus = 'loading';
    let response;
    try { response = await repairCandidates(selector.basename); } catch { response = null; }
    if (!visible() || my !== searchSequence) return;
    searchButton.disabled = false;
    const state = response?.status;
    if (state !== 'ok' || !Array.isArray(response.items)) {
      searchStatus.dataset.repairSearchStatus = state === 'invalid' ? 'invalid' : 'error';
      searchStatus.textContent = t(state === 'invalid' ? 'repair.searchInvalid' : 'repair.searchFailed');
      return;
    }
    const unique = new Map();
    for (const raw of response.items.slice(0, 40)) {
      const { ok, candidate } = normalizeCandidate(raw);
      if (ok && candidate?.path && !unique.has(candidate.key)) unique.set(candidate.key, candidate);
    }
    const candidates = [...unique.values()];
    const notices = [t(candidates.length ? 'repair.searchResults' : 'repair.searchEmpty', { n: candidates.length })];
    if (response.incomplete === true) notices.push(t('repair.searchIncomplete'));
    if (response.truncated === true) notices.push(t('repair.searchTruncated'));
    searchStatus.textContent = notices.join(' ');
    searchStatus.dataset.repairSearchStatus = candidates.length ? 'results' : 'empty';
    results.replaceChildren(...candidates.map(candidateRow));
  }

  // Reveal the verified local path after an explicit pointer selection or
  // manual check, without moving focus for native radio keyboard navigation.
  // A deferred result must never steal the focus the user has since changed.
  function revealSelected(origin) {
    if (!origin || document.activeElement !== origin || !visible()) return;
    const area = body.closest('.dialog-body')?.getBoundingClientRect();
    const path = selectedPath.getBoundingClientRect();
    const status = selectedStatus.querySelector('strong')?.getBoundingClientRect();
    if (!area || (path.top >= area.top && (status?.bottom ?? path.bottom) <= area.bottom)) return;
    selectedHeading.focus({ preventScroll: true });
    selectedHeading.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
  }

  async function choose(candidate, revealFrom = null) {
    if (!visible() || candidate.system === true) return;
    const my = ++choiceSequence;
    chosen = candidate;
    chosenStatus = 'checking';
    nextPlan = null;
    selected.hidden = false;
    selectedName.textContent = candidate.name || candidate.basename;
    selectedPath.textContent = candidate.path;
    selectedSource.textContent = sourceText(candidate.source);
    selectedNote.textContent = '';
    fileStatus(selectedStatus, 'checking', true);
    sync();
    const status = await observe(candidate.path);
    if (!visible() || my !== choiceSequence) return;
    chosenStatus = status;
    fileStatus(selectedStatus, status, true);
    if (status === 'found') {
      const planned = planRepairSelector(store.policy, baseline, target, { ...candidate, presence: 'found', exists: true });
      if (planned.ok && planned.plan.nextPolicy) {
        nextPlan = planned.plan;
        const n = planned.plan.summary?.overlapCount;
        const external = planned.plan.summary?.otherBubbleOverlapCount;
        if (Number.isSafeInteger(n) && n > 0) selectedNote.textContent = t('repair.overlap', { n }) +
          (Number.isSafeInteger(external) && external > 0 ? ' ' + t('repair.otherOverlap', { n: external }) : '');
      } else {
        selectedNote.textContent = planned.ok ? t('repair.same') : planError(planned.code);
      }
    }
    sync();
    revealSelected(revealFrom);
  }

  function chooseManual() {
    if (!visible()) return;
    const value = field.value;
    const exact = classifySelector(value);
    const result = exact.ok && exact.kind === 'exact' && normalizeCandidate({
      path: exact.path, name: exact.basename, source: 'manual',
    }, 'manual');
    if (!result?.ok) {
      clearChoice();
      selected.hidden = false;
      selectedName.textContent = t('repair.invalidPath');
      selectedPath.textContent = '';
      selectedSource.textContent = '';
      fileStatus(selectedStatus, 'invalid', true);
      revealSelected(document.activeElement === field ? field : manualCheck);
      return;
    }
    for (const input of results.querySelectorAll('input[type="radio"]')) input.checked = false;
    void choose(result.candidate, document.activeElement === field ? field : manualCheck);
  }
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); chooseManual(); }
  });
  field.addEventListener('input', () => {
    if (chosen?.source === 'manual') clearChoice();
  });

  const canReplace = () => Boolean(chosen && chosenStatus === 'found' && nextPlan?.nextPolicy);
  const decision = dialog({
    title: t('repair.title'),
    lead: t('repair.lead'),
    body,
    actions: [
      { label: t('repair.keep'), value: false, initialFocus: true },
      { label: t('repair.replace'), value: true, kind: 'solid', enabled: canReplace, validate: () => {
        if (canReview(isActive) && chosenStatus === 'found') {
          const currentPlan = planRepairSelector(store.policy, baseline, target, { ...chosen, presence: 'found', exists: true });
          if (currentPlan.ok && currentPlan.plan.nextPolicy) return true;
        }
        nextPlan = null;
        selectedNote.textContent = t('repair.stale');
        sync();
        return false;
      } },
    ],
  });
  if (!selector.ok) fileStatus(oldStatus, 'unsupported');
  else if (selector.kind !== 'exact') fileStatus(oldStatus, selector.kind === 'broad' ? 'broad' : 'env');
  else {
    // The user's row click is the only trigger for this original-path read.
    // No scan is performed on Bubbles mount or during status polling.
    fileStatus(oldStatus, 'checking');
    void observe(selector.path).then(status => { if (visible()) fileStatus(oldStatus, status); });
  }

  const accepted = await decision;
  closed = true;
  searchSequence++;
  choiceSequence++;
  if (accepted !== true || !canReplace()) return { outcome: 'cancelled' };
  if (!canReview(isActive)) {
    toast(t('repair.stale'), 'warn');
    return { outcome: 'stale' };
  }
  const candidate = structuredClone(chosen);
  const planned = planRepairSelector(store.policy, baseline, target, { ...candidate, presence: 'found', exists: true });
  if (!planned.ok || !planned.plan.nextPolicy) {
    toast(planned.ok ? t('repair.same') : planError(planned.code), 'warn');
    return { outcome: 'notApplied' };
  }
  let outcome;
  try {
    outcome = await saveProfilePolicy(planned.plan.nextPolicy, {
      baseline,
      isCurrent: isActive,
      // The store invokes this again before an explicitly confirmed retry.
      // A metadata observation is not authentication of the chosen program.
      verifyCandidate: async () => isActive() && await observe(candidate.path) === 'found' && isActive(),
    });
  } catch {
    outcome = 'unknown';
  }
  if (!OUTCOMES.has(outcome)) outcome = 'unknown';
  toast(t(`repair.outcome.${outcome}`), outcome === 'applied' ? 'ok' : 'warn');
  return { outcome, ...(outcome === 'applied' ? { path: candidate.path } : {}) };
}
