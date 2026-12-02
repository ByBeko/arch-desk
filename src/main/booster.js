// Oyun modu: bellek boşaltma, güç planı, arka plan uygulamalarını kapatma ve gereksiz dosya temizliği
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const koffi = require('koffi');

const run = (file, args) => new Promise((resolve) => execFile(file, args, { windowsHide: true, encoding: 'utf8', maxBuffer: 8e6, timeout: 30000 },
  (err, out) => resolve({ ok: !err, out: out || '' })));

// ---------- Bellek ----------
let api = null;
function native() {
  if (api) return api;
  const kernel32 = koffi.load('kernel32.dll'), psapi = koffi.load('psapi.dll');
  api = {
    EnumProcesses: psapi.func('bool __stdcall EnumProcesses(void *ids, uint32 size, _Out_ uint32 *needed)'),
    EmptyWorkingSet: psapi.func('bool __stdcall EmptyWorkingSet(intptr_t process)'),
    OpenProcess: kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'),
    CloseHandle: kernel32.func('bool __stdcall CloseHandle(intptr_t h)'),
  };
  return api;
}

// Süreçlerin kullanılmayan bellek sayfalarını bırakır; hiçbir uygulama kapanmaz
async function trimMemory(skipPid = 0) {
  const n = native(), before = os.freemem();
  const buf = Buffer.alloc(4 * 4096), needed = [0];
  let count = 0;
  if (n.EnumProcesses(buf, buf.length, needed)) {
    for (let i = 0; i < needed[0] / 4; i++) {
      const pid = buf.readUInt32LE(i * 4);
      if (pid === skipPid) continue; // çalışan oyuna dokunma
      const h = n.OpenProcess(0x0500 /* sorgu + kota */, false, pid);
      if (!h) continue;
      if (n.EmptyWorkingSet(h)) count++;
      n.CloseHandle(h);
    }
  }
  await new Promise((r) => setTimeout(r, 800));
  return { processes: count, freedMb: Math.max(0, Math.round((os.freemem() - before) / 1048576)) };
}

// ---------- Güç planı ----------
const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function highPerformance() {
  const current = GUID.exec((await run('powercfg', ['/getactivescheme'])).out)?.[0];
  if (!current) return { ok: false };
  const r = await run('powercfg', ['/setactive', HIGH]);
  return { ok: r.ok, previous: current.toLowerCase() === HIGH ? null : current };
}
async function restorePlan(guid) {
  return GUID.test(guid || '') ? (await run('powercfg', ['/setactive', guid])).ok : false;
}

// ---------- Arka plan uygulamaları ----------
const PROTECTED = new Set(['system', 'idle', 'registry', 'explorer', 'dwm', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'smss', 'svchost',
  'fontdrvhost', 'sihost', 'taskhostw', 'ctfmon', 'conhost', 'runtimebroker', 'shellexperiencehost', 'startmenuexperiencehost', 'searchhost',
  'textinputhost', 'applicationframehost', 'securityhealthsystray', 'msmpeng', 'electron', 'powershell', 'audiodg', 'memcompression', 'memory compression']);

async function processes() {
  const script = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $s = (Get-Process -Id $PID).SessionId; ' +
    'ConvertTo-Json -Compress -InputObject @(Get-Process | Where-Object { $_.SessionId -eq $s } | Group-Object ProcessName | ForEach-Object { ' +
    '[pscustomobject]@{ name = $_.Name; mb = [math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB); window = [bool]($_.Group | Where-Object { $_.MainWindowHandle -ne 0 }); ' +
    'title = [string]($_.Group | ForEach-Object { try { $_.MainModule.FileVersionInfo.FileDescription } catch {} } | Select-Object -First 1) } })';
  const r = await run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script]);
  let list = [];
  try { list = [].concat(JSON.parse(r.out.replace(/^[^[{]*/, ''))); } catch {}
  return list.filter((p) => p.mb >= 60 && !PROTECTED.has(p.name.toLowerCase())).sort((a, b) => b.mb - a.mb).slice(0, 25);
}

// Nazikçe kapatma isteği gönderir (zorla sonlandırmaz, kaydedilmemiş iş kaybolmaz)
async function closeApps(names) {
  const allowed = new Set((await processes()).map((p) => p.name));
  const chosen = names.filter((n) => allowed.has(n) && /^[^"*?<>|\\/]+$/.test(n));
  for (const n of chosen) await run('taskkill', ['/IM', n + '.exe', '/T']);
  await new Promise((r) => setTimeout(r, 2500));
  const still = new Set((await processes()).map((p) => p.name));
  return { requested: chosen.length, remaining: chosen.filter((n) => still.has(n)) };
}

// ---------- Gereksiz dosyalar ----------
const local = () => process.env.LOCALAPPDATA;
const roaming = () => process.env.APPDATA;
const chromium = (base) => ['Cache', 'Code Cache', 'GPUCache'].map((d) => path.join(base, d));
const JUNK = [
  { id: 'temp', name: 'Geçici dosyalar', dirs: () => [os.tmpdir()] },
  { id: 'wintemp', name: 'Windows geçici dosyaları', dirs: () => [path.join(process.env.SystemRoot || 'C:\\Windows', 'Temp')] },
  { id: 'dumps', name: 'Çökme dökümleri', dirs: () => [path.join(local(), 'CrashDumps')] },
  { id: 'shaders', name: 'Ekran kartı önbellekleri', dirs: () => ['D3DSCache', 'NVIDIA\\DXCache', 'NVIDIA\\GLCache', 'AMD\\DxCache'].map((d) => path.join(local(), d)) },
  { id: 'chrome', name: 'Chrome önbelleği', dirs: () => chromium(path.join(local(), 'Google', 'Chrome', 'User Data', 'Default')) },
  { id: 'edge', name: 'Edge önbelleği', dirs: () => chromium(path.join(local(), 'Microsoft', 'Edge', 'User Data', 'Default')) },
  { id: 'opera', name: 'Opera GX önbelleği', dirs: () => [...chromium(path.join(local(), 'Opera Software', 'Opera GX Stable')), ...chromium(path.join(local(), 'Opera Software', 'Opera GX Stable', 'Default'))] },
  { id: 'discord', name: 'Discord önbelleği', dirs: () => chromium(path.join(roaming(), 'discord')) },
];
const DAY = 86400000;

// Yalnızca bir günden eski dosyalar; bağlantılar (junction/symlink) izlenmez
async function walk(dir, onFile, depth = 0) {
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { if (depth < 8) await walk(p, onFile, depth + 1); continue; }
    try {
      const st = await fs.promises.lstat(p);
      if (st.isFile() && Date.now() - Math.max(st.mtimeMs, st.ctimeMs) > DAY) await onFile(p, st.size);
    } catch {}
  }
}

async function scanJunk() {
  const out = [];
  for (const j of JUNK) {
    let bytes = 0, files = 0;
    const found = j.dirs().filter((d) => fs.existsSync(d));
    if (!found.length) continue;
    for (const d of found) await walk(d, (_p, size) => { bytes += size; files++; });
    out.push({ id: j.id, name: j.name, path: found[0], files, mb: Math.round(bytes / 1048576) });
  }
  return out;
}

async function cleanJunk(ids) {
  let bytes = 0, files = 0;
  for (const j of JUNK.filter((x) => ids.includes(x.id))) {
    for (const d of j.dirs()) await walk(d, async (p, size) => { try { await fs.promises.unlink(p); bytes += size; files++; } catch {} });
  }
  return { files, mb: Math.round(bytes / 1048576) };
}

module.exports = { trimMemory, highPerformance, restorePlan, processes, closeApps, scanJunk, cleanJunk };
