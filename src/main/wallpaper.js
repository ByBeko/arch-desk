// Wallpaper Engine entegrasyonu: kütüphaneyi tara, duvar kağıdı uygula, kontrol et
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { pathToFileURL } = require('url');

const WE_APPID = '431960';

function regValue(key, name) {
  try {
    const out = execFileSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true });
    const m = new RegExp(name + '\\s+REG_\\w+\\s+(.+)').exec(out);
    return m ? m[1].trim() : null;
  } catch { return null; }
}

let cache = null;

function locate() {
  const steam = (regValue('HKCU\\Software\\Valve\\Steam', 'SteamPath') || 'C:/Program Files (x86)/Steam').replace(/\//g, '\\');
  let weExe = regValue('HKCU\\Software\\WallpaperEngine', 'installPath');
  const libs = new Set([steam]);
  try {
    const vdf = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(m[1].replace(/\\\\/g, '\\'));
  } catch {}
  if (!weExe || !fs.existsSync(weExe)) {
    for (const lib of libs) {
      const p = path.join(lib, 'steamapps', 'common', 'wallpaper_engine', 'wallpaper64.exe');
      if (fs.existsSync(p)) { weExe = p; break; }
    }
  }
  const uniq = new Map([...libs].map((l) => [path.resolve(l).toLowerCase(), path.resolve(l)]));
  return { steam, libs: [...uniq.values()], weExe: weExe && fs.existsSync(weExe) ? weExe : null };
}

function readProject(dir, source) {
  try {
    const pj = path.join(dir, 'project.json');
    const j = JSON.parse(fs.readFileSync(pj, 'utf8').replace(/^\uFEFF/, ''));
    const prev = j.preview && path.join(dir, j.preview);
    return {
      id: source + ':' + path.basename(dir),
      title: j.title || path.basename(dir),
      type: (j.auraType || j.type || 'unknown').toLowerCase(),
      tags: j.tags || [],
      source,
      project: pj,
      preview: prev && fs.existsSync(prev) ? pathToFileURL(prev).href : null,
      mtime: fs.statSync(pj).mtimeMs,
    };
  } catch { return null; }
}

function scanDir(root, source, out) {
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const p = readProject(path.join(root, e.name), source);
    if (p) out.push(p);
  }
}

// ---------- Kullanıcının kendi duvar kağıtları ----------
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'];
const VIDEO_EXT = ['.mp4', '.webm'];
const EXTENSIONS = [...IMAGE_EXT, ...VIDEO_EXT].map((e) => e.slice(1));
const ownDir = () => path.join(require('electron').app.getPath('userData'), 'wallpapers');

// Dosyayı kopyalayıp Wallpaper Engine projesine dönüştürür (resim: web sayfası, video: video projesi)
async function addOne(src, title) {
  const ext = path.extname(src).toLowerCase();
  const image = IMAGE_EXT.includes(ext);
  if (!image && !VIDEO_EXT.includes(ext)) return null;
  const dir = path.join(ownDir(), Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    const media = 'wallpaper' + ext;
    await fs.promises.copyFile(src, path.join(dir, media));
    let preview = image ? media : null;
    if (!image) {
      try {
        const thumb = await require('electron').nativeImage.createThumbnailFromPath(path.join(dir, media), { width: 480, height: 270 });
        await fs.promises.writeFile(path.join(dir, 'preview.jpg'), thumb.toJPEG(85));
        preview = 'preview.jpg';
      } catch {}
    }
    if (image) {
      await fs.promises.writeFile(path.join(dir, 'index.html'),
        `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#000}img{width:100%;height:100%;object-fit:cover;display:block}</style><img src="${media}">`);
    }
    const project = { title: title || path.basename(src, path.extname(src)), type: image ? 'web' : 'video', file: image ? 'index.html' : media, preview, auraType: image ? 'resim' : 'video', tags: ['Benim'] };
    await fs.promises.writeFile(path.join(dir, 'project.json'), JSON.stringify(project, null, 2));
    return 'own:' + path.basename(dir);
  } catch (e) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    console.error('duvar kağıdı eklenemedi:', e.message);
    return null;
  }
}

async function addOwn(paths) {
  const ids = [];
  for (const p of paths) { const id = await addOne(String(p)); if (id) ids.push(id); }
  cache = null;
  return ids;
}

// Wallpaper Engine öğesinden yalnızca görüntüyü alıp kendi kitaplığımıza ekler
async function importItem(id) {
  const item = list().items.find((i) => i.id === id);
  if (!item || item.source === 'own') return null;
  const dir = path.dirname(item.project);
  const pj = JSON.parse(fs.readFileSync(item.project, 'utf8').replace(/^[^{]*/, ''));
  const type = String(pj.type || '').toLowerCase();
  let added = null, still = false;
  if (type === 'video') added = await addOne(path.join(dir, pj.file), item.title);
  else if (type === 'web') {
    const key = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const dest = path.join(ownDir(), key);
    await fs.promises.cp(dir, dest, { recursive: true });
    await fs.promises.writeFile(path.join(dest, 'project.json'), JSON.stringify({ ...pj, title: item.title, auraType: 'web' }, null, 2));
    added = 'own:' + key;
  } else if (type === 'scene') {
    try {
      const pkg = path.join(dir, 'scene.pkg');
      const found = fs.existsSync(pkg) && require('./scene').mainImage(pkg);
      if (found) {
        const ext = found.ext || '.png';
        const tmp = path.join(require('os').tmpdir(), `aura-sahne-${Date.now()}${ext}`);
        const data = found.buffer || require('electron').nativeImage.createFromBitmap(found.bgra, { width: found.width, height: found.height }).toPNG();
        await fs.promises.writeFile(tmp, data);
        added = await addOne(tmp, item.title);
        await fs.promises.rm(tmp, { force: true });
      }
    } catch (e) { console.error('sahne görseli:', e.message); }
  }
  if (!added && pj.preview) { added = await addOne(path.join(dir, pj.preview), item.title); still = true; }
  cache = null;
  return added ? { id: added, preview: still } : null;
}

// Yalnızca bizim kopyamız geri dönüşüm kutusuna gider; özgün dosyaya dokunulmaz
async function removeOwn(id) {
  const m = /^own:([a-z0-9]+)$/.exec(id || '');
  if (!m) return false;
  await require('electron').shell.trashItem(path.join(ownDir(), m[1]));
  cache = null;
  return true;
}

function list(force = false) {
  if (cache && !force) return cache;
  const loc = locate();
  const items = [];
  try { scanDir(ownDir(), 'own', items); } catch {}
  for (const lib of loc.libs) scanDir(path.join(lib, 'steamapps', 'workshop', 'content', WE_APPID), 'workshop', items);
  if (loc.weExe) {
    const base = path.dirname(loc.weExe);
    scanDir(path.join(base, 'projects', 'myprojects'), 'mine', items);
    scanDir(path.join(base, 'projects', 'defaultprojects'), 'default', items);
  }
  items.sort((a, b) => b.mtime - a.mtime);
  cache = { installed: !!loc.weExe, exe: loc.weExe, items };
  return cache;
}

function control(args) {
  const { exe } = list();
  if (!exe) return false;
  spawn(exe, ['-control', ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return true;
}

// ---------- Wallpaper Engine ayarları (seçili duvar kağıdının özellikleri) ----------
const CONTROLS = ['pause', 'play', 'stop', 'mute', 'unmute', 'hideIcons', 'showIcons', 'nextWallpaper'];
const overrides = new Map(); // "dosya|monitör" -> bu oturumda uygulanan değerler

// baştaki BOM gibi karakterler atlanır
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^[^{]*/, ''));

function weConfig() {
  const { exe } = list();
  if (!exe) return null;
  try {
    const c = readJson(path.join(path.dirname(exe), 'config.json'));
    const users = Object.keys(c).filter((k) => c[k]?.general?.wallpaperconfig);
    const me = require('os').userInfo().username;
    return c[users.includes(me) ? me : users[0]] || null;
  } catch { return null; }
}

// Her monitörde açık olan duvar kağıdı
function selected() {
  const sel = weConfig()?.general.wallpaperconfig.selectedwallpapers || {};
  return Object.entries(sel).map(([key, v]) => {
    const index = Number(key.replace(/\D/g, '')) || 0;
    const project = path.join(path.dirname(v.file), 'project.json');
    return { key, index, file: v.file, project };
  }).sort((a, b) => a.index - b.index);
}

function properties(monitor) {
  const screens = selected();
  const cur = screens.find((s) => s.index === monitor) || screens[0];
  const monitors = screens.map((s) => s.index);
  if (!cur) return { monitors, props: [] };
  let pj;
  try { pj = readJson(cur.project); } catch { return { monitors, monitor: cur.index, title: path.basename(path.dirname(cur.file)), props: [] }; }
  let ui = {};
  try { ui = readJson(path.join(path.dirname(list().exe), 'locale', 'ui_tr-tr.json')); } catch {}
  const loc = pj.general?.localization || {};
  const label = (text) => String(loc['tr-tr']?.[text] ?? ui[text] ?? loc['en-us']?.[text] ?? text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const saved = { ...weConfig()?.wproperties?.[cur.file]?.[cur.key], ...overrides.get(`${cur.file}|${cur.index}`) };
  const props = Object.entries(pj.general?.properties || {})
    .sort((a, b) => (a[1].order ?? a[1].index ?? 0) - (b[1].order ?? b[1].index ?? 0))
    .map(([key, p]) => {
      const type = String(p.type || 'text').toLowerCase();
      if (!['color', 'bool', 'slider', 'combo', 'textinput', 'text', 'group'].includes(type)) return null;
      const text = label(p.text);
      if ((type === 'text' || type === 'group') && (!text || text.length > 80)) return null;
      return {
        key, type, label: text || key, value: key in saved ? saved[key] : p.value,
        min: p.min, max: p.max, step: p.step ?? (p.fraction ? 0.01 : 1),
        options: (p.options || []).map((o) => ({ label: label(o.label), value: o.value })),
      };
    }).filter(Boolean);
  return { monitors, monitor: cur.index, title: pj.title, file: cur.file, props };
}

function setProperty(monitor, key, value) {
  const info = properties(monitor);
  const p = info.props.find((x) => x.key === key);
  const { exe } = list();
  if (!p || !exe) return false;
  let v = value;
  if (p.type === 'bool') v = !!value;
  else if (p.type === 'slider') v = Number(value) || 0;
  else if (p.type === 'combo') { const o = p.options.find((x) => String(x.value) === String(value)); if (!o) return false; v = o.value; }
  else if (p.type === 'color') { if (!/^[\d.]+ [\d.]+ [\d.]+$/.test(value)) return false; v = value; }
  else if (p.type === 'textinput') v = String(value).replace(/~END/g, '');
  else return false;
  const k = `${info.file}|${info.monitor}`;
  overrides.set(k, { ...overrides.get(k), [key]: v });
  // RAW~( )~END biçimi ham komut satırından okunur; tırnaklar kaçırılmamalı
  spawn(exe, ['-control', 'applyProperties', '-properties', `RAW~(${JSON.stringify({ [key]: v })})~END`, '-monitor', String(info.monitor)],
    { argv0: `"${exe}"`, windowsVerbatimArguments: true, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return true;
}

function apply(item, monitor = null) {
  if (!item) return false;
  return control(['openWallpaper', '-file', item.project, ...(monitor === null ? [] : ['-monitor', String(monitor)])]);
}

module.exports = { locate, list, apply, control, addOwn, importItem, removeOwn, EXTENSIONS, CONTROLS, properties, setProperty };
