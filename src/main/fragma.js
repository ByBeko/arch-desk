// Fragma (ayrı bir program) için denetim: yalnızca kendi komut satırı arayüzü kullanılır
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

function exe() {
  const places = [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'fragma', 'fragma.exe'),
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, 'fragma.exe'))];
  return places.find((p) => fs.existsSync(p)) || null;
}

// Çıktısı okunacak komutlar (status, list, add, probe)
function read(args, lang, timeout = 20000) {
  const file = exe();
  if (!file) return Promise.resolve({ ok: false, out: '' });
  return new Promise((resolve) => execFile(file, args, { windowsHide: true, encoding: 'utf8', timeout, env: { ...process.env, FRAGMA_LANG: lang } },
    (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout || ''}${stderr || ''}`.replace(/\x1b\[[0-9;]*m/g, '').trim() })));
}

// Durumu değiştiren komutlar: bağımsız çalışır, Cyaturn Desk kapansa da fragma etkilenmez
function act(args, timeout = 120000) {
  const file = exe();
  if (!file) return Promise.resolve(false);
  return new Promise((resolve) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => resolve(false), timeout);
    child.on('error', () => { clearTimeout(timer); resolve(false); });
    child.on('exit', (code) => { clearTimeout(timer); resolve(code === 0); });
    child.unref();
  });
}

// 'on' | 'off' | 'unknown' | 'missing'
async function status() {
  if (!exe()) return 'missing';
  const { out } = await read(['status'], 'en');
  return /\bis ON\b/.test(out) ? 'on' : /\bis OFF\b/.test(out) ? 'off' : 'unknown';
}

// Açarken kullanıcının açılış kaydındaki ayarlar (--port, --dns) korunur
async function startArgs() {
  const value = await new Promise((resolve) => execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'fragma'],
    { windowsHide: true, encoding: 'utf8', timeout: 10000 }, (_err, out) => resolve(out || '')));
  const flags = /fragma\.exe"?\s+start\b([^\r\n]*)/i.exec(value)?.[1] || '';
  return ['start', ...(flags.match(/--port\s+\d{2,5}|--dns\b/g) || []).flatMap((f) => f.split(/\s+/))];
}

async function setEnabled(on) {
  await act(on ? await startArgs() : ['stop']);
  return status();
}

const list = async () => (await read(['list'], 'tr')).out;
const probe = async () => (await read(['probe'], 'tr', 120000)).out || 'Sonuç alınamadı.';

async function add(input) {
  const host = String(input || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(host)) return { ok: false, out: 'Geçerli bir site adı yaz (örnek: ornek.com).' };
  const r = await read(['add', host], 'tr');
  return { ok: r.ok, out: r.out || (r.ok ? `${host} eklendi.` : 'Eklenemedi.') };
}

// Proxy kullanmayan uygulamalar için; fragma yönetici onayı ister
const apps = (on) => act(['apps', on ? 'on' : 'off']);

module.exports = { status, setEnabled, list, add, probe, apps };
