// NVIDIA sayfası: ekran kartı bilgisi, oyun başına ekran kartı seçimi (Windows ayarı) ve yenileme hızı
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const koffi = require('koffi');
const store = require('./store');

const run = (file, args) => new Promise((resolve) => execFile(file, args, { windowsHide: true, encoding: 'utf8', timeout: 20000 },
  (err, out) => resolve({ ok: !err, out: out || '' })));

const vendorOf = (name) => (/nvidia|geforce/i.test(name) ? 'nvidia' : /amd|radeon/i.test(name) ? 'amd' : /intel/i.test(name) ? 'intel' : 'other');

// Takılı kartlar; NVIDIA için canlı sıcaklık ve kullanım da eklenir
async function info() {
  const script = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion)';
  const r = await run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script]);
  let cards = [];
  try { cards = [].concat(JSON.parse(r.out.replace(/^[^[{]*/, ''))).map((c) => ({ name: c.Name, driver: c.DriverVersion, vendor: vendorOf(c.Name) })); } catch {}
  const order = { nvidia: 0, amd: 1, intel: 2, other: 3 };
  cards.sort((a, b) => order[a.vendor] - order[b.vendor]);
  if (cards[0]?.vendor === 'nvidia') {
    const smi = await run('nvidia-smi', ['--query-gpu=driver_version,memory.total,temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits']);
    const v = smi.out.trim().split('\n')[0]?.split(',').map((x) => x.trim());
    if (smi.ok && v && v.length >= 4) Object.assign(cards[0], { driver: v[0], memoryGb: +(v[1] / 1024).toFixed(1), temp: +v[2], load: +v[3] });
  }
  return cards;
}
// ---------- Oyun başına ekran kartı (Ayarlar > Ekran > Grafik ile aynı kayıt) ----------
const KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
const HELPER = /launcher|crash|unins|setup|redist|easyanticheat|beservice|installer|prereq|updater|riotclient|leagueclientux/i;

function findExes(game) {
  if (game.exe) return [game.exe];
  const out = [];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3) walk(p, depth + 1); continue; }
      const name = e.name.toLowerCase();
      if (!name.endsWith('.exe')) continue;
      if (game.onlyExe ? name === game.onlyExe : !HELPER.test(name) && name !== 'leagueclient.exe') {
        try { out.push({ p, size: fs.statSync(p).size }); } catch {}
      }
    }
  };
  walk(game.dir, 0);
  // tek exe adı bilinmiyorsa en büyük dosyalar oyunun kendisidir
  return out.sort((a, b) => b.size - a.size).slice(0, game.onlyExe ? 5 : 2).map((x) => x.p);
}

// Kayıttaki tüm tercihler: exe yolu -> veri
async function readPrefs() {
  const script = `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$k = Get-Item 'HKCU:\\Software\\Microsoft\\DirectX\\UserGpuPreferences' -ErrorAction SilentlyContinue
ConvertTo-Json -Compress -InputObject @(if ($k) { $k.GetValueNames() | ForEach-Object { [pscustomobject]@{ name = $_; data = [string]$k.GetValue($_) } } })`;
  const r = await run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script]);
  if (!r.ok) throw new Error('grafik tercihleri okunamadı');
  const list = [].concat(JSON.parse(r.out.replace(/^[^[{]*/, '') || '[]'));
  return new Map(list.map((x) => [x.name.toLowerCase(), x.data]));
}

// Diğer "anahtar=değer;" çiftlerine dokunmadan yalnızca GpuPreference değiştirilir
function withPreference(data, value) {
  const parts = String(data || '').split(';').filter((x) => x && !/^GpuPreference=/i.test(x));
  if (value !== null) parts.push(`GpuPreference=${value}`);
  return parts.length ? parts.join(';') + ';' : '';
}

async function games(list) {
  const prefs = await readPrefs();
  return list.map((g) => {
    const exes = findExes(g);
    return { id: g.id, name: g.name, exes, dedicated: exes.length > 0 && exes.every((e) => /GpuPreference=2;/i.test(prefs.get(e.toLowerCase()) || '')) };
  });
}

const write = (exe, data) => (data ? run('reg', ['add', KEY, '/v', exe, '/t', 'REG_SZ', '/d', data, '/f']) : run('reg', ['delete', KEY, '/v', exe, '/f']));

// on: oyunu NVIDIA kartında çalıştır; kapatınca Cyaturn Desk'ten önceki değere dönülür
const loadBackup = () => new Map((store.get('nvidia').backup || []).map((x) => [x.exe, x.data]));
const saveBackup = (map) => [...map].map(([exe, data]) => ({ exe, data }));

async function setDedicated(list, ids, on) {
  const prefs = await readPrefs();
  const backup = loadBackup();
  let changed = 0;
  for (const g of list.filter((x) => ids.includes(x.id))) {
    for (const exe of findExes(g)) {
      const current = prefs.get(exe.toLowerCase()) ?? null;
      if (on) {
        if (!backup.has(exe)) backup.set(exe, current);
        if ((await write(exe, withPreference(current, 2))).ok) changed++;
      } else if (backup.has(exe)) {
        const old = backup.get(exe);
        if ((await write(exe, old)).ok || old === null) { backup.delete(exe); changed++; }
      } else if (current && (await write(exe, withPreference(current, null))).ok) changed++;
    }
  }
  return { backup: saveBackup(backup), changed };
}

async function restore() {
  const backup = loadBackup();
  for (const [exe, data] of [...backup]) {
    const r = await write(exe, data);
    if (r.ok || data === null) backup.delete(exe);
  }
  return { backup: saveBackup(backup) };
}

// ---------- Yenileme hızı ----------
let api = null;
function native() {
  if (api) return api;
  const user32 = koffi.load('user32.dll');
  api = {
    Devices: user32.func('bool __stdcall EnumDisplayDevicesW(const char16_t *device, uint32 index, _Inout_ void *info, uint32 flags)'),
    Settings: user32.func('bool __stdcall EnumDisplaySettingsExW(const char16_t *device, uint32 mode, _Inout_ void *devmode, uint32 flags)'),
    Change: user32.func('long __stdcall ChangeDisplaySettingsExW(const char16_t *device, void *devmode, intptr_t hwnd, uint32 flags, intptr_t param)'),
  };
  return api;
}
const wide = (b, from, bytes) => b.toString('utf16le', from, from + bytes).split('\0')[0];
function devmode() { const b = Buffer.alloc(220); b.writeUInt16LE(220, 68); return b; }
const mode = (b) => ({ width: b.readUInt32LE(172), height: b.readUInt32LE(176), hz: b.readUInt32LE(184) });

function monitors() {
  const n = native(), out = [];
  for (let i = 0; i < 16; i++) {
    const d = Buffer.alloc(840); d.writeUInt32LE(840, 0);
    if (!n.Devices(null, i, d, 0)) break;
    if (!(d.readUInt32LE(324) & 1)) continue; // masaüstüne bağlı değil
    const device = wide(d, 4, 64), adapter = wide(d, 68, 256);
    const cur = devmode();
    if (!n.Settings(device, 0xffffffff, cur, 0)) continue;
    const now = mode(cur);
    let max = now.hz;
    const res = new Map(); // "genişlik×yükseklik" -> desteklenen hızlar
    for (let m = 0; m < 2000; m++) {
      const b = devmode();
      if (!n.Settings(device, m, b, 0)) break;
      const x = mode(b);
      if (b.readUInt32LE(168) < 24 || x.width < 800) continue; // 32 bit renk, çok küçük modlar atlanır
      if (x.width === now.width && x.height === now.height && x.hz > max) max = x.hz;
      const k = x.width + 'x' + x.height;
      if (!res.has(k)) res.set(k, { width: x.width, height: x.height, hz: [] });
      if (!res.get(k).hz.includes(x.hz)) res.get(k).hz.push(x.hz);
    }
    const modes = [...res.values()].map((r) => ({ ...r, hz: r.hz.sort((a, b) => b - a) })).sort((a, b) => b.width * b.height - a.width * a.height);
    out.push({ device, adapter, ...now, max, modes, primary: !!(d.readUInt32LE(324) & 4), x: cur.readInt32LE(76) });
  }
  // duvar kağıdı seçiciyle aynı sıra: ana ekran önce, diğerleri soldan sağa
  return out.sort((a, b) => b.primary - a.primary || a.x - b.x);
}

let pending = null; // { device, timer }
const SECONDS = 15;

// Kaydetmeden uygular; süre içinde onaylanmazsa kendiliğinden geri döner.
// Yalnızca ekranın kendi listesindeki (desteklenen) çözünürlük ve hızlar kabul edilir
function tryMode(device, width, height, hz, onRevert) {
  if (pending) return { ok: false };
  const m = monitors().find((x) => x.device === device);
  const r = m && m.modes.find((x) => x.width === width && x.height === height);
  if (!r || !r.hz.includes(hz) || (m.width === width && m.height === height && m.hz === hz)) return { ok: false };
  const n = native(), b = devmode();
  n.Settings(device, 0xffffffff, b, 0);
  b.writeUInt32LE(0x400000 | 0x100000 | 0x80000, 72); // hız + genişlik + yükseklik
  b.writeUInt32LE(width, 172); b.writeUInt32LE(height, 176); b.writeUInt32LE(hz, 184);
  if (n.Change(device, b, 0, 2 /* yalnızca sına */, 0) !== 0 || n.Change(device, b, 0, 0, 0) !== 0) return { ok: false };
  pending = { device, mode: b, timer: setTimeout(() => { revert(); onRevert(); }, SECONDS * 1000) };
  return { ok: true, seconds: SECONDS, hz, width, height };
}
function tryRefresh(device, onRevert) {
  const m = monitors().find((x) => x.device === device);
  return m ? tryMode(device, m.width, m.height, m.max, onRevert) : { ok: false };
}

function keep() {
  if (!pending) return false;
  clearTimeout(pending.timer);
  const ok = native().Change(pending.device, pending.mode, 0, 1 /* kayda yaz */, 0) === 0;
  pending = null;
  return ok;
}

// Kayıtlı (eski) ayara döner
function revert() {
  if (!pending) return false;
  clearTimeout(pending.timer);
  native().Change(pending.device, null, 0, 0, 0);
  pending = null;
  return true;
}

module.exports = { info, games, setDedicated, restore, monitors, tryRefresh, tryMode, keep, revert };
