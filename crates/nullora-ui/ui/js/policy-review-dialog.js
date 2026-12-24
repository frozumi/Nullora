import { t } from './i18n.js';
import { dialog } from './ui.js';

function node(tag, className = '', value = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  return element;
}

// Keep executable identity legible without placing full paths in dialogs or
// introducing HTML from locally configured names. The model supplies a short
// distinguishing suffix (not an absolute path).
function leaf(value) {
  return String(value || '').split(/[\\/]/).filter(Boolean).at(-1)?.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '') || '';
}

function appRow(app) {
  const name = leaf(app.name);
  const executable = leaf(app.executable);
  const suffix = leaf(app.suffix);
  const item = node('li', 'policy-review-app', name || executable || t('review.unnamed'));
  const meta = [name && executable && name !== executable ? executable : '', suffix].filter(Boolean).join(' · ');
  if (meta) item.append(node('span', 'policy-review-app-meta', meta));
  return item;
}

function addCount(list, key, count) {
  const row = node('div', 'policy-review-count');
  row.append(node('dt', '', t(key)), node('dd', '', String(count)));
  list.append(row);
}

function addDetails(details, key, apps) {
  details.append(node('h3', '', t(key)));
  const list = node('ul', 'policy-review-apps');
  for (const app of apps) list.append(appRow(app));
  details.append(list);
}

function modeLabel(mode) {
  return t(mode === 'whole' ? 'set.scopeWhole' : 'set.scopeApps');
}

export function policyReviewBody(review) {
  const content = node('div', 'policy-review');
  const modeChanged = review.beforeMode !== review.afterMode;
  const inWholeMode = review.beforeMode === 'whole' || review.afterMode === 'whole';
  const groups = [
    ['review.groupsDisabled', review.changedGroups.disabled],
    ['review.groupsRemoved', review.changedGroups.removed],
    ['review.groupsEnabled', review.changedGroups.enabled],
    ['review.groupsAdded', review.changedGroups.added],
  ].filter(([, count]) => count > 0);
  const apps = [
    ['review.noLongerSelected', review.removed],
    ['review.retainedElsewhere', review.retainedElsewhere],
    ['review.newlySelected', review.added],
  ].filter(([, entries]) => entries.length > 0);

  if (modeChanged) {
    const modes = node('dl', 'policy-review-mode');
    const before = node('div'), after = node('div');
    before.append(node('dt', '', t('review.before')), node('dd', '', modeLabel(review.beforeMode)));
    after.append(node('dt', '', t('review.after')), node('dd', '', modeLabel(review.afterMode)));
    modes.append(before, after);
    content.append(modes);
    content.append(node('p', 'policy-review-notice', t(review.afterMode === 'whole' ? 'review.enterWhole' : 'review.leaveWhole')));
    content.append(node('p', 'policy-review-limit', t('review.limit')));
  } else if (inWholeMode) {
    content.append(node('p', 'policy-review-notice', t('review.stillWhole')));
  }

  if (modeChanged || apps.length || groups.length) {
    if (inWholeMode) content.append(node('h3', 'policy-review-heading', t('review.bubbleSelection')));
    const counts = node('dl', 'policy-review-counts');
    if (modeChanged && Number.isInteger(review.selectedAfter)) {
      addCount(counts, 'review.selectedAfter', review.selectedAfter);
    }
    for (const [key, entries] of apps) addCount(counts, key, entries.length);
    for (const [key, count] of groups) addCount(counts, key, count);
    content.append(counts);
  } else {
    content.append(node('p', '', t('review.sameSelection')));
  }

  if (!modeChanged && review.afterMode === 'bubble' && review.removed.length) {
    content.append(node('p', 'policy-review-limit', t('review.limit')));
  }
  if (review.hasAmbiguousPaths) content.append(node('p', 'policy-review-notice', t('review.ambiguous')));
  if (review.changedOther) content.append(node('p', 'policy-review-notice', t('review.other')));
  if (apps.length) {
    const details = node('details', 'policy-review-details');
    details.append(node('summary', '', t('review.whichApps')));
    for (const [key, entries] of apps) addDetails(details, key, entries);
    content.append(details);
  }
  return content;
}

export async function showPolicyReview(review) {
  if (!review) return false;
  const modeChanged = review.beforeMode !== review.afterMode;
  const lead = modeChanged ? (review.afterMode === 'whole' ? 'review.enterWholeLead' : 'review.leaveWholeLead') :
    (review.afterMode === 'bubble' ? (review.removed.length ? 'review.removeLead' : 'review.limitBubble') : 'review.limit');
  return (await dialog({
    title: t('review.title'),
    // Keep the primary connectivity consequence before optional scroll content.
    lead: t(lead),
    body: policyReviewBody(review),
    actions: [
      { label: t('review.keep'), value: false, initialFocus: true },
      { label: t('review.apply'), value: true, kind: 'solid' },
    ],
  })) === true;
}
