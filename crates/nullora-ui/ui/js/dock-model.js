// Local presentation only. Values never enter service policy or generated commands.
export const DOCK_EDGES = Object.freeze(['bottom', 'top', 'left', 'right']);

export function normalizeDock(value) {
  return {
    edge: DOCK_EDGES.includes(value?.edge) ? value.edge : 'bottom',
    scale: value?.scale === 'large' ? 'large' : 'standard',
    labels: value?.labels === 'large' ? 'large' : 'standard',
    folded: value?.folded === true,
  };
}

export function dockGeometry(prefs, width, height) {
  const {edge, folded, scale} = normalizeDock(prefs);
  const side = edge === 'left' || edge === 'right';
  // A short window cannot fit ten legible vertical destinations. Give it a
  // reserved, two-row horizontal shelf instead. Restore the choice on resize.
  // The folded grab tab always fits at the selected edge.
  const enough = width >= 670 && height >= 420;
  const effective = side && !folded && !enough ? 'bottom' : edge;
  const vertical = effective === 'left' || effective === 'right';
  const tall = height >= (scale === 'large' ? 764 : 674);
  return {effective, vertical, twin:vertical && !tall, fallback:effective !== edge};
}

// Pick the nearest edge in *physical viewport coordinates*. Subtracting the
// window origin matters in embedded WebViews, and zoom must not be applied twice.
export function edgeAt(x, y, rect) {
  if (![x,y,rect?.left,rect?.top,rect?.right,rect?.bottom].every(Number.isFinite)) return null;
  if (rect.right <= rect.left || rect.bottom <= rect.top) return null;
  const distances = [['left',Math.abs(x-rect.left)],['right',Math.abs(rect.right-x)],
                     ['top',Math.abs(y-rect.top)],['bottom',Math.abs(rect.bottom-y)]];
  return distances.reduce((best, item) => item[1] < best[1] ? item : best)[0];
}
