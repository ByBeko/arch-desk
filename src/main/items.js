// Yüklü uygulamalar: listeleme, simge çıkarma, açma
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, shell, dialog } = require('electron');
const store = require('./store');

const APPS_FOLDER = 'shell:AppsFolder\\';
const SKIP_NAME = /uninstall|kaldır|read ?me|documentation|website|license|lisans|release notes|command prompt|\bhelp\b|support center/i;
const SKIP_ID = /^https?:|\.(chm|txt|html?|pdf|url)$/i;

let apps = [];
let readAt = 0;
let pending = null;

// Başlat menüsündeki bütün uygulamalar (masaüstü ve Mağaza uygulamaları)
function scan(force = false) {
  if (pending) return pending;
  if (!force && apps.length && Date.now() - readAt < 60000) return Promise.resolve(apps);
  const script = '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); ConvertTo-Json -InputObject @(Get-StartApps | Select-Object Name, AppID) -Compress';
  pending = new Promise((resolve) => {
    execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 30000 }, (err, stdout) => {
        try {
          const seen = new Set();
          const found = [].concat(JSON.parse(stdout.replace(/^[^[{]*/, '')))
            .filter((a) => a.Name && a.AppID && !SKIP_NAME.test(a.Name) && !SKIP_ID.test(a.AppID))
            .filter((a) => !seen.has(a.Name.toLowerCase()) && seen.add(a.Name.toLowerCase()))
            .map((a) => ({ id: a.AppID, name: a.Name, path: APPS_FOLDER + a.AppID }))
            .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
          if (found.length) { apps = found; readAt = Date.now(); }
        } catch (e) { console.error('uygulama listesi:', err?.message || e.message); }
        pending = null;
        resolve(apps);
      });
  });
  return pending;
}

// Kullanıcının elle ekledikleri + Başlat menüsündekiler
const custom = () => (store.get('apps').custom || []).map((a) => ({ ...a, custom: true }));
const all = () => [...apps, ...custom()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));

async function list(force = false) {
  await scan(force);
  return all();
}

// Kayıtlı kategoriler; dosyası silinmiş öğeler gösterilmez
const categories = () => (store.get('categories') || []).map((c) => ({ ...c, items: (c.items || []).filter((i) => fs.existsSync(i.path)) }));
const categorized = () => categories().flatMap((c) => c.items);

// Yalnızca listede ya da bir kategoride olan öğe açılır
function open(id) {
  const saved = categorized().find((a) => a.id === id);
  if (saved) { shell.openPath(saved.path); return true; }
  const item = all().find((a) => a.id === id);
  if (!item) return false;
  if (item.custom) shell.openPath(item.path);
  else spawn('explorer.exe', [APPS_FOLDER + id], { detached: true, stdio: 'ignore' }).unref();
  return true;
}

// Dosya seçtirip ekler; kısayolların kopyası saklanır, asılları silinse de çalışır
async function addCustom(win) {
  const r = await dialog.showOpenDialog(win, {
    title: 'Uygulama veya dosya ekle', defaultPath: app.getPath('desktop'),
    properties: ['openFile', 'multiSelections', 'dontAddToRecent', 'noResolveLinks'],
    filters: [{ name: 'Uygulama ve kısayollar', extensions: ['exe', 'lnk', 'url', 'bat'] }, { name: 'Tüm dosyalar', extensions: ['*'] }],
  });
  if (r.canceled) return null;
  const items = [...(store.get('apps').custom || [])];
  for (const source of r.filePaths) {
    if (items.some((i) => (i.source || i.path).toLowerCase() === source.toLowerCase())) continue;
    const ext = path.extname(source).toLowerCase();
    const key = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    let target = source;
    if (ext === '.lnk' || ext === '.url') {
      const dir = path.join(app.getPath('userData'), 'shortcuts');
      fs.mkdirSync(dir, { recursive: true });
      target = path.join(dir, key + ext);
      fs.copyFileSync(source, target);
    }
    items.push({ id: 'custom:' + key, name: path.basename(source, path.extname(source)), path: target, source });
  }
  return items;
}

// Simgeler kabuktan toplu istenir
const iconCache = new Map();
let queue = new Map(), timer = null;

function runBatch() {
  const batch = queue;
  queue = new Map(); timer = null;
  const script = path.join(__dirname, '..', 'helpers', 'icons.ps1');
  const proc = execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { windowsHide: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000 }, (err, stdout) => {
      let out = [];
      try { out = [].concat(JSON.parse(stdout.replace(/^[^[{]*/, ''))); } catch { if (err) console.error('simge:', err.message); }
      const found = new Map(out.map((o) => [o.path, o.data]));
      for (const [p, waiting] of batch) {
        const data = found.get(p) || null;
        if (data) iconCache.set(p, data);
        waiting.forEach((resolve) => resolve(data));
      }
    });
  proc.stdin.end(JSON.stringify([...batch.keys()]), 'utf8');
}

function icon(p) {
  if (![...all(), ...categorized()].some((a) => a.path === p)) return Promise.resolve(null);
  if (iconCache.has(p)) return Promise.resolve(iconCache.get(p));
  return new Promise((resolve) => {
    if (!queue.has(p)) queue.set(p, []);
    queue.get(p).push(resolve);
    clearTimeout(timer);
    timer = setTimeout(runBatch, 150);
  });
}

module.exports = { list, categories, open, icon, addCustom };
