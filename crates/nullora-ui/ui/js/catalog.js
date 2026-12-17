export const GROUPS = ['ai', 'chat', 'web', 'torrent', 'crypto', 'dev', 'games'];

export const PRESETS = [
  { id: 'claude', group: 'ai', name: 'Claude', exes: ['Claude.exe'], aliases: ['клод', 'claude code', 'anthropic', 'антропик'] },
  { id: 'chatgpt', group: 'ai', name: 'ChatGPT', exes: ['ChatGPT.exe', 'codex.exe'], aliases: ['чатгпт', 'чат гпт', 'гпт', 'openai', 'опенаи', 'codex', 'кодекс'] },
  { id: 'antigravity', group: 'ai', name: 'Antigravity', exes: ['Antigravity.exe', 'Antigravity IDE.exe'], aliases: ['антигравити', 'google ide', 'gemini'] },
  { id: 'cursor', group: 'ai', name: 'Cursor', exes: ['Cursor.exe'], aliases: ['курсор'] },
  { id: 'perplexity', group: 'ai', name: 'Perplexity', exes: ['Perplexity.exe'], aliases: ['перплексити'] },
  { id: 'lmstudio', group: 'ai', name: 'LM Studio', exes: ['LM Studio.exe'], aliases: ['лм студио', 'local llm'] },
  { id: 'discord', group: 'chat', name: 'Discord', exes: ['Discord.exe'], aliases: ['дискорд', 'дс', 'диск'] },
  { id: 'telegram', group: 'chat', name: 'Telegram', exes: ['Telegram.exe', 'AyuGram.exe', 'Kotatogram.exe'], aliases: ['телеграм', 'телеграмм', 'телега', 'тг', 'tg'] },
  { id: 'whatsapp', group: 'chat', name: 'WhatsApp', exes: ['WhatsApp.exe', 'WhatsApp.Root.exe'], aliases: ['ватсап', 'вотсап', 'вацап'] },
  { id: 'slack', group: 'chat', name: 'Slack', exes: ['slack.exe'], aliases: ['слак', 'слэк'] },
  { id: 'signal', group: 'chat', name: 'Signal', exes: ['Signal.exe'], aliases: ['сигнал'] },
  { id: 'firefox', group: 'web', name: 'Firefox', exes: ['firefox.exe'], aliases: ['фаерфокс', 'файрфокс', 'мозилла', 'youtube', 'ютуб'] },
  { id: 'chrome', group: 'web', name: 'Google Chrome', exes: ['chrome.exe'], aliases: ['хром', 'гугл хром', 'youtube', 'ютуб'] },
  { id: 'brave', group: 'web', name: 'Brave', exes: ['brave.exe'], aliases: ['брейв', 'youtube', 'ютуб'] },
  { id: 'edge', group: 'web', name: 'Microsoft Edge', exes: ['msedge.exe'], aliases: ['эдж', 'едж', 'youtube', 'ютуб'] },
  { id: 'opera', group: 'web', name: 'Opera', exes: ['opera.exe'], aliases: ['опера'] },
  { id: 'qbittorrent', group: 'torrent', name: 'qBittorrent', exes: ['qbittorrent.exe'], aliases: ['торрент', 'кубиторрент', 'кьюбиторрент'] },
  { id: 'transmission', group: 'torrent', name: 'Transmission', exes: ['transmission-qt.exe', 'transmission-daemon.exe'], aliases: ['торрент', 'трансмишн'] },
  { id: 'utorrent', group: 'torrent', name: 'µTorrent / BitTorrent', exes: ['uTorrent.exe', 'BitTorrent.exe'], aliases: ['торрент', 'утоирент', 'юторрент', 'utorrent'] },
  { id: 'exodus', group: 'crypto', name: 'Exodus', exes: ['Exodus.exe'], aliases: ['эксодус', 'кошелёк', 'кошелек', 'крипта'] },
  { id: 'electrum', group: 'crypto', name: 'Electrum', exes: ['electrum.exe'], aliases: ['электрум', 'биткоин', 'кошелёк', 'кошелек'] },
  { id: 'ledger', group: 'crypto', name: 'Ledger Live', exes: ['Ledger Live.exe'], aliases: ['леджер', 'кошелёк', 'кошелек'] },
  { id: 'trezor', group: 'crypto', name: 'Trezor Suite', exes: ['Trezor Suite.exe'], aliases: ['трезор', 'кошелёк', 'кошелек'] },
  { id: 'bitcoin', group: 'crypto', name: 'Bitcoin Core', exes: ['bitcoin-qt.exe', 'bitcoind.exe'], aliases: ['биткоин', 'биток', 'btc'] },
  { id: 'monero', group: 'crypto', name: 'Monero GUI', exes: ['monero-wallet-gui.exe', 'monerod.exe'], aliases: ['монеро', 'xmr'] },
  { id: 'atomic', group: 'crypto', name: 'Atomic Wallet', exes: ['Atomic Wallet.exe'], aliases: ['атомик', 'кошелёк', 'кошелек'] },
  { id: 'vscode', group: 'dev', name: 'Visual Studio Code', exes: ['Code.exe'], aliases: ['вс код', 'vs code', 'вскод', 'код'] },
  { id: 'windsurf', group: 'dev', name: 'Windsurf', exes: ['Windsurf.exe'], aliases: ['виндсерф'] },
  { id: 'steam', group: 'games', name: 'Steam', exes: ['steam.exe', 'steamwebhelper.exe'], aliases: ['стим'] },
  { id: 'epic', group: 'games', name: 'Epic Games', exes: ['EpicGamesLauncher.exe'], aliases: ['эпик', 'epic games'] },
];

const EN = 'qwertyuiop[]asdfghjkl;\'zxcvbnm,.`';
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

export function swapLayout(text) {
  return [...text]
    .map((c) => {
      const i = RU.indexOf(c);
      if (i >= 0) return EN[i];
      const j = EN.indexOf(c);
      return j >= 0 ? RU[j] : c;
    })
    .join('');
}

function hits(preset, q) {
  const words = [preset.name, preset.id, ...preset.aliases, ...preset.exes].map(normalize);
  return words.some((w) => w.startsWith(q) || w.split(/[\s.\-/]+/).some((part) => part.startsWith(q)));
}

export function matchPresets(query) {
  const q = normalize(query);
  if (q.length < 2) return [];
  const alt = normalize(swapLayout(q));
  return PRESETS.filter((p) => hits(p, q) || hits(p, alt));
}

export const presetById = (id) => PRESETS.find((p) => p.id === id);

export function exeNames(text) {
  const found = String(text || '').match(/[\w.\- ()]{1,60}?\.exe\b/gi) || [];
  const clean = found
    .map((n) => n.trim().replace(/^[\s"'`(]+/, ''))
    .map((n) => n.split(/[\\/]/).pop())
    .filter((n) => /^[\w][\w.\- ()]*\.exe$/i.test(n));
  const seen = new Set();
  return clean.filter((n) => {
    const k = n.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function slug(name, taken) {
  const map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
  const base =
    normalize(name)
      .replace(/[а-я]/g, (c) => map[c] ?? '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'bubble';
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}
