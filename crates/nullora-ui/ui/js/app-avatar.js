// Original, local monograms for Bubble rows. No artwork lookup, file access or
// application icon IPC; a monogram is decorative, not a verified app logo.
const SVG_NS = 'http://www.w3.org/2000/svg';
const MARKS = [
  'M5.5 10V8a2.5 2.5 0 0 1 2.5-2.5h2.5M25.5 30.5H28a2.5 2.5 0 0 0 2.5-2.5v-2.5',
  'M9 5.5h9m3 0h6M9 30.5h6m3 0h9',
  'M5.5 10l4.5-4.5m-4.5 9 9-9m7 25 9-9m-4.5 9 4.5-4.5',
  'M5.5 15V10m0 8v8M30.5 10v8m0 3v5',
  'M7 8.5c2-2 4.5-3 7.5-3M21.5 30.5c3 0 5.5-1 7.5-3',
  'M6.5 10l4-4 4 4M21.5 26l4 4 4-4',
];

export function avatarSpec(name, duplicateIndex = 0) {
  const words = (typeof name === 'string' ? name.slice(0, 160) : '')
    .normalize('NFKC').replace(/\.exe$/i, '').match(/[\p{L}\p{N}]+/gu) || [];
  const letters = words.length > 1
    ? Array.from(words[0]).slice(0, 1).concat(Array.from(words[1]).slice(0, 1))
    : Array.from(words[0] || '').slice(0, 2);
  const initials = Array.from(letters.join('').toUpperCase()).slice(0, 2).join('') || '?';
  let hash = 0;
  for (const c of words.join(' ').toLowerCase()) hash = (Math.imul(hash, 31) + c.codePointAt(0)) >>> 0;
  const offset = Number.isSafeInteger(duplicateIndex) && duplicateIndex >= 0 ? duplicateIndex % MARKS.length : 0;
  return { initials, variant: (hash + offset) % MARKS.length };
}

const pathKey = (path) => typeof path === 'string' ? path.replaceAll('/', '\\').toLowerCase() : '';

// Duplicate executable names need distinguishable rows. The caller only uses
// an ordinal and styles the existing visible path; full path keys never enter SVG.
export function duplicateAvatarVariants(bubbles) {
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
  const variants = new Map();
  for (const paths of groups.values()) {
    if (paths.size < 2) continue;
    [...paths].sort().forEach((key, index) => variants.set(key, index));
  }
  return (path) => variants.get(pathKey(path));
}

function svgNode(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export function appAvatar(name, duplicateIndex) {
  const { initials, variant } = avatarSpec(name, duplicateIndex);
  const svg = svgNode('svg', {
    class: 'bubble-app-avatar', viewBox: '0 0 36 36', 'aria-hidden': 'true', focusable: 'false',
  });
  svg.append(svgNode('rect', {
    class: 'bubble-app-avatar-tile', x: '0.75', y: '0.75', width: '34.5', height: '34.5', rx: '9',
  }), svgNode('path', {
    class: 'bubble-app-avatar-mark', d: MARKS[variant], fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }));
  const text = svgNode('text', {
    class: 'bubble-app-avatar-initials', x: '18', y: '18.5', 'text-anchor': 'middle', 'dominant-baseline': 'central',
    'font-size': Array.from(initials).length === 1 ? '17' : '14',
  });
  text.textContent = initials;
  svg.append(text);
  return svg;
}
