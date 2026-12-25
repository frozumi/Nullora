export function createPreview() {
  const params = new URLSearchParams(location.search);
  const policy = {
    // Complete synthetic policy with the actual serialized Policy schema,
    // so export/import previews exercise the same fields as a native backup.
    schemaVersion: 1,
    mode: 'bubble',
    strict: 'strict',
    rulesTimerS: 12,
    okSuccesses: 2,
    pauseDefaultMin: 15,
    portalMin: 2,
    protectedSites: ['claude.ai'],
    cmdRoots: [],
    isolation: 'A',
    leaseS: 3,
    extBlock: true,
    softCloseS: 10,
    closeOnDown: false,
    autostart: true,
    bootRules: true,
    ipv6: 'disable',
    direct: false,
    directApps: [],
    exceptions: [],
    canaryMin: 2,
    publicIntervalS: 30,
    logDays: 30,
    happRetry: false,
    holdMs: 2000,
    bubbles: [
      { id: 'claude', name: 'Claude', enabled: true, preset: 'claude', apps: [{ name: 'Claude', path: 'Claude.exe' }] },
      { id: 'discord', name: 'Discord', enabled: false, preset: 'discord', apps: [{ name: 'Discord', path: 'Discord.exe' }] },
    ],
    bubbleAction: 'freeze',
    autoQuarantineS: 0,
    speed: 'fast',
    ownVds: true,
    privateAddr: 'all',
    interpByPath: false,
    checkTargets: ['https://checkip.amazonaws.com', 'https://api.ipify.org'],
  };
  const status = {
    version: '2.0.0-beta.1',
    mode: policy.mode,
    dryRun: params.get('dry') !== '0',
    state: params.get('state') || 'OK',
    face: 'ok',
    setupReason: params.get('reason'),
    fails: 0,
    busy: null,
    pauseLeftS: null,
    tunnel: params.get('tunnel') === 'none' ? null : params.get('tunnel') === 'wg' ? { alias: 'wg0', description: 'WireGuard Tunnel', luid: 1, index: 58 } : { alias: 'happ-xray', description: 'Happ Tunnel', luid: 1, index: 58 },
    happRunning: true,
    checksEnabled: true,
    canary: null,
    lastFailure: null,
    lastCheck: params.get('check') === 'bad' ? { ok: false, ms: 0, agoS: 2, target: '', viaTunnel: false } : { ok: true, ms: 78, agoS: 3, target: 'https://api.ipify.org', viaTunnel: true },
    rules: { set: params.get('state') === 'SETUP' ? 'off' : 'normal', filters: params.get('state') === 'SETUP' ? 0 : 20, paths: [], reservedApps: { claude: [], discord: [] }, verified: true, coveredApps: { claude: ['Claude.exe'] }, learned: { claude: 4 } },
    bubble: {
      coveredProcesses: [100, 101, 102, 103],
      processes: ['claude.exe', 'claude.exe', 'claude.exe', 'bash.exe', 'python.exe'].map((name, i) => ({
        pid: 100 + i,
        name,
        path: null,
        frozen: false,
        bubble: 'claude',
      })),
      frozen: 0,
    },
    lastLogId: 3,
  };
  window.__mock = status;
  // Browser preview stays synthetic; no update HTTP request or external opener.
  const updateFixture = { status: params.get('updates') || 'unconfigured', checks: 0, opened: [], reply: null, delay: 250, openError: false };
  window.__mockUpdates = updateFixture;
  const log = [
    { id: 1, t: Date.now() - 3600000, level: 'info', code: 'start', text: `Nullora service ${status.version} started` },
    { id: 2, t: Date.now() - 1200000, level: 'warn', code: 'state', text: 'Ok → Down' },
    { id: 3, t: Date.now() - 1190000, level: 'info', code: 'state', text: 'Down → Ok' },
  ];
  const apply = (state) => {
    status.state = state;
    return { pipe: 'preview', data: status };
  };
  return {
    version: status.version,
    async checkForUpdates() {
      updateFixture.checks++;
      await new Promise(resolve => setTimeout(resolve, updateFixture.delay));
      if (updateFixture.reply) return structuredClone(updateFixture.reply);
      const status = updateFixture.status;
      if (status === 'error') throw new Error('preview-error');
      const result = { status, currentVersion: status === 'current' ? '2.0.0' : '2.0.0-beta.1', repository: 'frozumi/Nullora', checkedAt: Date.now() };
      if (['available', 'current', 'ahead'].includes(status)) {
        const version = status === 'available' ? '2.0.1' : status === 'ahead' ? '1.13.1' : '2.0.0';
        Object.assign(result, { tag: 'v' + version, latestVersion: version, publishedAt: '2026-12-24T12:00:00Z',
          name: 'Preview release', notes: 'Synthetic preview only.\nRelease notes are plain text.', notesTruncated: false });
      }
      return result;
    },
    async openUpdateRelease(tag) {
      if (updateFixture.openError) throw new Error('preview-open-error');
      updateFixture.opened.push(tag);
    },
    async svc(req) {
      await new Promise((r) => setTimeout(r, 120));
      if (status.dead) throw new Error('service is not running');
      switch (req.cmd) {
        case 'status':
          return { pipe: 'preview', data: status };
        case 'policyGet':
          return { pipe: 'preview', data: structuredClone(policy) };
        case 'policySet':
          if (req.policy.bubbleAction === 'kill' && policy.bubbleAction !== 'kill' && !req.confirmClose) {
            throw new Error('bubble:close-confirmation-required');
          }
          if (req.policy.mode === 'whole' && policy.mode !== 'whole' && !req.confirm) {
            throw new Error('whole PC protection needs confirmation');
          }
          for (const key of Object.keys(policy)) if (!Object.hasOwn(req.policy, key)) delete policy[key];
          Object.assign(policy, structuredClone(req.policy));
          status.mode = policy.mode;
          return { pipe: 'preview', data: status };
        case 'vpnConnectionHints':
          return {
            pipe: 'preview',
            data: [{ programPath: 'C:\\Program Files\\Happ\\xray.exe', address: '203.0.113.8', port: 443, proto: 'tcp' }],
          };
        case 'log':
          return { pipe: 'preview', data: log.filter((e) => e.id > (req.since || 0)) };
        case 'clearLog':
          log.length = 0;
          status.logClearedAt = ++status.lastLogId;
          return { pipe: 'preview', data: true };
        case 'pause':
          status.pauseLeftS = (req.minutes || 0) * 60 || null;
          return apply('PAUSED');
        case 'resume':
        case 'unlock':
        case 'setupDone':
        case 'protectNow':
          status.pauseLeftS = null;
          status.setupReason = null;
          status.rules = { ...status.rules, set: 'normal', filters: 20 };
          return apply('OK');
        case 'lockdown':
          return apply('LOCKDOWN');
        case 'emergencyRelease':
          if (!req.confirm) throw new Error('emergency:confirmation-required');
          status.rules = { ...status.rules, set: 'off', filters: 0 };
          status.setupReason = 'released';
          status.pauseLeftS = null;
          status.bubble = { processes: [], frozen: 0 };
          apply('SETUP');
          return { pipe: 'preview', data: { dryRun: status.dryRun, closed: status.dryRun ? 0 : 2, closedApps: status.dryRun ? {} : { 'test-app.exe': 2 } } };
        case 'check':
          return { pipe: 'preview', data: status.lastCheck };
        case 'diagnose':
          await new Promise((r) => setTimeout(r, 900));
          return {
            pipe: 'preview',
            data: {
              items: [
                { id: 'service', ok: true, value: status.version, dryRun: true },
                { id: 'rights', ok: null },
                { id: 'tunnel', ok: true, value: 'happ-xray' },
                { id: 'route', ok: true, value: 'https://api.ipify.org' },
                { id: 'internet', ok: true, value: 81 },
                { id: 'happ', ok: true },
                { id: 'rules', ok: true, value: 20, set: 'normal' },
                { id: 'integrity', ok: null },
                status.mode === 'whole'
                  ? { id: 'scope', ok: status.dryRun ? null : true, value: 'whole' }
                  : { id: 'bubbles', ok: true, value: { bubbles: 1, programs: 1, processes: 5 } },
                { id: 'state', ok: true, value: 'OK' },
              ],
            },
          };
        default:
          return { pipe: 'preview', data: status };
      }
    },
    async scan() {
      return {
        windows: { product: 'Windows 11 Pro', version: '24H2', build: 26100 },
        admin: false,
        bfe: 'running',
        service: 'missing',
        reachable: true,
        dryRun: true,
        protection: { state: 'OK', filters: 20, rules: 'normal' },
        adapters: [
          { alias: 'Ethernet', description: 'Realtek PCIe GbE', luid: 1, tunnel: false, virtual_switch: false },
          { alias: 'happ-xray', description: 'Happ Tunnel', luid: 2, tunnel: true, virtual_switch: false },
          { alias: 'vEthernet (WSL)', description: 'Hyper-V Virtual Ethernet Adapter', luid: 3, tunnel: false, virtual_switch: true },
        ],
        vpn: [{ name: 'Happ', exe: 'happ.exe', compat: 'confirmed' }],
        findings: [
          { id: 'windowsOk', level: 'good', detail: null },
          { id: 'bfeOk', level: 'good', detail: null },
          { id: 'serviceDry', level: 'info', detail: null },
          { id: 'tunOk', level: 'good', detail: 'happ-xray' },
          { id: 'virtualSwitch', level: 'info', detail: null },
        ],
        processCount: 214,
      };
    },
    async running() {
      return [
        { name: 'Discord', path: String.raw`C:\Users\me\AppData\Local\Discord\app-1.0\Discord.exe`, exe: 'Discord.exe', instances: 6, children: [], publisher: 'Discord Inc.', kind: 'app' },
        { name: 'Telegram Desktop', path: String.raw`C:\Users\me\AppData\Roaming\Telegram Desktop\Telegram.exe`, exe: 'Telegram.exe', instances: 1, children: [], publisher: 'Telegram FZ-LLC', kind: 'app' },
        { name: 'Windows Explorer', path: String.raw`C:\Windows\explorer.exe`, exe: 'explorer.exe', instances: 1, children: ['cmd.exe'], publisher: 'Microsoft Corporation', kind: 'system' },
        { hidden: 12 },
      ];
    },
    async inspect(path) {
      // Synthetic metadata-only observations. Browser preview never opens files.
      if (typeof path !== 'string' || !/^[a-z]:\\[^\\].*\.exe$/i.test(path) || path.length>260 ||
          path.includes('..') || /[/:*?"<>|%\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffd]/u.test(path.slice(3)) ||
          path.slice(3).split('\\').some(part=>!part||part.startsWith(' ')||/[ .]$/.test(part)||
            /^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])(?:\.|$)/i.test(part)))
        return {status:'unsupported',reason:'pathShape'};
      if (/denied/i.test(path)) return {status:'denied',reason:'permissionDenied'};
      if (/missing/i.test(path)) return {status:'missing',reason:'notFound'};
      if (/unknown/i.test(path)) return {status:'unknown',reason:'metadataUnavailable'};
      return {status:'found',reason:'metadataOnly'};
    },
    // Browser preview cannot make optional font network or filesystem calls.
    // Isolated fixture tests may replace these synthetic results.
    async fontCacheStatus(id) {
      return {id,status:'missing'};
    },
    async downloadFont(id) {
      return {id,status:'unreachable'};
    },
    async fontBytes(id) {
      return {status:'missing',bytes:null};
    },
    async discover(query) {
      const all = [
        { name: 'Discord', path: 'C:\\Users\\me\\AppData\\Local\\Discord\\app-1.0\\Discord.exe', exe: 'Discord.exe', source: 'installed' },
        { name: 'Telegram Desktop', path: 'C:\\Users\\me\\AppData\\Roaming\\Telegram Desktop\\Telegram.exe', exe: 'Telegram.exe', source: 'running' },
        { name: 'Firefox', path: 'C:\\Program Files\\Mozilla Firefox\\firefox.exe', exe: 'firefox.exe', source: 'installed' },
      ];
      const q = query.toLowerCase().trim();
      const items=all.filter(a=>q && q.split(/\s+/).every(word=>a.name.toLowerCase().includes(word)||a.exe.toLowerCase().includes(word)));
      return {status:'ok',items:items.slice(0,40).map(a=>({...a,kind:a.kind||'app',publisher:a.publisher??null})),incomplete:items.length>40,truncated:items.length>40};
    },
  };
}
