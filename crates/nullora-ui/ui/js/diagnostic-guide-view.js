import { getLang, t } from './i18n.js';

const ROWS = new Set([
  'windows', 'bfe', 'service', 'rights', 'vpnClients', 'happ', 'systemProxy',
  'tunnel', 'localTunnel', 'route', 'internet', 'scope', 'rules', 'integrity',
  'bubbles', 'coverage', 'processCoverage', 'vpnServers', 'state', 'snapshot',
]);
const REASONS = new Set([
  'dns', 'route', 'tunnel', 'connection', 'response', 'timeout', 'target',
  'missing', 'invalid', 'dry', 'disabled', 'rulesUnverified', 'routeUnconfirmed',
  'noneLocalTunnel', 'emptyBubbles', 'unknown', 'failed', 'accessDenied', 'offline',
  'pending', 'stale', 'configurationChanged', 'modeMismatch', 'ongoingUnconfirmed',
  'cachedProbeFailed', 'cachedProbeUnconfirmed', 'breach', 'quarantine', 'paused',
  'down', 'setup', 'checking', 'recovering', 'released', 'error',
]);
const FAILED_ROWS = new Set([
  'windows', 'bfe', 'service', 'rights', 'systemProxy', 'scope', 'rules', 'integrity',
  'bubbles', 'coverage', 'processCoverage', 'vpnServers', 'tunnel', 'route', 'internet',
]);
const PAGES = new Set(['safety', 'help', 'history', 'bubbles', 'home', 'settings']);
const STATES = new Set(['ok', 'bad', 'unknown']);
const COMPARE_REASONS = new Set(['configurationUnknown', 'configurationChanged', 'notNewer', 'noCommonRows']);

function node(tag, className = '', value = '') {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = value;
  return e;
}

function timestamp(at) {
  if (!Number.isFinite(at) || !Number.isFinite(new Date(at).getTime())) return t('guide.timeUnknown');
  return new Intl.DateTimeFormat(getLang(), { dateStyle: 'short', timeStyle: 'short' }).format(at);
}

function rowLabel(id) {
  if (!ROWS.has(id) || id === 'snapshot') return t('guide.snapshot');
  return t(`ck.${id}`);
}

function findingText(primary) {
  const reason = REASONS.has(primary?.reason) ? primary.reason : 'unknown';
  return t(reason === 'failed' && FAILED_ROWS.has(primary?.id) ? `guide.failed.${primary.id}` : `guide.reason.${reason}`);
}

function recordedFindingText(item) {
  const outcome = t(item?.kind === 'bad' ? 'guide.result.bad' : 'guide.result.unknown');
  if (!REASONS.has(item?.reason)) return outcome;
  const key = `report.reason.${item.reason}`;
  const reason = t(key);
  return reason !== key ? `${outcome} · ${reason}` : outcome;
}

function knownBad(guide) {
  const found = new Map();
  for (const item of Array.isArray(guide?.findings) ? guide.findings : []) {
    if (item?.kind === 'bad' && ROWS.has(item.id) && item.id !== 'snapshot' && !found.has(item.id)) found.set(item.id, item);
  }
  return [...found.values()];
}

function actionButton(label, attribute, callback, kind = '') {
  const button = node('button', `btn ${kind}`.trim(), label);
  button.type = 'button';
  button.setAttribute(attribute, '');
  button.addEventListener('click', callback);
  return button;
}

function renderComparison(comparison, previousAt, latestAt) {
  if (!comparison || comparison.reason === 'noPrevious' || !Number.isFinite(previousAt)) return null;
  const section = node('section', 'diagnostic-compare');
  section.dataset.compareKind = ['comparable', 'incomparable', 'unavailable'].includes(comparison.kind) ? comparison.kind : 'unavailable';
  section.dataset.comparisonKind = section.dataset.compareKind;
  section.append(node('h3', '', t('guide.compareTitle')));
  const range = node('dl', 'diagnostic-compare-times');
  for (const [label, at] of [['guide.before', previousAt], ['guide.after', latestAt]]) {
    const item = node('div');
    item.append(node('dt', '', t(label)), node('dd', '', timestamp(at)));
    range.append(item);
  }
  section.append(range);
  if (comparison.kind !== 'comparable') {
    const reason = COMPARE_REASONS.has(comparison.reason) ? comparison.reason : 'unavailable';
    section.append(node('p', 'diagnostic-limit', t(`guide.compare.${reason}`)));
    return section;
  }
  const changes = (Array.isArray(comparison.changes) ? comparison.changes : [])
    .filter((change) => ROWS.has(change?.id) && STATES.has(change.before) && STATES.has(change.after));
  if (!changes.length) {
    section.append(node('p', '', t('guide.noChanges')));
    return section;
  }
  // Only normalized verdicts are shown; a newly passed check is not an
  // assertion about all traffic or a guarantee of lasting protection.
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const improved = count(comparison.improved), regressed = count(comparison.regressed);
  if (improved !== null && regressed !== null) {
    section.append(node('p', 'diagnostic-compare-summary', t('guide.compareSummary', { improved, regressed })));
  }
  section.append(node('p', 'diagnostic-limit', t('guide.compareLimit')));
  const table = node('table', 'diagnostic-compare-table');
  const caption = node('caption', 'sr-only', t('guide.compareTitle'));
  const header = node('thead');
  const columns = node('tr');
  for (const key of ['guide.checkItem', 'guide.before', 'guide.after']) {
    const th = node('th', '', t(key));
    th.scope = 'col';
    columns.append(th);
  }
  header.append(columns);
  const rows = node('tbody');
  for (const change of changes) {
    const row = node('tr');
    row.dataset.checkId = change.id;
    const label = node('th', '', rowLabel(change.id));
    label.scope = 'row';
    row.append(label);
    for (const state of [change.before, change.after]) {
      const cell = node('td', '', t(`guide.result.${state}`));
      cell.dataset.result = state;
      row.append(cell);
    }
    rows.append(row);
  }
  table.append(caption, header, rows);
  section.append(table);
  return section;
}

export function renderDiagnosticGuide(host, { guide, comparison, latestAt, previousAt, previousGuide, attemptState = 'idle' } = {}, {
  onAction, onRecheck, onReport, onHistory,
} = {}) {
  if (!host) return;
  const activeKey = host.contains(document.activeElement) ? document.activeElement?.dataset.guideFocus : null;
  host.replaceChildren();
  if (!guide) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  const historical = !guide.current || attemptState !== 'complete';
  const primary = guide.primary;
  let title = 'guide.nextTitle';
  if (historical) title = 'guide.recordedTitle';
  else if (guide.kind === 'confirmed') title = 'guide.summaryTitle';
  else if (guide.kind === 'unknown') title = 'guide.unknownTitle';
  const section = node('div', 'diagnostic-guide');
  section.dataset.guideReason = REASONS.has(primary?.reason) ? primary.reason : 'none';
  section.dataset.guideKind = ['blocked', 'unknown', 'confirmed'].includes(guide.kind) ? guide.kind : 'unknown';
  if (['freshFailedCachedOk', 'freshOkCachedFailed'].includes(guide.disagreement)) section.dataset.disagreement = guide.disagreement;
  section.dataset.guideCurrent = String(!historical);
  const copy = node('div', 'diagnostic-guide-copy');
  copy.append(node('h3', '', t(title)));
  if (historical) {
    const state = ['checking', 'busy', 'stale'].includes(attemptState) ? attemptState : 'stale';
    copy.append(node('p', 'diagnostic-limit', t(`guide.recorded.${state}`, { when: timestamp(latestAt) })));
  }
  if (primary) {
    copy.append(node('p', 'diagnostic-observation', rowLabel(primary.id)));
    copy.append(node('p', '', historical && primary.id !== 'snapshot' ? recordedFindingText(primary) : findingText(primary)));
  } else {
    copy.append(node('p', '', t('guide.summaryLimit')));
  }
  if (['freshFailedCachedOk', 'freshOkCachedFailed'].includes(guide.disagreement)) {
    copy.append(node('p', 'diagnostic-limit', t(`guide.disagreement.${guide.disagreement}`)));
  }
  const otherCount = Math.max(0, (Array.isArray(guide.findings) ? guide.findings.length : 0) - Number(Boolean(primary)));
  if (otherCount) copy.append(node('p', 'diagnostic-limit', t('guide.otherFindings', { n: otherCount })));
  const recordedBad = knownBad(guide);
  if (historical && recordedBad.length && !recordedBad.some((item) => item.id === primary?.id && primary?.kind === 'bad')) {
    const first = recordedBad[0];
    copy.append(node('p', 'diagnostic-observation', t('guide.knownCurrent', { n: recordedBad.length })));
    copy.append(node('p', '', `${rowLabel(first.id)}: ${recordedFindingText(first)}`));
  }
  section.append(copy);

  const controls = node('div', 'diagnostic-guide-actions');
  const action = guide.action;
  if (!historical && action?.kind === 'navigate' && PAGES.has(action.page) && typeof onAction === 'function') {
    const button = actionButton(t(`guide.action.${action.page}`), 'data-guide-action', () => onAction(action), 'solid');
    button.dataset.guideFocus = 'action';
    controls.append(button);
  } else if (attemptState !== 'checking' &&
      (historical || action?.kind === 'recheck') && typeof onRecheck === 'function') {
    const button = actionButton(t('check.again'), 'data-guide-recheck', onRecheck, 'solid');
    button.dataset.guideFocus = 'recheck';
    controls.append(button);
  }
  if (typeof onReport === 'function') {
    const button = actionButton(t('guide.report'), 'data-guide-report', onReport);
    button.dataset.guideFocus = 'report';
    controls.append(button);
  }
  if (typeof onHistory === 'function' && !(action?.kind === 'navigate' && action.page === 'history' && action.params?.mode === 'incidents' && !historical)) {
    const button = actionButton(t('guide.history'), 'data-guide-history', onHistory);
    button.dataset.guideFocus = 'history';
    controls.append(button);
  }
  if (controls.children.length) section.append(controls);
  host.append(section);

  const earlierBad = knownBad(previousGuide);
  if (earlierBad.length && (comparison?.kind !== 'comparable' || guide.kind === 'unknown' || historical)) {
    const first = earlierBad[0];
    const earlier = node('div', 'diagnostic-previous');
    earlier.append(node('h3', '', t('guide.knownEarlier', { n: earlierBad.length })),
      node('p', 'diagnostic-limit', timestamp(previousAt)),
      node('p', 'diagnostic-observation', t('guide.previousFinding', { item: rowLabel(first.id) })),
      node('p', '', recordedFindingText(first)));
    host.append(earlier);
  }
  const compare = renderComparison(comparison, previousAt, latestAt);
  if (compare) host.append(compare);
  if (activeKey) {
    const buttons = [...host.querySelectorAll('[data-guide-focus]')];
    const target = buttons.find((control) => control.dataset.guideFocus === activeKey) || buttons.find((control) => control.dataset.guideFocus === 'recheck') || buttons[0];
    if (target) target.focus({ preventScroll: true });
    else {
      const heading = section.querySelector('h3');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }
}
