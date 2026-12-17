import { inspectApp, runningApps, svc } from '../api.js';
import { t } from '../i18n.js';
import { command, savePolicy, store } from '../store.js';
import { dialog, el, esc } from '../ui.js';

const MAX_PEERS = 16;

function normalizedIp(value) {
  const text = value.trim();
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(text)) {
    const octets = text.split('.').map(Number);
    return octets.every((n) => n <= 255) ? octets.join('.') : '';
  }
  if (!text.includes(':') || !/^[\da-f:.]+$/i.test(text)) return '';
  try {
    return new URL(`http://[${text}]/`).hostname.slice(1, -1);
  } catch {
    return '';
  }
}

function peerFields(peer) {
  const group = el(`<fieldset class="vpn-peer">
    <legend>${esc(t('set.scopePeer'))}</legend>
    <label class="vpn-program"><span>${esc(t('set.scopeProgram'))}</span>
      <input class="field" name="programPath" list="vpn-programs" placeholder="C:\\Program Files\\VPN\\client.exe" spellcheck="false" required></label>
    <label><span>${esc(t('set.scopeAddress'))}</span>
      <input class="field" name="address" placeholder="203.0.113.8" spellcheck="false" required></label>
    <label><span>${esc(t('set.scopePort'))}</span>
      <input class="field" name="port" type="number" min="1" max="65535" step="1" required></label>
    <label><span>${esc(t('set.scopeProtocol'))}</span>
      <select name="proto"><option value="tcp">TCP</option><option value="udp">UDP</option></select></label>
    <button type="button" class="btn quiet vpn-peer-remove">${esc(t('set.scopeRemove'))}</button>
  </fieldset>`);
  group.querySelector('[name=programPath]').value = peer.programPath || '';
  group.querySelector('[name=address]').value = peer.address || '';
  group.querySelector('[name=port]').value = peer.port || '';
  group.querySelector('[name=proto]').value = peer.proto || 'tcp';
  for (const input of group.querySelectorAll('input')) {
    input.addEventListener('input', () => input.setCustomValidity(''));
  }
  return group;
}

async function editWholePc(settings, enable) {
  const form = el(`<form class="vpn-editor">
    <p class="lead">${esc(t('set.scopePeerHelp'))}</p>
    <datalist id="vpn-programs"></datalist>
    <div class="vpn-hints">
      <button type="button" class="btn" data-find-peers>${esc(t('set.scopeFindPeers'))}</button>
      <p class="lead" role="status"></p><div class="vpn-hint-list" hidden></div>
    </div>
    <div class="vpn-peers"></div>
    <button type="button" class="btn vpn-peer-add">${esc(t('set.scopeAdd'))}</button>
    <div class="vpn-hints vpn-preflight">
      <button type="button" class="btn" data-check-peers>${esc(t('set.scopePreflight'))}</button>
      <ul class="scope-preflight-results" aria-live="polite"></ul>
    </div>
  </form>`);
  form.addEventListener('submit', (event) => event.preventDefault());
  const list = form.querySelector('.vpn-peers');
  const add = form.querySelector('.vpn-peer-add');
  const suggestions = form.querySelector('datalist');
  const find = form.querySelector('[data-find-peers]');
  const hint = form.querySelector('.vpn-hints p');
  const hintList = form.querySelector('.vpn-hint-list');
  const check = form.querySelector('[data-check-peers]');
  const preflightResults = form.querySelector('.scope-preflight-results');
  let preflightRevision = 0;
  const showResults = (...messages) => preflightResults.replaceChildren(...messages.map((message) => {
    const item = document.createElement('li');
    item.textContent = message;
    return item;
  }));
  const resetPreflight = () => {
    preflightRevision++;
    showResults();
  };
  form.addEventListener('input', resetPreflight);
  form.addEventListener('change', resetPreflight);
  runningApps().then((apps) => {
    const paths = new Set(apps.filter((app) => /happ|xray|vpn|tunnel|sing-box|wireguard/i.test(`${app.name} ${app.exe}`))
      .map((app) => app.path).filter(Boolean));
    suggestions.append(...Array.from(paths, (path) => new Option(path, path)));
  }).catch(() => {});

  const updateButtons = () => {
    add.disabled = list.children.length >= MAX_PEERS;
    for (const remove of list.querySelectorAll('.vpn-peer-remove')) remove.disabled = list.children.length === 1;
  };
  const insert = (peer = {}) => {
    const row = peerFields(peer);
    row.querySelector('.vpn-peer-remove').addEventListener('click', () => {
      row.remove();
      updateButtons();
      resetPreflight();
    });
    list.append(row);
    updateButtons();
    return row;
  };
  const existing = settings?.peers || [];
  if (existing.length) existing.forEach(insert);
  else insert();
  add.addEventListener('click', () => {
    insert().querySelector('input').focus();
    resetPreflight();
  });

  function readPeer(row) {
    const pathField = row.querySelector('[name=programPath]');
    const addressField = row.querySelector('[name=address]');
    return {
      programPath: pathField.value.trim().replace(/^"|"$/g, ''),
      address: normalizedIp(addressField.value),
      port: Number(row.querySelector('[name=port]').value),
      proto: row.querySelector('[name=proto]').value,
    };
  }

  function useHint(peer) {
    const rows = [...list.children];
    for (const row of rows) {
      const current = readPeer(row);
      if (current.programPath.toLowerCase() === peer.programPath.toLowerCase()
        && current.address === normalizedIp(peer.address) && current.port === peer.port && current.proto === peer.proto) {
        row.querySelector('[name=address]').focus();
        return;
      }
    }
    const empty = rows.find((row) => [...row.querySelectorAll('input')].every((field) => !field.value.trim()));
    if (!empty && rows.length === MAX_PEERS) {
      hint.textContent = t('set.scopeHintLimit');
      return;
    }
    const row = insert(peer);
    if (empty) empty.replaceWith(row);
    updateButtons();
    resetPreflight();
    row.querySelector('[name=address]').focus();
  }

  find.addEventListener('click', async () => {
    find.disabled = true;
    hint.textContent = t('set.scopeReadingPeers');
    hintList.hidden = true;
    try {
      const { data: peers } = await svc({ cmd: 'vpnConnectionHints' });
      hintList.replaceChildren(...peers.map((peer) => {
        const name = peer.programPath.split(/[\\/]/).at(-1);
        const address = peer.address.includes(':') ? `[${peer.address}]` : peer.address;
        const choice = el(`<button type="button" class="btn vpn-hint-choice" title="${esc(peer.programPath)}"><strong>${esc(name)}</strong><span>${esc(`${address}:${peer.port} TCP`)}</span></button>`);
        choice.addEventListener('click', () => useHint(peer));
        return choice;
      }));
      hintList.hidden = peers.length === 0;
      hint.textContent = t(peers.length ? 'set.scopePeerObserved' : 'set.scopeNoPeers');
    } catch {
      hint.textContent = t('set.scopeNoPeers');
    } finally {
      find.disabled = false;
    }
  });

  let peers;
  const validate = () => {
    peers = Array.from(list.children, (row) => {
      const pathField = row.querySelector('[name=programPath]');
      const addressField = row.querySelector('[name=address]');
      const peer = readPeer(row);
      pathField.setCustomValidity(/^[a-z]:\\.+\.exe$/i.test(peer.programPath) ? '' : t('set.scopeBadPath'));
      addressField.setCustomValidity(peer.address ? '' : t('set.scopeBadAddress'));
      return peer;
    });
    return form.reportValidity();
  };

  check.addEventListener('click', async () => {
    if (!validate()) return;
    const revision = ++preflightRevision;
    const selection = peers;
    check.disabled = true;
    showResults(t('set.scopePreflightBusy'));
    try {
      const paths = [...new Set(selection.map((peer) => peer.programPath))];
      const [status, files] = await Promise.all([
        svc({ cmd: 'status' }).then(({ data }) => data).catch(() => null),
        Promise.all(paths.map((path) => inspectApp(path).catch(() => null))),
      ]);
      if (revision !== preflightRevision || !form.isConnected) return;
      const unavailable = files.filter((file) => !file?.valid || !file.exists).length;
      showResults(
        t(status?.tunnel ? 'set.scopePreflightTunnel' : status ? 'set.scopePreflightNoTunnel' : 'set.scopePreflightOffline'),
        t(unavailable ? 'set.scopePreflightFilesMissing' : 'set.scopePreflightFiles'),
        t('set.scopePreflightLimits'),
      );
    } finally {
      check.disabled = false;
    }
  });

  const ok = await dialog({
    title: t('set.scopeWhole'),
    lead: t('set.scopeWarning'),
    body: form,
    wide: true,
    actions: [
      { label: t('ob.back'), value: false },
      { label: t(enable ? 'home.whole.enable' : 'set.scopeConfirm'), value: true, kind: 'solid', validate },
    ],
  });
  return ok ? { peers } : null;
}

export function wholePcCanStart(status) {
  return status?.state === 'SETUP' && status.rules?.set === 'off';
}

export async function configureWholePc({ start = false, isOpen = () => true } = {}) {
  if (!store.policy || store.policyPending) return false;
  const enable = start && wholePcCanStart(store.status);
  const wholePc = await editWholePc(store.policy.wholePc, enable);
  if (!wholePc || !isOpen() || !store.policy || store.offline || store.policyPending) return false;
  const closeOnDown = store.policy.mode === 'whole' && Boolean(store.policy.closeOnDown);
  const saved = await savePolicy({ ...store.policy, mode: 'whole', wholePc, closeOnDown }, { confirmed: true });
  if (saved && enable && store.status?.mode === 'whole' && wholePcCanStart(store.status) && !store.policyPending) {
    await command({ cmd: 'setupDone' });
  }
  return saved;
}
