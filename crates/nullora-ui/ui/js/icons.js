import { appIconBytes } from './api.js';

const PATHS = {
  home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  bubble: '<circle cx="12" cy="12" r="8"/><path d="M8.5 9.2a4.2 4.2 0 0 1 3-2"/><circle cx="12.5" cy="13" r="1.6"/>',
  check: '<circle cx="12" cy="12" r="8"/><path d="m8.6 12.3 2.3 2.3 4.6-4.9"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.8h3.8"/><path d="M12 8.5V12l2.6 1.6"/>',
  help: '<circle cx="12" cy="12" r="8"/><path d="M9.8 9.6a2.3 2.3 0 0 1 4.4.9c0 1.6-2.2 1.9-2.2 3.4"/><circle cx="12" cy="16.6" r=".5" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="2.8"/><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5"/><circle cx="12" cy="8.3" r=".5" fill="currentColor"/>',
  pause: '<path d="M9 6.5v11M15 6.5v11"/>',
  play: '<path d="M8 6.2v11.6L17.5 12z"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  unlock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
  down: '<path d="m6 9.5 6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m15.5 15.5 4 4"/>',
  file: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4"/>',
  spark: '<path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z"/><path d="M18.5 15.5c.3 1.6 1 2.3 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5z"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7"/>',
  type: '<path d="M5 7V5.5h14V7M12 5.5v13M9.5 18.5h5"/>',
  ok: '<path class="draw" pathLength="1" d="m7.5 12.5 3 3 6-6.5"/>',
  warn: '<path d="M12 7.5v6"/><circle cx="12" cy="16.8" r=".6" fill="currentColor"/>',
  bad: '<path d="m8.5 8.5 7 7M15.5 8.5l-7 7"/>',
  min: '<path d="M2 6h8"/>',
  max: '<rect x="2" y="2" width="8" height="8" rx="1"/>',
  close: '<path d="m2 2 8 8M10 2l-8 8"/>',
  compact: '<rect x="7" y="4.5" width="10" height="15" rx="2"/>',
  wide: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M9 5.5v13"/>',
  more: '<circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18" cy="12" r="1.2" fill="currentColor"/>',
  spin: '<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 4.5v4h-4"/>',
  shield: '<path d="M12 3.5 5 6.5v5c0 4.3 3 7.4 7 9 4-1.6 7-4.7 7-9v-5z"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.4 2.4 2.4 13.6 0 16M12 4c-2.4 2.4-2.4 13.6 0 16"/>',
};

export function icon(name, cls = '') {
  const vb = ['min', 'max', 'close'].includes(name) ? '0 0 12 12' : '0 0 24 24';
  const sw = ['min', 'max', 'close'].includes(name) ? 1 : 1.6;
  return `<svg class="${cls}" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}

const urls = new Map();

export function iconUrl(path) {
  if (!path || !/\.exe$/i.test(path) || !/[\\/]/.test(path)) return Promise.resolve(null);
  if (!urls.has(path)) {
    urls.set(
      path,
      appIconBytes(path)
        .then((buf) => (buf ? URL.createObjectURL(new Blob([buf], { type: 'image/png' })) : null))
        .catch(() => null),
    );
  }
  return urls.get(path);
}

export const letterOf = (name) => (String(name || '?').trim()[0] || '?').toUpperCase();

export function appIcon(name, path, size = '') {
  const span = document.createElement('span');
  span.className = `app-icon ${size}`;
  span.textContent = letterOf(name);
  span.title = name || '';
  iconUrl(path).then((url) => {
    if (!url) return;
    const img = new Image();
    img.alt = '';
    img.src = url;
    span.textContent = '';
    span.append(img);
  });
  return span;
}

export function imageFor(path) {
  return iconUrl(path).then(
    (url) =>
      url &&
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      }),
  );
}
