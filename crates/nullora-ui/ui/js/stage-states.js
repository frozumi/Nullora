const SCENE = {
  active: { face: 'ok', tone: 'calm', gate: 1, frost: 0, open: 0, lock: 0, dry: 0, dim: 0, sweep: 0, crack: 0, invite: 0 },
  compat: { face: 'ok', tone: 'calm', gate: 1, frost: 0, open: 0, lock: 0, dry: 0, dim: 0.12, sweep: 0, crack: 0, invite: 0 },
  partial: { face: 'warn', tone: 'warn', gate: 0.6, frost: 0, open: 0, lock: 0, dry: 0, dim: 0.35, sweep: 0, crack: 0, invite: 0 },
  checking: { face: 'checking', tone: 'calm', gate: 0.7, frost: 0, open: 0, lock: 0, dry: 0, dim: 0, sweep: 1, crack: 0, invite: 0 },
  down: { face: 'down', tone: 'warn', gate: 0, frost: 1, open: 0, lock: 0, dry: 0, dim: 0.2, sweep: 0, crack: 0, invite: 0 },
  recovering: { face: 'checking', tone: 'warn', gate: 0.55, frost: 0.45, open: 0, lock: 0, dry: 0, dim: 0.1, sweep: 1, crack: 0, invite: 0 },
  paused: { face: 'paused', tone: 'ghost', gate: 0.3, frost: 0, open: 1, lock: 0, dry: 0, dim: 0.3, sweep: 0, crack: 0, invite: 0 },
  lockdown: { face: 'lockdown', tone: 'alarm', gate: 0, frost: 0.55, open: 0, lock: 1, dry: 0, dim: 0.15, sweep: 0, crack: 0, invite: 0 },
  breach: { face: 'breach', tone: 'alarm', gate: 0, frost: 0, open: 0, lock: 0, dry: 0, dim: 0, sweep: 0, crack: 1, invite: 0 },
  dry: { face: 'off', tone: 'ghost', gate: 0.5, frost: 0, open: 0, lock: 0, dry: 1, dim: 0.2, sweep: 0, crack: 0, invite: 0 },
  setup: { face: 'warn', tone: 'ghost', gate: 0, frost: 0, open: 0.4, lock: 0, dry: 0, dim: 0.55, sweep: 0, crack: 0, invite: 1 },
  released: { face: 'off', tone: 'warn', gate: 0, frost: 0, open: 1, lock: 0, dry: 0, dim: 0.5, sweep: 0, crack: 0, invite: 0 },
  error: { face: 'warn', tone: 'alarm', gate: 0, frost: 0, open: 0.5, lock: 0, dry: 0, dim: 0.5, sweep: 0, crack: 0.4, invite: 0 },
  unknown: { face: 'warn', tone: 'ghost', gate: 0, frost: 0, open: 0.2, lock: 0, dry: 0, dim: 0.7, sweep: 0, crack: 0, invite: 0 },
  diagnosing: { face: 'checking', tone: 'calm', gate: 0.8, frost: 0, open: 0, lock: 0, dry: 0, dim: 0, sweep: 1, crack: 0, invite: 0 },
};

export const VERDICT_IDS = Object.keys(SCENE);

export function sceneFor(id) {
  return SCENE[id] || SCENE.unknown;
}
