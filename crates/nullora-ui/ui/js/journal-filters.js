// Journal presentation helpers, operating only on the already-loaded, filtered rows.
const DAY_MS = 24 * 60 * 60 * 1000;
const GROUP_WINDOW_MS = 3 * 60 * 1000;

export function inPeriod(timestamp, period, now = Date.now()) {
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now ||
      !Number.isFinite(new Date(timestamp).getTime())) return false;
  if (period === 'all') return true;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  switch (period) {
    case 'today': return timestamp >= start.getTime();
    case 'yesterday': {
      const end = start.getTime();
      start.setDate(start.getDate() - 1);
      return timestamp >= start.getTime() && timestamp < end;
    }
    case '7d': return timestamp >= now - 7 * DAY_MS;
    case '30d': return timestamp >= now - 30 * DAY_MS;
    default: return false;
  }
}

function vpnSignal(event) {
  return event.code === 'check' || event.code === 'happ' ||
    (event.code === 'tunnel' && event.text.startsWith('tunnel adapter ')) ||
    (event.code === 'state' && /^(?:Ok|Down|Checking|Stale) → (?:Ok|Down|Checking|Stale)$/.test(event.text));
}

function repeatable(event) {
  // Decisions, recovery actions and explicit user-requested checks stay visible individually.
  return !/^(?:command|emergency|policy|start|stop|diagnose|check\.manual)(?:\.|$)/.test(event.code);
}

function related(a, b) {
  if (!repeatable(a) || !repeatable(b)) return false;
  if (vpnSignal(a) && vpnSignal(b)) return true;
  return a.code === b.code && a.text === b.text && a.level === b.level;
}

export function groupJournal(rows) {
  const groups = [];
  for (const row of rows) {
    const group = groups.at(-1);
    const first = group?.[0].event;
    const event = row.event;
    if (first && related(first, event) &&
        first.t >= event.t && first.t - event.t <= GROUP_WINDOW_MS &&
        new Date(first.t).toDateString() === new Date(event.t).toDateString()) {
      group.push(row);
    } else {
      groups.push([row]);
    }
  }
  return groups;
}
