// Local presentation only. Values never enter service policy or generated commands.
export const DOCK_EDGES = Object.freeze(['bottom', 'top', 'left', 'right']);

export const DOCK_DESTINATIONS = Object.freeze(['home','bubbles','connections','check','history','privacy','safety','settings','help','about']);
export function normalizeDockOrder(value) {
  if (!Array.isArray(value) || value.length !== DOCK_DESTINATIONS.length ||
      new Set(value).size !== value.length || !value.every(id => DOCK_DESTINATIONS.includes(id))) {
    return [...DOCK_DESTINATIONS];
  }
  return [...value];
}

export function moveDockItem(order, id, delta) {
  const next = normalizeDockOrder(order);
  const i = next.indexOf(id), j = i + delta;
  if (i < 0 || Math.abs(delta) !== 1 || j < 0 || j >= next.length) return next;
  [next[i],next[j]] = [next[j],next[i]];
  return next;
}
export function normalizeDock(value) {
  return {
    edge: DOCK_EDGES.includes(value?.edge) ? value.edge : 'bottom',
    scale: value?.scale === 'large' ? 'large' : 'standard',
    labels: value?.labels === 'large' ? 'large' : 'standard',
    folded: value?.folded === true,
    order: normalizeDockOrder(value?.order),
  };
}

export function dockGeometry(prefs, width, height) {
  const {edge, folded, scale} = normalizeDock(prefs);
  const side = edge === 'left' || edge === 'right';
  // A genuine edge-mounted rail even in Mini. Tiny viewports use two
  // columns; a narrow portrait window has room for a slim single column.
  // Only below the supported Mini floor does an expanded side rail reflow.
  const tight = width < 670 || height < 420;
  const enough = width >= 288 && height >= (scale === 'large' ? 244 : 230);
  const effective = side && !folded && !enough ? 'bottom' : edge;
  const vertical = effective === 'left' || effective === 'right';
  const tall = height >= (tight ? (scale === 'large' ? 490 : 445) : (scale === 'large' ? 764 : 674));
  return {effective, vertical, twin:vertical && !tall, tight:vertical && tight, fallback:effective !== edge};
}

// Pick the nearest edge in *physical viewport coordinates*. Subtracting the
// window origin matters in embedded WebViews, and zoom must not be applied twice.
export function edgeAt(x, y, rect) {
  if (![x,y,rect?.left,rect?.top,rect?.right,rect?.bottom].every(Number.isFinite)) return null;
  if (rect.right <= rect.left || rect.bottom <= rect.top) return null;
  x = Math.min(rect.right,Math.max(rect.left,x));
  y = Math.min(rect.bottom,Math.max(rect.top,y));
  const distances = [['left',Math.abs(x-rect.left)],['right',Math.abs(rect.right-x)],
                     ['top',Math.abs(y-rect.top)],['bottom',Math.abs(rect.bottom-y)]];
  return distances.reduce((best, item) => item[1] < best[1] ? item : best)[0];
}
