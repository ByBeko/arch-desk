// Müzik sayfası: seçilen hizmet yönetim panelinin içine gömülür. Her hizmetin oturumu ayrı ve kalıcıdır;
// panel kapatılınca gizlenir, müzik çalmaya devam eder. Kopya korumalı (DRM) ses kullanan hizmetler
// uygulama içinde çalamadığı için tarayıcı penceresinde açılır.
const { WebContentsView, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const store = require('./store');

// hosts: uygulama içinde kalmasına izin verilen adresler (hizmet ve oturum açma sayfaları)
const PROVIDERS = {
  youtube: { name: 'YouTube Music', url: 'https://music.youtube.com/', embed: true, partition: 'persist:ytmusic', hosts: ['youtube.com', 'google.com', 'google.com.tr'] },
  soundcloud: { name: 'SoundCloud', url: 'https://soundcloud.com/', embed: true, partition: 'persist:soundcloud', hosts: ['soundcloud.com', 'google.com', 'apple.com', 'facebook.com'] },
  spotify: { name: 'Spotify', url: 'https://open.spotify.com/', embed: false },
  apple: { name: 'Apple Music', url: 'https://music.apple.com/', embed: false },
  deezer: { name: 'Deezer', url: 'https://www.deezer.com/', embed: false },
};

const views = new Map(); // hizmet -> görünüm
let host = null;
let pendingUrl = null; // görünüm henüz yokken istenen arama
let onPageLoad = () => {}; // ekolayzer sayfa her yüklendiğinde yeniden kurulur

const current = () => (PROVIDERS[store.get('music').provider] ? store.get('music').provider : 'youtube');
const list = () => Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, embed: p.embed }));

function internal(provider, url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && provider.hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch { return false; }
}
const external = (url) => { if (/^https?:/i.test(url)) shell.openExternal(url); };

function create(id) {
  const provider = PROVIDERS[id];
  // preload yok: uzak sayfa Cyaturn Desk köprüsüne erişemez
  const view = new WebContentsView({ webPreferences: { partition: provider.partition, contextIsolation: true, nodeIntegration: false, sandbox: true } });
  view.setBackgroundColor('#030303');
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (internal(provider, url)) wc.loadURL(url); else external(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!internal(provider, url)) { e.preventDefault(); external(url); } });
  // Bağlantı ara sıra düşebiliyor: birkaç kez yeniden dene, olmazsa nedenini göster
  let tries = 0;
  const load = (url) => wc.loadURL(url).catch(() => {});
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || !/^https:/.test(url)) return; // -3: iptal edilen yükleme
    if (++tries <= 4) return setTimeout(() => !wc.isDestroyed() && load(url), 1000 * tries);
    tries = 0;
    const html = `<meta charset="utf-8"><body style="background:#030303;color:#eee;font:15px Segoe UI;text-align:center;padding-top:30vh">${provider.name}: ${desc}<br><br><a style="color:#8ab4f8" href="${provider.url}">Yeniden dene / Retry</a></body>`;
    load('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });
  wc.on('did-finish-load', () => {
    setTimeout(() => !wc.isDestroyed() && onPageLoad(wc), 1500);
    const at = tries;
    setTimeout(() => { if (tries === at && !wc.isDestroyed() && !wc.getURL().startsWith('data:')) tries = 0; }, 8000);
  });
  load(id === 'youtube' && pendingUrl ? pendingUrl : provider.url);
  if (id === 'youtube') pendingUrl = null;
  views.set(id, view);
  return view;
}

// Panel kapatılınca yok edilmez, gizlenir (müzik kesilmesin)
function adopt(win, isQuitting) {
  host = win;
  win.on('close', (e) => { if (views.size && !isQuitting()) { e.preventDefault(); win.hide(); } });
  win.webContents.on('did-start-loading', () => views.forEach((v) => v.setVisible(false)));
}

// rect: paneldeki alanın konumu; boşsa (başka sayfa açık) görünümler gizlenir, çalmaya devam eder
function place(win, rect, isQuitting) {
  const id = current();
  const show = !!rect && rect.width > 0 && rect.height > 0 && PROVIDERS[id].embed;
  views.forEach((v, key) => { if (key !== id) v.setVisible(false); });
  if (!views.has(id) && !show) return;
  if (host !== win) { adopt(win, isQuitting); views.forEach((v) => win.contentView.addChildView(v)); }
  let view = views.get(id);
  if (!view) { view = create(id); win.contentView.addChildView(view); }
  if (show) view.setBounds({ x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) });
  view.setVisible(show);
}

function browserExe() {
  const { ProgramFiles: pf, LOCALAPPDATA: local } = process.env;
  const pf86 = process.env['ProgramFiles(x86)'];
  const chrome = path.join('Google', 'Chrome', 'Application', 'chrome.exe');
  const edge = path.join('Microsoft', 'Edge', 'Application', 'msedge.exe');
  return [[pf, chrome], [pf86, chrome], [local, chrome], [pf86, edge], [pf, edge]]
    .filter(([root]) => root)
    .map(([root, exe]) => path.join(root, exe))
    .find((p) => fs.existsSync(p));
}

// Tarayıcıdaki oturumu kullanan ayrı uygulama penceresi
function openInBrowser(id = current()) {
  const { url } = PROVIDERS[id] || PROVIDERS.youtube;
  const exe = browserExe();
  if (!exe) return shell.openExternal(url);
  const child = spawn(exe, [`--app=${url}`], { detached: true, stdio: 'ignore' });
  child.on('error', () => shell.openExternal(url));
  child.unref();
}

// Panelde YouTube Music çalıyorsa şarkının YouTube kimliği (müzik arka planı için)
function youtubeId() {
  const v = views.get('youtube');
  if (!v || v.webContents.isDestroyed()) return null;
  try { return new URL(v.webContents.getURL()).searchParams.get('v'); } catch { return null; }
}

// Masaüstü aramasından gelen şarkı: YouTube Music'te aranır (diğer hizmetler tarayıcıda)
const SEARCH = {
  youtube: 'https://music.youtube.com/search?q=', soundcloud: 'https://soundcloud.com/search?q=', spotify: 'https://open.spotify.com/search/',
  apple: 'https://music.apple.com/search?term=', deezer: 'https://www.deezer.com/search/',
};
function search(query) {
  const id = current(), url = SEARCH[id] + encodeURIComponent(String(query).slice(0, 200));
  if (!PROVIDERS[id].embed) return external(url);
  const v = views.get(id);
  if (v && !v.webContents.isDestroyed()) v.webContents.loadURL(url).catch(() => {});
  else if (id === 'youtube') pendingUrl = url;
  return true;
}

// uygulama içinde çalan müzik sayfaları (ekolayzer için)
const contents = () => [...views.values()].map((v) => v.webContents).filter((wc) => !wc.isDestroyed());

module.exports = { list, current, place, openInBrowser, youtubeId, search, contents, onLoad: (fn) => (onPageLoad = fn) };
