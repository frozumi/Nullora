// Only reviewed, bundled SVG assets from the pinned source in docs/APP_ICONS.md.
// Name/path matching is a visual hint, NEVER verification of an executable.
const SVG_NS = 'http://www.w3.org/2000/svg';
const byExecutable = new Map([
  ['discord.exe', 'discord-icon.svg'],
  ['chrome.exe', 'chrome.svg'],
  ['telegram.exe', 'telegram.svg'],
  ['code.exe', 'visual-studio-code.svg'],
  ['firefox.exe', 'firefox.svg'],
]);
const byDisplayName = new Map([
  ['discord', 'discord-icon.svg'],
  ['google chrome', 'chrome.svg'],
  ['chrome', 'chrome.svg'],
  ['telegram', 'telegram.svg'],
  ['telegram desktop', 'telegram.svg'],
  ['visual studio code', 'visual-studio-code.svg'],
  ['vs code', 'visual-studio-code.svg'],
  ['firefox', 'firefox.svg'],
  ['mozilla firefox', 'firefox.svg'],
]);

const pathKey = (path) => typeof path === 'string' ? path.replaceAll('/', '\\').toLowerCase() : '';

export function appAvatarAsset(name, path) {
  const basename = pathKey(path).split('\\').at(-1);
  // An explicit unmatched executable never inherits an icon from its display name.
  // In the absence of an executable descriptor, allow exact display-name matches.
  if (basename) return byExecutable.get(basename) || null;
  return byDisplayName.get(typeof name === 'string' ? name.trim().toLowerCase() : '') || null;
}

// Distinct full paths can share a basename. Mark rows for wrapping their existing
// path text; no path is inserted into the icon or used to select an asset URL.
export function duplicateAppBasenames(bubbles) {
  const groups = new Map();
  for (const bubble of bubbles) {
    for (const app of bubble.apps) {
      const key = pathKey(app.path);
      if (!key) continue;
      const basename = key.split('\\').at(-1);
      if (!groups.has(basename)) groups.set(basename, new Set());
      groups.get(basename).add(key);
    }
  }
  return (path) => (groups.get(pathKey(path).split('\\').at(-1))?.size || 0) > 1;
}

function svgNode(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function genericAppGlyph() {
  const svg = svgNode('svg', {
    class: 'bubble-app-avatar-generic', viewBox: '0 0 28 28', 'aria-hidden': 'true', focusable: 'false', fill: 'none',
    stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  svg.append(svgNode('rect', { x: '3.5', y: '4.5', width: '21', height: '19', rx: '3.5' }),
    svgNode('path', { d: 'M3.5 10h21M8 7.3h.1m3.3 0h.1M8.5 14.5h11m-11 4h7' }));
  return svg;
}

export function appAvatar(name, path) {
  const span = document.createElement('span');
  span.className = 'bubble-app-avatar';
  span.setAttribute('aria-hidden', 'true');
  const asset = appAvatarAsset(name, path);
  if (!asset) {
    span.append(genericAppGlyph());
    return span;
  }
  // Use SVG as an image, not injected markup. Values are from a fixed allowlist;
  // each SVG's local gradient/mask IDs are encapsulated in its own document.
  const img = document.createElement('img');
  img.className = 'bubble-app-avatar-art';
  img.alt = '';
  img.draggable = false;
  img.addEventListener('error', () => span.replaceChildren(genericAppGlyph()), { once: true });
  img.src = `app-icons/${asset}`;
  span.append(img);
  return span;
}
