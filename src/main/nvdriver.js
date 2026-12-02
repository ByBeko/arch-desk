// Oyun başına NVIDIA 3D ayarları: native/bin/nvhelper.exe üzerinden sürücü profilleri
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const store = require('./store');

const HELPER = path.join(__dirname, '..', '..', 'native', 'bin', 'nvhelper.exe');

// Kimlikler ve değerler NVIDIA'nın NvApiDriverSettings.h dosyasındandır
const SETTINGS = [
  { key: 'power', id: 274197361, label: 'Güç yönetimi', options: [['5', 'Dengeli güç'], ['0', 'Uyarlanabilir'], ['1', 'En yüksek performans']] },
  { key: 'latency', id: 8102046, label: 'Düşük gecikme (önceden hazırlanan kare)', options: [['0', 'Uygulama belirlesin'], ['1', 'Açık (1 kare)']] },
  { key: 'vsync', id: 11041231, label: 'Dikey eşitleme', options: [['1620202130', 'Uygulama belirlesin'], ['138504007', 'Kapalı'], ['1199655232', 'Açık'], ['411601032', 'Hızlı (Fast Sync)']] },
  { key: 'texture', id: 13510289, label: 'Doku filtreleme kalitesi', options: [['4294967286', 'Yüksek kalite'], ['0', 'Kalite'], ['10', 'Performans'], ['20', 'Yüksek performans']] },
  { key: 'fps', id: 277041154, label: 'En yüksek kare hızı', options: [['0', 'Sınırsız'], ['60', '60 FPS'], ['120', '120 FPS'], ['144', '144 FPS'], ['165', '165 FPS'], ['200', '200 FPS'], ['240', '240 FPS']] },
  { key: 'threads', id: 549528094, label: 'İş parçacığı iyileştirmesi (OpenGL)', options: [['0', 'Otomatik'], ['1', 'Açık'], ['2', 'Kapalı']] },
  // DLSS geçersiz kılma ayarları yeni sürücü ister
  { key: 'dlss', id: 283385345, minDriver: 566, label: 'DLSS modelini geçersiz kıl', options: [['0', 'Kapalı'], ['1', 'Açık']] },
  { key: 'dlssPreset', id: 283385331, minDriver: 566, label: 'DLSS ön ayarı', options: [['0', 'Oyun belirlesin'], ['16777215', 'En yenisi']] },
  { key: 'dlssMode', id: 279951208, minDriver: 566, label: 'DLSS kalite modu', options: [['3', 'Oyun belirlesin'], ['4', 'DLAA'], ['2', 'Kalite'], ['1', 'Dengeli'], ['0', 'Performans'], ['5', 'Ultra performans']] },
];
const PRESETS = {
  performance: { power: '1', latency: '1', vsync: '138504007', texture: '20' },
  quality: { power: '5', latency: 'default', vsync: 'default', texture: '4294967286' },
};

const available = () => fs.existsSync(HELPER) && fs.existsSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvapi64.dll'));

function call(args) {
  return new Promise((resolve) => execFile(HELPER, args, { windowsHide: true, encoding: 'utf8', timeout: 30000 }, (err, out) => {
    try { resolve(JSON.parse(out)); } catch { resolve({ ok: false, error: err?.message || 'yanıt yok' }); }
  }));
}

// Bir oyunun şu anki değerleri: anahtar -> seçili değer ('default' = sürücü varsayılanı)
async function read(exe) {
  const r = await call(['get', exe, ...SETTINGS.map((s) => String(s.id))]);
  if (!r.ok) return null;
  const values = {};
  for (const s of SETTINGS) {
    const x = r.settings.find((y) => y.id === s.id);
    values[s.key] = x && x.user ? String(x.value) : 'default';
  }
  return { profile: r.profile, values };
}

const loadBackup = () => new Map((store.get('nvidia').driver || []).map((b) => [b.exe.toLowerCase(), { ...b, previous: { ...b.previous } }]));
const saveBackup = (map) => [...map.values()];

// changes: { anahtar: değer | 'default' }. İlk yazmadan önce eski değerler yedeklenir
async function apply(exes, changes) {
  const wanted = SETTINGS.filter((s) => {
    const v = changes[s.key];
    return v === 'default' || s.options.some(([o]) => o === v);
  });
  const backup = loadBackup();
  let done = 0;
  const unsupported = new Set();
  let error = null;
  for (const exe of exes) {
    if (!wanted.length) break;
    const before = await call(['get', exe, ...wanted.map((s) => String(s.id))]);
    if (!before.ok) { error = before.error; continue; }
    const key = exe.toLowerCase();
    const entry = backup.get(key) || { exe, created: false, previous: {} };
    for (const s of wanted) {
      if (s.id in entry.previous) continue;
      const x = before.settings.find((y) => y.id === s.id);
      entry.previous[s.id] = x && x.user ? String(x.value) : 'default';
    }
    // yalnızca varsayılana dönülecek ve profil yoksa yazacak bir şey yok
    if (!before.exists && wanted.every((s) => changes[s.key] === 'default')) continue;
    const r = await call(['set', exe, ...wanted.map((s) => `${s.id}:${changes[s.key]}`)]);
    if (!r.ok) { error = r.error; continue; }
    entry.created = entry.created || r.created;
    backup.set(key, entry);
    r.settings.filter((x) => !x.ok).forEach((x) => unsupported.add(SETTINGS.find((s) => s.id === x.id)?.label));
    done++;
  }
  return { done, error, unsupported: [...unsupported], backup: saveBackup(backup) };
}

async function restore() {
  const backup = loadBackup();
  let failed = 0;
  for (const [key, entry] of [...backup]) {
    const args = Object.entries(entry.previous).map(([id, v]) => `${id}:${v}`);
    const r = args.length ? await call(['set', entry.exe, ...args]) : { ok: true };
    if (r.ok && entry.created) await call(['remove', entry.exe]);
    if (r.ok) backup.delete(key); else failed++;
  }
  return { failed, backup: saveBackup(backup) };
}

// driver: kurulu sürücü sürümü; desteklemeyen ayarlar gösterilmez
const driverVersion = () => new Promise((resolve) => execFile('nvidia-smi', ['--query-gpu=driver_version', '--format=csv,noheader'], { windowsHide: true, encoding: 'utf8', timeout: 10000 }, (_e, out) => resolve(parseFloat(out) || 0)));
async function describe() {
  const driver = await driverVersion();
  const usable = SETTINGS.filter((s) => !s.minDriver || driver >= s.minDriver);
  return { available: available(), driver, dlssNeeds: driver && driver < 566 ? 566 : null, settings: usable.map(({ key, label, options }) => ({ key, label, options })), presets: PRESETS };
}

module.exports = { describe, read, apply, restore, available };
