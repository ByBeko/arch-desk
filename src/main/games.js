// Oyun kitaplığı: Steam, Epic, Riot, Roblox ve elle eklenenler; çalışan oyunu algılama
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const koffi = require('koffi');
const { shell, dialog } = require('electron');
const store = require('./store');

const NOT_GAMES = new Set(['431960' /* Wallpaper Engine */, '228980' /* ortak bileşenler */]);
const HELPER_EXE = /launcher|crash|unins|setup|redist|easyanticheat|beservice|installer|leagueclient|riotclient|prereq|updater/i;

const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };

function steamGames(steam, libs) {
  const out = [];
  for (const lib of libs) {
    const apps = path.join(lib, 'steamapps');
    for (const f of dirs(apps)) {
      if (!/^appmanifest_\d+\.acf$/.test(f.name)) continue;
      const t = readText(path.join(apps, f.name));
      const field = (k) => new RegExp(`"${k}"\\s+"([^"]*)"`).exec(t)?.[1];
      const id = field('appid'), name = field('name'), folder = field('installdir');
      if (!id || !name || !folder || NOT_GAMES.has(id)) continue;
      const art = path.join(steam, 'appcache', 'librarycache', id);
      const found = {};
      const walk = (d, depth) => dirs(d).forEach((e) => {
        if (e.isDirectory()) { if (depth < 2) walk(path.join(d, e.name), depth + 1); } else found[e.name] = path.join(d, e.name);
      });
      walk(art, 0);
      const cover = found['library_600x900.jpg'] || found['library_header.jpg'] || found['header.jpg'];
      out.push({ id: 'steam:' + id, name, source: 'Steam', dir: path.join(apps, 'common', folder), launch: `steam://rungameid/${id}`, cover: cover ? pathToFileURL(cover).href : null });
    }
  }
  return out;
}

function epicGames() {
  const root = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  return dirs(root).filter((f) => f.name.endsWith('.item')).map((f) => {
    try {
      const j = JSON.parse(readText(path.join(root, f.name)));
      return { id: 'epic:' + j.AppName, name: j.DisplayName, source: 'Epic', dir: j.InstallLocation, launch: `com.epicgames.launcher://apps/${j.AppName}?action=launch&silent=true` };
    } catch { return null; }
  }).filter(Boolean);
}

// Riot ve Roblox: kurulum klasöründen bulunur, Başlat menüsü kısayoluyla açılır
function otherGames(startApps) {
  const out = [];
  const add = (key, name, source, dir, match, onlyExe) => {
    if (!fs.existsSync(dir)) return;
    const app = startApps.find((a) => match.test(a.name));
    if (app) out.push({ id: key, name, source, dir, appId: app.id, iconPath: app.path, onlyExe });
  };
  add('riot:lol', 'League of Legends', 'Riot', 'C:\\Riot Games\\League of Legends', /^league of legends/i);
  add('riot:tft', 'Teamfight Tactics', 'Riot', 'C:\\Riot Games\\Teamfight Tactics', /^teamfight tactics/i);
  add('riot:valorant', 'VALORANT', 'Riot', 'C:\\Riot Games\\VALORANT', /^valorant/i);
  add('roblox', 'Roblox', 'Roblox', path.join(process.env.LOCALAPPDATA, 'Roblox', 'Versions'), /^roblox player/i, 'robloxplayerbeta.exe');
  return out;
}

let cache = [];
function list(locate, startApps) {
  const { steam, libs } = locate();
  const custom = (store.get('games').custom || []).map((g) => ({ ...g, source: 'Elle', dir: path.dirname(g.exe), onlyExe: path.basename(g.exe).toLowerCase() }));
  const seen = new Set();
  cache = [...steamGames(steam, libs), ...epicGames(), ...otherGames(startApps), ...custom]
    .filter((g) => !seen.has(g.id) && seen.add(g.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  return cache;
}

function launch(id) {
  const g = cache.find((x) => x.id === id);
  if (!g) return false;
  if (g.exe) shell.openPath(g.exe);
  else if (g.appId) spawn('explorer.exe', ['shell:AppsFolder\\' + g.appId], { detached: true, stdio: 'ignore' }).unref();
  else shell.openExternal(g.launch);
  return true;
}

async function addCustom(win) {
  const r = await dialog.showOpenDialog(win, { title: 'Oyun ekle', properties: ['openFile'], filters: [{ name: 'Oyun (exe)', extensions: ['exe'] }] });
  if (r.canceled) return null;
  const exe = r.filePaths[0];
  const custom = (store.get('games').custom || []).filter((g) => g.exe.toLowerCase() !== exe.toLowerCase());
  return [...custom, { id: 'custom:' + Date.now().toString(36), name: path.basename(exe, '.exe'), exe }];
}

// ---------- Çalışan oyun algılama ----------
let api = null;
function native() {
  if (api) return api;
  const kernel32 = koffi.load('kernel32.dll'), psapi = koffi.load('psapi.dll');
  api = {
    EnumProcesses: psapi.func('bool __stdcall EnumProcesses(void *ids, uint32 size, _Out_ uint32 *needed)'),
    OpenProcess: kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'),
    CloseHandle: kernel32.func('bool __stdcall CloseHandle(intptr_t h)'),
    ImageName: kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, void *name, _Inout_ uint32 *size)'),
    SetPriorityClass: kernel32.func('bool __stdcall SetPriorityClass(intptr_t h, uint32 cls)'),
  };
  return api;
}

// verilen süreç bu oyunun mu (aynı oyunun birden çok süreci olabilir)
function belongs(pid, game) {
  if (!pid || !game.dir) return false;
  const n = native();
  const h = n.OpenProcess(0x1000, false, pid);
  if (!h) return false;
  const name = Buffer.alloc(2048), size = [1024];
  const ok = n.ImageName(h, 0, name, size);
  n.CloseHandle(h);
  if (!ok) return false;
  const exe = name.toString('utf16le', 0, size[0] * 2).toLowerCase();
  const base = exe.slice(exe.lastIndexOf('\\') + 1);
  return exe.startsWith(game.dir.toLowerCase().replace(/\//g, '\\') + '\\') && (game.onlyExe ? base === game.onlyExe : !HELPER_EXE.test(base));
}

// { game, pid } ya da null. windows verilirse yalnızca penceresi olan süreçler oyun sayılır
function running(windows = null) {
  if (!cache.length) return null;
  const n = native();
  const ids = Buffer.alloc(4 * 4096), needed = [0], name = Buffer.alloc(2048);
  if (!n.EnumProcesses(ids, ids.length, needed)) return null;
  const targets = cache.filter((g) => g.dir).map((g) => ({ g, prefix: g.dir.toLowerCase().replace(/\//g, '\\') + '\\' }));
  for (let i = 0; i < needed[0] / 4; i++) {
    const pid = ids.readUInt32LE(i * 4);
    if (windows && !windows.has(pid)) continue;
    const h = n.OpenProcess(0x1000 /* sınırlı sorgu */, false, pid);
    if (!h) continue;
    const size = [1024];
    const ok = n.ImageName(h, 0, name, size);
    n.CloseHandle(h);
    if (!ok) continue;
    const exe = name.toString('utf16le', 0, size[0] * 2).toLowerCase();
    const base = exe.slice(exe.lastIndexOf('\\') + 1);
    const hit = targets.find((t) => exe.startsWith(t.prefix) && (t.g.onlyExe ? base === t.g.onlyExe : !HELPER_EXE.test(base)));
    if (hit) return { game: hit.g, pid };
  }
  return null;
}

function raisePriority(pid) {
  const n = native();
  const h = n.OpenProcess(0x0200 /* bilgi ayarla */, false, pid);
  if (!h) return false;
  const ok = n.SetPriorityClass(h, 0x80 /* yüksek */);
  n.CloseHandle(h);
  return ok;
}

module.exports = { list, launch, addCustom, running, belongs, raisePriority };
