const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, globalShortcut, session, desktopCapturer, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

// Veriler AppData yerine kullanıcı klasöründe: paketli uygulamalardan başlatıldığında AppData yalıtılır
// ve Wallpaper Engine eklenen duvar kağıtlarını göremez
// Aura Desk / Arch Desk'ten gelenlerin ayarları ilk açılışta yeni klasöre taşınır (taşınamazsa kopyalanır)
const DATA_DIR = path.join(os.homedir(), '.cyaturn-desk');
const OLD_NAMES = ['.arch-desk', '.aura-desk'];
const OLD_DATA_DIR = OLD_NAMES.map((n) => path.join(os.homedir(), n)).find((p) => fs.existsSync(p)) || null;
const QUIT_ONLY = process.argv.includes('--quit');
// "--quit" yalnızca çalışan örneği kapatır; taşınmamış kurulumda eski klasördeki örneğe ulaşır
const QUIT_OLD = QUIT_ONLY && !fs.existsSync(DATA_DIR) && !!OLD_DATA_DIR;
if (QUIT_OLD) app.setPath('userData', fs.realpathSync(OLD_DATA_DIR));
else if (!fs.existsSync(DATA_DIR) && OLD_DATA_DIR) {
  const real = fs.realpathSync(OLD_DATA_DIR);
  try {
    fs.renameSync(real, DATA_DIR);
    // eski yolları kaydetmiş kısayollar ve Wallpaper Engine çalışmaya devam etsin
    for (const n of OLD_NAMES) {
      const p = path.join(os.homedir(), n);
      try { if (fs.lstatSync(p, { throwIfNoEntry: false })) fs.rmSync(p, { force: true }); } catch {}
      try { fs.symlinkSync(DATA_DIR, p, 'junction'); } catch {}
    }
  } catch {
    try { fs.cpSync(real, DATA_DIR, { recursive: true, filter: (p) => !/[\\/](tap|Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache)$/.test(p) }); }
    catch (e) { console.error('ayarlar taşınamadı', e); }
  }
  // ayarlardaki eski klasör yolları yeniye çevrilir
  try {
    const f = path.join(DATA_DIR, 'settings.json');
    if (fs.existsSync(f)) fs.writeFileSync(f, OLD_NAMES.reduce((t, n) => t.split(n).join('.cyaturn-desk'), fs.readFileSync(f, 'utf8')));
  } catch {}
}
if (!QUIT_OLD) app.setPath('userData', DATA_DIR);

// "electron . --quit" çalışan örneği düzgünce kapatır
if (!app.requestSingleInstanceLock() || process.argv.includes('--quit')) { app.quit(); return; }

const store = require('./store');
const media = require('./media');
const clip = require('./clip');
const wallpaper = require('./wallpaper');
const items = require('./items');
const taskbar = require('./taskbar');
const engine = require('./engine');
const booster = require('./booster');
const games = require('./games');
const gamemode = require('./gamemode');
const speedup = require('./speedup');
const fps = require('./fps');
const fragma = require('./fragma');
const gpu = require('./gpu');
const nvdriver = require('./nvdriver');
const music = require('./music');
const musicbg = require('./musicbg');
const sysctl = require('./sysctl');
const phone = require('./phone');
const eq = require('./eq');
const system = require('./system');
const color = require('./color');
const gameopt = require('./gameopt');
const driverupdate = require('./driverupdate');
let win32 = null;
try { win32 = require('./win32'); } catch (e) { console.error('win32 köprüsü yüklenemedi:', e.message); }

const R = (p) => path.join(__dirname, '..', 'renderer', p);
const PRELOAD = path.join(__dirname, 'preload.js');

let infoWin, infoWidth = 200;
let desktopWin, taskbarWin, flyoutWin, pickerWin, panelWin, islandWin, launchWin, tray;

const alive = (w) => w && !w.isDestroyed();
const broadcast = (ch, data) => BrowserWindow.getAllWindows().forEach((w) => !w.isDestroyed() && w.webContents.send(ch, data));
const primary = () => screen.getPrimaryDisplay();
const keepOpen = (w) => w.on('close', (e) => { if (!app.isQuitting) e.preventDefault(); });

// ---------------- Güvenlik ----------------
// İstekler yalnızca Cyaturn Desk'in kendi sayfalarından kabul edilir
const OWN_PAGES = decodeURIComponent(pathToFileURL(path.join(__dirname, '..', 'renderer') + path.sep).href).toLowerCase();
const trusted = (e) => {
  try { return decodeURIComponent(e.senderFrame.url).toLowerCase().startsWith(OWN_PAGES); } catch { return false; }
};
for (const method of ['handle', 'on']) {
  const register = ipcMain[method].bind(ipcMain);
  ipcMain[method] = (channel, fn) => register(channel, (e, ...args) => {
    if (!trusted(e)) return console.warn('reddedilen istek:', channel);
    return fn(e, ...args);
  });
}
// pencereler başka adrese gidemez ve yeni pencere açamaz
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// ---------------- Masaüstü widget katmanı ----------------
let widgetRects = [];
let desktopIgnoring = true;
let desktopCovered = false;

// Masaüstü görünmüyorsa (üstü kapalı ya da widget'lar gizli) çizim ve ölçümler durur
function checkCovered() {
  if (!alive(desktopWin)) return;
  // oyun açıkken (pencereli olsa da) masaüstündeki video, sözler, görselleştirici ve animasyonlar durur: FPS'e dokunmasın
  const covered = !desktopWin.isVisible() || !!gamemode.info() || (!!win32 && win32.isDesktopCovered(win32.hwndOf(desktopWin)));
  desktopCovered = covered;
  desktopWin.webContents.send('desktop:covered', covered); // sayfa geç yüklenirse de duysun
  engine.setCovered(covered);
}

function createDesktop() {
  desktopWin = new BrowserWindow({
    ...primary().workArea, type: 'toolbar', frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    skipTaskbar: true, hasShadow: false, show: false, backgroundColor: '#00000000', title: 'Cyaturn Desk',
    webPreferences: { preload: PRELOAD, backgroundThrottling: false },
  });
  desktopWin.setIgnoreMouseEvents(true);
  desktopWin.loadFile(R('desktop.html'));
  // arka plan videosu sessizdir; masaüstü sayfası Windows medya oturumuna ses vermesin
  desktopWin.webContents.setAudioMuted(true);
  desktopWin.once('ready-to-show', () => {
    if (store.get('showWidgets')) desktopWin.showInactive();
    win32 && win32.pinToBottom(desktopWin);
    desktopWin.setBounds(primary().workArea);
  });
  desktopWin.on('focus', () => { if (win32) { win32.sendToBottom(desktopWin); engine.sink(win32); } });
  keepOpen(desktopWin);
}

// Fare yalnızca widget üstündeyken yakalanır; sürükle-bırak da böylece çalışır
function hitTest() {
  if (desktopCovered || !alive(desktopWin) || !desktopWin.isVisible()) return;
  const p = screen.getCursorScreenPoint(), b = desktopWin.getBounds();
  const x = p.x - b.x, y = p.y - b.y;
  const over = widgetRects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (over === desktopIgnoring) { desktopIgnoring = !over; desktopWin.setIgnoreMouseEvents(desktopIgnoring); }
}

// ---------------- Çalışma alanları (sanal masaüstleri) ----------------
let lastDesktops = '';
const desktops = () => (win32 ? win32.virtualDesktops() : { count: 1, current: 0 });
function pollDesktops() {
  const d = desktops(), key = `${d.count}:${d.current}`;
  if (key !== lastDesktops) { lastDesktops = key; broadcast('desktops', d); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let switching = false;
async function switchDesktop(target) {
  if (!win32 || switching || !Number.isInteger(target) || target < 0 || target > 19) return;
  switching = true;
  try {
    const { count, current } = desktops();
    if (target >= count) {
      // Eksik masaüstlerini oluştur (her yeni masaüstüne otomatik geçilir)
      for (let i = count; i <= target; i++) { win32.sendKeys('win', 'ctrl', 'd'); await sleep(160); }
    } else {
      const key = target > current ? 'right' : 'left';
      for (let i = 0; i < Math.abs(target - current); i++) { win32.sendKeys('win', 'ctrl', key); await sleep(90); }
    }
  } finally { switching = false; }
}
// ---------------- Görev çubuğu müzik widget'ı ----------------
function taskbarBounds() {
  const s = store.get('taskbarMusic');
  const d = primary();
  let tb = null;
  if (win32) {
    const r = win32.taskbarRect();
    if (r && r.height > 0 && r.height < d.bounds.height / 2) tb = screen.screenToDipRect(null, r);
  }
  if (!tb) {
    const h = 48;
    tb = { x: d.bounds.x, y: d.bounds.y + d.bounds.height - h, width: d.bounds.width, height: h };
  }
  const w = s.width || 300;
  const x = s.position === 'right' ? tb.x + tb.width - w - s.offset : s.position === 'center' ? tb.x + Math.round((tb.width - w) / 2) + s.offset : tb.x + s.offset;
  return { x: Math.round(x), y: Math.round(tb.y), width: w, height: Math.round(tb.height) };
}

function createTaskbar() {
  taskbarWin = new BrowserWindow({
    ...taskbarBounds(), type: 'toolbar', frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: PRELOAD },
  });
  taskbarWin.setAlwaysOnTop(true, 'screen-saver');
  taskbarWin.loadFile(R('taskbar.html'));
  keepOpen(taskbarWin);
}

// Tam ekran uygulamada çubukları gizle, aksi halde üstte tut
function updateOverlays() {
  const s = store.all();
  const own = [taskbarWin, infoWin, islandWin, launchWin, desktopWin, flyoutWin, pickerWin, panelWin, clipWin].filter(alive).map((w) => (win32 ? win32.hwndOf(w) : 0));
  const full = win32 ? win32.isForegroundFullscreen(own) : false;
  const apply = (w, want) => {
    if (!alive(w)) return;
    if (want) {
      if (!w.isVisible()) w.showInactive();
      win32 && win32.bringTopmost(w);
    } else if (w.isVisible()) w.hide();
  };
  apply(taskbarWin, s.taskbarMusic.enabled && !full && (!s.taskbarMusic.hideWhenIdle || media.state.hasSession));
  apply(infoWin, s.taskbarInfo.enabled && !full);
  apply(islandWin, s.island.enabled && !full && !gamemode.info()); // oyunun üstündeki pencere FPS düşürür

}

// ---------------- Dinamik ada (ekranın üst ortası) ----------------
let islandSize = { width: 210, height: 38 };
function islandBounds() {
  const b = primary().bounds;
  return { x: Math.round(b.x + (b.width - islandSize.width) / 2), y: b.y + 6, ...islandSize };
}
function createIsland() {
  islandWin = new BrowserWindow({
    ...islandBounds(), type: 'toolbar', frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000', webPreferences: { preload: PRELOAD },
  });
  islandWin.setAlwaysOnTop(true, 'screen-saver');
  islandWin.loadFile(R('island.html'));
  keepOpen(islandWin);
}

// Adada kısa bildirim (zamanlayıcı bitti, dosya geldi, pil...)
function islandNotify(n) {
  if (!store.get('island').enabled || !alive(islandWin) || !n) return;
  islandWin.webContents.send('island:notify', { title: String(n.title || '').slice(0, 80), body: String(n.body || '').slice(0, 140), icon: String(n.icon || 'bell').slice(0, 20) });
}

// ---------------- Launchpad (tüm uygulamalar, tam ekran) ----------------
function openLaunchpad() {
  if (alive(launchWin)) { launchWin.close(); return; }
  const b = primary().bounds;
  launchWin = new BrowserWindow({
    ...b, frame: false, resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true, show: false,
    backgroundMaterial: 'acrylic', backgroundColor: '#00000000', title: 'Launchpad', webPreferences: { preload: PRELOAD },
  });
  launchWin.setAlwaysOnTop(true, 'screen-saver');
  launchWin.loadFile(R('launchpad.html'));
  launchWin.once('ready-to-show', () => { launchWin.show(); launchWin.focus(); });
  launchWin.on('blur', () => alive(launchWin) && !launchWin.webContents.isDevToolsOpened() && launchWin.close());
}

// ---------------- Görev çubuğu bilgi widget'ı ----------------
function infoBounds() {
  const d = primary();
  let tb = null;
  if (win32) {
    const r = win32.taskbarRect();
    if (r && r.height > 0 && r.height < d.bounds.height / 2) tb = screen.screenToDipRect(null, r);
  }
  if (!tb) tb = { x: d.bounds.x, y: d.bounds.y + d.bounds.height - 48, width: d.bounds.width, height: 48 };
  const x = tb.x + tb.width - infoWidth - store.get('taskbarInfo').offset;
  return { x: Math.round(Math.max(tb.x, x)), y: Math.round(tb.y), width: infoWidth, height: Math.round(tb.height) };
}
function createInfo() {
  infoWin = new BrowserWindow({
    ...infoBounds(), type: 'toolbar', frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000', webPreferences: { preload: PRELOAD },
  });
  infoWin.setAlwaysOnTop(true, 'screen-saver');
  infoWin.loadFile(R('taskinfo.html'));
  keepOpen(infoWin);
}

// ---------------- Fluent medya / ses açılır penceresi ----------------
let flyoutTimer = null;
function createFlyout() {
  flyoutWin = new BrowserWindow({
    width: 380, height: 150, type: 'toolbar', frame: false, resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true,
    focusable: false, show: false, backgroundMaterial: 'acrylic', backgroundColor: '#00000000', roundedCorners: true,
    webPreferences: { preload: PRELOAD },
  });
  flyoutWin.setAlwaysOnTop(true, 'screen-saver');
  flyoutWin.loadFile(R('flyout.html'));
  keepOpen(flyoutWin);
}

let flyoutHeight = 180;
function placeFlyout() {
  if (!alive(flyoutWin)) return;
  const wa = primary().workArea;
  const width = 400, height = Math.max(120, Math.min(flyoutHeight, wa.height - 28));
  flyoutWin.setBounds({ x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + wa.height - height - 14), width, height });
}

function showFlyout(kind = 'media') {
  if (!flyoutWin) return;
  media.send('mixer on');
  if (!flyoutWin.isVisible()) { placeFlyout(); flyoutWin.showInactive(); }
  flyoutWin.webContents.send('flyout:show', kind);
  win32 && win32.bringTopmost(flyoutWin);
  armFlyoutHide();
}
function armFlyoutHide() {
  clearTimeout(flyoutTimer);
  flyoutTimer = setTimeout(() => {
    // imleç pencerenin üstündeyse açık tut (mouseleave her zaman gelmeyebiliyor)
    if (alive(flyoutWin) && flyoutWin.isVisible()) {
      const p = screen.getCursorScreenPoint(), b = flyoutWin.getBounds();
      if (p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height) return armFlyoutHide();
    }
    media.send('mixer off');
    alive(flyoutWin) && flyoutWin.hide();
  }, 4000);
}

// ---------------- Duvar kağıdı seçici & yönetim paneli ----------------
let choosingWallpaper = false;
async function addWallpapers(win, paths) {
  if (!paths) {
    choosingWallpaper = true; // dosya penceresi açıkken seçici kapanmasın
    try {
      const r = await dialog.showOpenDialog(win, { title: 'Duvar kağıdı ekle', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Resim ve video', extensions: wallpaper.EXTENSIONS }] });
      paths = r.canceled ? [] : r.filePaths;
    } finally { choosingWallpaper = false; }
  }
  const ids = await wallpaper.addOwn(paths);
  if (ids.length) broadcast('wallpaper:changed');
  return { added: ids.length, skipped: paths.length - ids.length };
}

function openPicker() {
  if (alive(pickerWin)) { pickerWin.show(); pickerWin.focus(); return; }
  const wa = primary().workArea;
  const w = Math.min(1080, wa.width - 80), h = Math.min(700, wa.height - 80);
  pickerWin = new BrowserWindow({
    width: w, height: h, x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + (wa.height - h) / 2),
    frame: false, skipTaskbar: false, backgroundMaterial: 'acrylic', backgroundColor: '#00000000', title: 'Duvar Kağıtları',
    show: false, webPreferences: { preload: PRELOAD },
  });
  pickerWin.loadFile(R('picker.html'));
  pickerWin.once('ready-to-show', () => pickerWin.show());
  pickerWin.on('blur', () => { if (alive(pickerWin) && !choosingWallpaper && !pickerWin.webContents.isDevToolsOpened()) pickerWin.close(); });
}

// Görev çubuğundan açılan küçük pano listesi
let clipWin = null, clipClosedAt = 0;
function openClipPopup() {
  // açıkken düğmeye tekrar basılırsa odak kaybıyla kapanır, hemen yeniden açılmaz
  if (alive(clipWin) || Date.now() - clipClosedAt < 300) return;
  const wa = primary().workArea, w = 360, h = Math.min(440, wa.height - 24);
  const x = Math.min(Math.max(wa.x + 8, screen.getCursorScreenPoint().x - w / 2), wa.x + wa.width - w - 8);
  clipWin = new BrowserWindow({
    width: w, height: h, x: Math.round(x), y: Math.round(wa.y + wa.height - h - 8), type: 'toolbar', frame: false, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false, backgroundMaterial: 'acrylic', backgroundColor: '#00000000', roundedCorners: true,
    webPreferences: { preload: PRELOAD },
  });
  clipWin.loadFile(R('clippop.html'));
  clipWin.once('ready-to-show', () => { clipWin.show(); clipWin.focus(); });
  clipWin.on('blur', () => { if (alive(clipWin)) clipWin.close(); });
  clipWin.on('close', () => (clipClosedAt = Date.now()));
}

const openMusic = () => openPanel('music');
function openPanel(page) {
  if (alive(panelWin)) {
    if (panelWin.isMinimized()) panelWin.restore();
    panelWin.show(); panelWin.moveTop(); panelWin.focus();
    if (page) panelWin.webContents.send('panel:page', page);
    return;
  }
  const wa = primary().workArea;
  panelWin = new BrowserWindow({
    width: Math.min(1040, wa.width - 40), height: Math.min(760, wa.height - 40), minWidth: 760, minHeight: 520,
    frame: false, backgroundMaterial: 'mica', backgroundColor: '#00000000', title: 'Cyaturn Desk', icon: trayIcon(),
    show: false, webPreferences: { preload: PRELOAD },
  });
  panelWin.loadFile(R('panel.html'), page ? { hash: page } : undefined);
  panelWin.once('ready-to-show', () => panelWin.show());
}

// ---------------- Duvar kağıdı işlemleri ----------------
function wallpaperPool() {
  const { items: all } = wallpaper.list();
  const ws = store.get('wallpaper');
  const fav = all.filter((i) => ws.favorites.includes(i.id));
  return ws.rotateFavoritesOnly && fav.length ? fav : all;
}
// monitor: null = tüm monitörler
async function applyWallpaper(id, monitor = null) {
  const item = wallpaper.list().items.find((i) => i.id === id);
  if (!item) return false;
  if (monitor !== null && !(Number.isInteger(monitor) && monitor >= 0)) return false;
  // kendi öğelerimiz (ve Wallpaper Engine yoksa her şey) bizim motorla gösterilir
  const mine = item.source === 'own' || !wallpaper.list().installed;
  if (mine) {
    if (!(await engine.apply(item, win32, monitor))) return false;
    engine.closeWallpaperEngine(wallpaper.control, monitor);
  } else {
    engine.hide(monitor);
    wallpaper.apply(item, monitor);
  }
  const entry = { id, engine: mine ? 'aura' : 'we' };
  const perMonitor = {};
  engine.displays().forEach((_d, i) => { if (monitor === null || monitor === i) perMonitor[i] = entry; });
  const patch = { perMonitor };
  if (monitor === null || monitor === 0) Object.assign(patch, { current: id, engine: entry.engine });
  store.set({ wallpaper: patch });
  broadcast('wallpaper:current', id);
  return true;
}
function stepWallpaper(dir) {
  const pool = wallpaperPool();
  if (!pool.length) return;
  if (dir === 'random') {
    const others = pool.filter((i) => i.id !== store.get('wallpaper').current);
    const from = others.length ? others : pool;
    return applyWallpaper(from[Math.floor(Math.random() * from.length)].id);
  }
  const idx = pool.findIndex((i) => i.id === store.get('wallpaper').current);
  const next = pool[(idx + (dir === 'prev' ? -1 : 1) + pool.length) % pool.length];
  applyWallpaper(next.id);
}
let rotateTimer = null, rotateEvery = null;
function setupRotation() {
  const m = store.get('wallpaper').rotateMinutes;
  if (m === rotateEvery) return;
  rotateEvery = m;
  clearInterval(rotateTimer);
  if (m > 0) rotateTimer = setInterval(() => stepWallpaper('random'), m * 60000);
}

// ---------------- Sistem bilgisi ----------------
let lastCpu = null;
function cpuSnapshot() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const k in c.times) total += c.times[k]; idle += c.times.idle; }
  return { idle, total };
}
function pollSystem() {
  const s = store.all();
  const info = s.taskbarInfo.enabled ? s.taskbarInfo.items : [];
  const widgets = s.showWidgets && !desktopCovered ? s.widgets : {};
  const gpu = system.gpu(info.includes('gpu') || !!widgets.gpu || !!widgets.gauges);
  // kimse görmüyorsa ölçüm yapılmaz
  if (desktopCovered && !info.length && lastCpu) return;
  const now = cpuSnapshot();
  let cpu = 0;
  if (lastCpu) { const dt = now.total - lastCpu.total; cpu = dt > 0 ? Math.round(100 * (1 - (now.idle - lastCpu.idle) / dt)) : 0; }
  lastCpu = now;
  const ram = Math.round(100 * (1 - os.freemem() / os.totalmem()));
  const data = { uptime: Math.round(os.uptime()), cpu, ram, ramUsedGb: +((os.totalmem() - os.freemem()) / 1073741824).toFixed(1), ramTotalGb: +(os.totalmem() / 1073741824).toFixed(1), gpu };
  if (info.includes('net') || widgets.network) data.net = system.net();
  if (info.includes('disk')) data.diskFree = system.disks().find((d) => d.name === 'C:')?.freeGb;
  broadcast('sys', data);
}

// ---------------- Ayar uygulama ----------------
let appliedTaskbar = '';
function applySettings(s, prev = {}) {
  const tbKey = JSON.stringify(s.taskbar);
  if (tbKey !== appliedTaskbar) {
    appliedTaskbar = tbKey;
    taskbar.apply(s.taskbar.mode, s.taskbar.color);
    win32 && win32.setTaskbarOpacity(s.taskbar.mode === 'own' ? s.taskbar.opacity : 100);
  }
  if (alive(taskbarWin)) taskbarWin.setBounds(taskbarBounds());
  if (alive(infoWin)) infoWin.setBounds(infoBounds());
  updateOverlays();
  if (alive(desktopWin)) {
    if (s.showWidgets && !desktopWin.isVisible()) { desktopWin.showInactive(); win32 && win32.sendToBottom(desktopWin); }
    if (!s.showWidgets && desktopWin.isVisible()) desktopWin.hide();
  }
  setupRotation();
  color.apply(s.color);
  clip.setEnabled(!!s.clipboard.enabled);
  if (!prev.flyout || prev.flyout.volumeKeys !== s.flyout.volumeKeys) registerShortcuts(s);
  if (prev.autostart !== undefined && prev.autostart !== s.autostart) app.setLoginItemSettings({ openAtLogin: !!s.autostart, path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] });
  rebuildTray();
}

function registerShortcuts(s) {
  globalShortcut.unregisterAll();
  const reg = (acc, fn) => { try { globalShortcut.register(acc, fn); } catch {} };
  // Ses tuşları bilerek kaydedilmez: kaydedilince Electron gömülü YouTube Music'i Windows medya
  // oturumuna bildirmez ve görev çubuğu "çalan yok" der. Ses penceresi ses değişimini izleyerek açılır.
}

function setSettings(patch) {
  const prev = JSON.parse(JSON.stringify(store.all()));
  const s = store.set(patch);
  applySettings(s, prev);
  broadcast('settings', s);
  return s;
}

// ---------------- Tepsi simgesi ----------------
const ICON = path.join(__dirname, '..', '..', 'assets', 'icon.ico');
let iconCache = null;
function trayIcon() { return iconCache || (iconCache = nativeImage.createFromPath(ICON)); }

function rebuildTray() {
  if (!tray) { tray = new Tray(trayIcon()); tray.setToolTip('Cyaturn Desk'); tray.on('click', () => openPanel()); }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Yönetim paneli\tCtrl+Alt+P', click: () => openPanel() },
    { label: 'Müzik\tCtrl+Alt+M', click: openMusic },
    { label: 'Pano geçmişi\tCtrl+Alt+V', click: () => openPanel('clipboard') },
    { label: 'Launchpad (Ctrl+Alt+A)', click: openLaunchpad },
    { type: 'separator' },
    { label: 'Duvar kağıdı seç…\tCtrl+Alt+W', click: openPicker },
    { label: 'Sonraki duvar kağıdı\tCtrl+Alt+→', click: () => stepWallpaper('next') },
    { label: 'Rastgele duvar kağıdı\tCtrl+Alt+R', click: () => stepWallpaper('random') },
    { type: 'separator' },
    { label: 'Yeniden yükle', click: () => BrowserWindow.getAllWindows().forEach((w) => w.reload()) },
    { label: 'Çıkış', click: () => app.quit() },
  ]));
}

// ---------------- IPC ----------------
function setupIpc() {
  ipcMain.handle('settings:get', () => store.all());
  ipcMain.handle('settings:set', (_e, patch) => setSettings(patch));
  ipcMain.handle('media:get', () => ({ state: media.state, thumb: media.thumb }));
  ipcMain.on('media:cmd', (_e, cmd) => media.send(cmd));
  ipcMain.on('flyout:show', (_e, kind) => showFlyout(kind));
  // yalnızca bu listedeki sayfalar açılır
  const LINKS = {
    fragma: 'https://github.com/vam0laa/fragma', 'wallpaper-engine': 'https://store.steampowered.com/app/431960/',
    lively: 'https://www.rocksdanister.com/lively/', nvidia: 'https://www.nvidia.com/Download/index.aspx',
    amd: 'https://www.amd.com/en/support/download/drivers.html', intel: 'https://www.intel.com/content/www/us/en/support/detect.html',
  };
  ipcMain.on('link:open', (_e, key) => LINKS[key] && shell.openExternal(LINKS[key]));
  ipcMain.handle('system:disks', () => system.disks());
  ipcMain.handle('system:uptime', () => system.uptime());
  ipcMain.handle('photo:choose', (e) => system.chooseFolder(BrowserWindow.fromWebContents(e.sender)));
  ipcMain.handle('photo:list', (_e, folder) => system.photos(folder));
  // yalnızca web adresi açılır
  ipcMain.on('link:url', (_e, address) => {
    try { const u = new URL(/^https?:\/\//i.test(address) ? address : 'https://' + address); if (/^https?:$/.test(u.protocol)) shell.openExternal(u.href); } catch {}
  });
  ipcMain.on('taskinfo:width', (e, w) => { if (alive(infoWin) && e.sender === infoWin.webContents && w > 0 && w < 1400) { infoWidth = Math.ceil(w); infoWin.setBounds(infoBounds()); } });
  // sürücü güncellemesi
  ipcMain.handle('driver:check', (_e, force) => driverupdate.check(!!force));
  ipcMain.on('driver:open', () => driverupdate.page() && shell.openExternal(driverupdate.page()));
  // renk filtreleri
  ipcMain.handle('color:presets', () => color.PRESETS);
  // oyun grafik düzeyleri: oyun kapalıyken yazılır
  const libraryGame = async (id) => (await gameList()).find((g) => g.id === id);
  const gameOpen = (id) => new Promise((resolve) => {
    const name = gameopt.processName(id);
    if (!name) return resolve(false);
    require('child_process').execFile('tasklist', ['/NH', '/FO', 'CSV'], { windowsHide: true, encoding: 'utf8' }, (_e, out) =>
      resolve(new RegExp(`"(${name === 'Roblox' ? 'RobloxPlayerBeta' : name})\\.exe"`, 'i').test(out || '')));
  });
  ipcMain.handle('gameopt:list', async () => gameopt.list(await gameList()));
  ipcMain.handle('gameopt:apply', async (_e, id, level) => ((await gameOpen(id)) ? { ok: false, error: 'Önce oyunu kapat.' } : gameopt.apply(await libraryGame(id), level)));
  ipcMain.handle('gameopt:restore', async (_e, id) => ((await gameOpen(id)) ? { ok: false, error: 'Önce oyunu kapat.' } : gameopt.restore(await libraryGame(id))));
  // widget düğmeleri: yalnızca bu listedeki işlemler
  const run = (file, args = []) => require('child_process').spawn(file, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  const ACTIONS = {
    lock: () => run('rundll32.exe', ['user32.dll,LockWorkStation']),
    sleep: () => run('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']),
    desktop: () => win32 && win32.sendKeys('win', 'd'),
    screenshot: () => win32 && win32.sendKeys('win', 'shift', 's'),
    calc: () => run('calc.exe'),
    recycle: () => run('explorer.exe', ['shell:RecycleBinFolder']),
    wifi: () => shell.openExternal('ms-settings:network-wifi'),
    bluetooth: () => shell.openExternal('ms-settings:bluetooth'),
    focus: () => shell.openExternal('ms-settings:quiethours'),
    display: () => shell.openExternal('ms-settings:display'),
    quick: () => win32 && win32.sendKeys('win', 'a'),
    notifications: () => win32 && win32.sendKeys('win', 'n'),
    ...Object.fromEntries(['downloads', 'documents', 'pictures', 'videos', 'music'].map((k) => [k, () => shell.openPath(app.getPath(k))])),
  };
  ipcMain.on('task:action', (_e, name) => Object.hasOwn(ACTIONS, name) && ACTIONS[name]());
  // üretilen parola pano geçmişine girmez
  ipcMain.on('task:copy', (_e, text) => clip.writeSilently(String(text).slice(0, 200)));
  ipcMain.handle('clipboard:list', (_e, query, limit) => clip.list(query, limit));
  ipcMain.handle('clipboard:text', (_e, id) => clip.text(id));
  ipcMain.handle('clipboard:copy', (_e, id) => clip.copy(id));
  ipcMain.handle('clipboard:pin', (_e, id) => clip.pin(id));
  ipcMain.handle('clipboard:remove', (_e, id) => clip.remove(id));
  ipcMain.handle('clipboard:clear', () => clip.clear());
  ipcMain.on('clipboard:popup', openClipPopup);
  ipcMain.on('music:open', openMusic);
  ipcMain.on('music:search', (_e, q) => { if (typeof q === 'string' && q.trim()) { const embed = music.search(q.trim()); if (embed === true) openMusic(); } });
  // müzik videosu + sözler arka planı
  ipcMain.on('musicbg:toggle', () => setSettings({ musicBg: { enabled: !store.get('musicBg').enabled } }));
  ipcMain.handle('musicbg:find', (_e, q) => {
    if (!q || typeof q !== 'object') return null;
    const own = /com.cyaturn.desk|electron/i.test(String(media.state.app || '')) && music.current() === 'youtube';
    return musicbg.find({ title: String(q.title || ''), artist: String(q.artist || ''), duration: Number(q.duration) || 0, ytId: own ? music.youtubeId() : null });
  });
  ipcMain.on('island:size', (e, w, h) => {
    if (!alive(islandWin) || e.sender !== islandWin.webContents || !(w >= 100 && w <= 600 && h >= 30 && h <= 240)) return;
    islandSize = { width: Math.round(w), height: Math.round(h) };
    islandWin.setBounds(islandBounds());
  });
  // telefonla dosya alışverişi
  ipcMain.handle('phone:start', async (e, pick) => {
    let paths = [];
    if (pick) {
      const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Telefona gönderilecek dosyalar', properties: ['openFile', 'multiSelections'] });
      if (r.canceled) return phone.state();
      paths = r.filePaths;
    }
    return phone.start(paths);
  });
  ipcMain.handle('phone:stop', () => { phone.stop(); return phone.state(); });
  ipcMain.handle('phone:state', () => phone.state());
  ipcMain.on('phone:reveal', (_e, name) => { const p = path.join(app.getPath('downloads'), path.basename(String(name))); if (fs.existsSync(p)) shell.showItemInFolder(p); });
  // ekolayzer (uygulama içi müzik)
  ipcMain.handle('eq:info', () => ({ bands: eq.BANDS, presets: eq.PRESETS, ...store.get('eq') }));
  ipcMain.handle('eq:set', (_e, gains, preset) => {
    if (!Array.isArray(gains) || gains.length !== 5) return false;
    const g = gains.map((v) => Math.max(-12, Math.min(12, Math.round(Number(v) || 0))));
    setSettings({ eq: { gains: g, preset: typeof preset === 'string' ? preset.slice(0, 20) : 'custom' } });
    music.contents().forEach((wc) => eq.apply(wc, g));
    return true;
  });
  // adada bildirim, launchpad
  ipcMain.on('island:notify', (_e, n) => n && typeof n === 'object' && islandNotify(n));
  ipcMain.on('launchpad:open', openLaunchpad);
  ipcMain.on('launchpad:close', () => alive(launchWin) && launchWin.close());
  // denetim merkezi
  ipcMain.handle('sys:theme', (_e, dark) => (typeof dark === 'boolean' ? sysctl.setDark(dark) : sysctl.isDark()));
  ipcMain.handle('sys:brightness', (_e, v) => (Number.isFinite(v) ? sysctl.setBrightness(v) : sysctl.brightness()));
  ipcMain.handle('music:list', () => ({ providers: music.list(), current: music.current() }));
  ipcMain.on('music:bounds', (e, rect) => { if (alive(panelWin) && e.sender === panelWin.webContents) music.place(panelWin, rect, () => app.isQuitting); });
  ipcMain.on('music:browser', () => music.openInBrowser());
  ipcMain.on('flyout:size', (_e, h) => { if (h > 0 && h !== flyoutHeight) { flyoutHeight = h; placeFlyout(); } });

  ipcMain.on('desktop:rects', (_e, rects) => { widgetRects = rects; broadcast('layout', layout()); });
  ipcMain.handle('layout:get', () => layout());

  ipcMain.handle('apps:list', (_e, force) => items.list(force));
  ipcMain.handle('apps:open', (_e, id) => items.open(id));
  ipcMain.handle('apps:categories', () => items.categories());
  ipcMain.handle('apps:add', async (e) => {
    const custom = await items.addCustom(BrowserWindow.fromWebContents(e.sender));
    if (custom) { setSettings({ apps: { custom } }); broadcast('apps:changed'); }
  });
  ipcMain.handle('apps:remove', (_e, id) => {
    setSettings({ apps: { custom: (store.get('apps').custom || []).filter((a) => a.id !== id) } });
    broadcast('apps:changed');
  });
  ipcMain.handle('item:icon', (_e, p) => items.icon(p));

  ipcMain.handle('desktops:get', () => desktops());
  ipcMain.on('desktops:switch', (_e, i) => switchDesktop(i));
  ipcMain.handle('taskbar:available', () => taskbar.installed());

  ipcMain.handle('wallpaper:list', (_e, force) => ({ ...wallpaper.list(force), current: store.get('wallpaper').current, perMonitor: store.get('wallpaper').perMonitor || {} }));
  ipcMain.handle('wallpaper:add', (e, paths) => addWallpapers(BrowserWindow.fromWebContents(e.sender), Array.isArray(paths) ? paths : null));
  ipcMain.handle('wallpaper:remove', async (_e, id) => { const ok = await wallpaper.removeOwn(id); if (ok) broadcast('wallpaper:changed'); return ok; });
  ipcMain.handle('wallpaper:import', async (_e, id) => { const r = await wallpaper.importItem(id); if (r) broadcast('wallpaper:changed'); return r; });

  ipcMain.handle('boost:state', () => store.get('booster'));
  ipcMain.handle('boost:processes', () => booster.processes());
  ipcMain.handle('boost:memory', () => booster.trimMemory());
  ipcMain.handle('boost:start', async (_e, opts) => {
    const result = {};
    if (opts.close?.length) result.closed = await booster.closeApps(opts.close.map(String));
    let previousPlan = store.get('booster').previousPlan;
    if (opts.power) { const p = await booster.highPerformance(); result.power = p.ok; if (p.ok && p.previous) previousPlan = p.previous; }
    if (opts.memory) result.memory = await booster.trimMemory();
    setSettings({ booster: { active: true, auto: false, previousPlan, close: opts.close || [], power: !!opts.power, memory: !!opts.memory } });
    return result;
  });
  ipcMain.handle('boost:stop', async () => {
    const b = store.get('booster');
    const restored = b.previousPlan ? await booster.restorePlan(b.previousPlan) : true;
    setSettings({ booster: { active: false, auto: false, previousPlan: restored ? null : b.previousPlan } });
    return restored;
  });
  ipcMain.handle('games:list', async () => {
    const found = games.list(wallpaper.locate, await items.list());
    return { games: found.map((g) => ({ id: g.id, name: g.name, source: g.source, cover: g.cover || null, iconPath: g.iconPath || null, profile: gamemode.profile(g.id) })), current: gamemode.info() };
  });
  ipcMain.handle('games:launch', (_e, id) => games.launch(id));
  ipcMain.handle('games:add', async (e) => {
    const custom = await games.addCustom(BrowserWindow.fromWebContents(e.sender));
    if (custom) setSettings({ games: { custom } });
    return !!custom;
  });
  ipcMain.handle('games:remove', (_e, id) => { setSettings({ games: { custom: store.get('games').custom.filter((g) => g.id !== id) } }); return true; });
  ipcMain.on('overlay:toggle', () => gamemode.toggleOverlay());
  ipcMain.handle('fps:permission', () => fps.permission());
  ipcMain.handle('fps:request', () => fps.requestPermission());
  ipcMain.handle('startup:list', () => speedup.startupList());
  ipcMain.handle('startup:set', (_e, name, kind, on) => speedup.setStartup(String(name), String(kind), !!on));
  ipcMain.handle('dns:flush', () => speedup.flushDns());

  ipcMain.handle('fragma:status', () => fragma.status());
  ipcMain.handle('fragma:set', (_e, on) => fragma.setEnabled(!!on));
  ipcMain.handle('fragma:list', () => fragma.list());
  ipcMain.handle('fragma:add', (_e, host) => fragma.add(host));
  ipcMain.handle('fragma:probe', () => fragma.probe());
  ipcMain.handle('fragma:apps', (_e, on) => fragma.apps(!!on));

  const gameList = async () => games.list(wallpaper.locate, await items.list());
  ipcMain.handle('nvidia:info', () => gpu.info());
  ipcMain.handle('nvidia:games', async () => gpu.games(await gameList()));
  ipcMain.handle('nvidia:set', async (_e, ids, on) => {
    const r = await gpu.setDedicated(await gameList(), [].concat(ids), !!on);
    setSettings({ nvidia: { backup: r.backup } });
    return r.changed;
  });
  ipcMain.handle('nvidia:restore', async () => { const r = await gpu.restore(); setSettings({ nvidia: { backup: r.backup } }); return r.backup.length === 0; });
  ipcMain.handle('nvidia:monitors', () => gpu.monitors());
  // oyun açıkken ekran modu değiştirilmez
  ipcMain.handle('nvidia:refresh', (_e, device) => (gamemode.info() ? { ok: false, game: true } : gpu.tryRefresh(String(device), () => broadcast('nvidia:reverted'))));
  ipcMain.handle('nvidia:mode', (_e, device, w, h, hz) => (gamemode.info() ? { ok: false, game: true }
    : gpu.tryMode(String(device), Number(w), Number(h), Number(hz), () => broadcast('nvidia:reverted'))));
  // eşitleme: Windows grafik ayarları + tüm oyunlara NVIDIA dikey eşitlemesi
  ipcMain.handle('display:sync', async () => ({ ...(await sysctl.dxGet()), vsync: store.get('display').vsync, nvidia: nvdriver.available() }));
  ipcMain.handle('display:sync:set', async (_e, patch) => {
    if (!patch || typeof patch !== 'object') return null;
    if (typeof patch.windowed === 'boolean' || typeof patch.vrr === 'boolean') await sysctl.dxSet(patch);
    if (typeof patch.vsync === 'string' && /^(default|\d{1,10})$/.test(patch.vsync)) {
      const exes = await exesOf('all');
      const r = await nvdriver.apply(exes, { vsync: patch.vsync });
      setSettings({ nvidia: { driver: r.backup }, display: { vsync: patch.vsync } });
    }
    return { ...(await sysctl.dxGet()), vsync: store.get('display').vsync, nvidia: nvdriver.available() };
  });
  ipcMain.handle('nvidia:keep', () => gpu.keep());
  ipcMain.handle('nvidia:revert', () => gpu.revert());
  // 3D ayarları: yalnızca kitaplıktaki oyunların dosyalarına yazılır
  const exesOf = async (ids) => (await gpu.games(await gameList())).filter((g) => ids === 'all' || [].concat(ids).includes(g.id)).flatMap((g) => g.exes);
  ipcMain.handle('nvidia:driverInfo', () => nvdriver.describe());
  ipcMain.handle('nvidia:driverRead', async (_e, id) => { const [exe] = await exesOf([id]); return exe ? nvdriver.read(exe) : null; });
  ipcMain.handle('nvidia:driverApply', async (_e, ids, changes) => {
    const r = await nvdriver.apply(await exesOf(ids), changes || {});
    setSettings({ nvidia: { driver: r.backup } });
    return r;
  });
  ipcMain.handle('nvidia:driverRestore', async () => { const r = await nvdriver.restore(); setSettings({ nvidia: { driver: r.backup } }); return r.failed === 0; });

  ipcMain.handle('junk:scan', () => booster.scanJunk());
  ipcMain.handle('junk:clean', (_e, ids) => booster.cleanJunk([].concat(ids)));

  ipcMain.handle('wallpaper:apply', (_e, id, monitor) => applyWallpaper(id, monitor ?? null));
  ipcMain.handle('displays:list', () => engine.displays().map((d, i) => ({ index: i, width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor), primary: d.id === primary().id })));
  ipcMain.on('wallpaper:step', (_e, dir) => stepWallpaper(dir));
  ipcMain.on('wallpaper:control', (_e, action) => { if (wallpaper.CONTROLS.includes(action)) wallpaper.control([action]); });
  ipcMain.on('wallpaper:openEngine', () => shell.openExternal('steam://rungameid/431960'));
  ipcMain.handle('wallpaper:properties', (_e, monitor) => wallpaper.properties(monitor));
  ipcMain.handle('wallpaper:setProperty', (_e, monitor, key, value) => wallpaper.setProperty(monitor, key, value));

  ipcMain.on('win:open', (_e, name, page) => (name === 'picker' ? openPicker() : openPanel(page)));
  ipcMain.on('win:close', (e) => { const w = BrowserWindow.fromWebContents(e.sender); w && w.close(); });
  ipcMain.on('win:minimize', (e) => { const w = BrowserWindow.fromWebContents(e.sender); w && w.minimize(); });
  ipcMain.on('win:maximize', (e) => { const w = BrowserWindow.fromWebContents(e.sender); w && (w.isMaximized() ? w.unmaximize() : w.maximize()); });
  ipcMain.handle('font:pick', async () => {
    const r = await dialog.showOpenDialog(panelWin, { title: 'Saat yazı tipi seç', filters: [{ name: 'Fontlar', extensions: ['ttf', 'otf', 'woff', 'woff2'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = path.join(app.getPath('userData'), 'fonts');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, 'clock-' + Date.now() + path.extname(r.filePaths[0]));
    fs.copyFileSync(r.filePaths[0], dest);
    const url = pathToFileURL(dest).href;
    setSettings({ clockFontUrl: url, clockFont: 'custom' });
    return url;
  });
}

function layout() {
  const wa = primary().workArea;
  return { width: wa.width, height: wa.height, rects: widgetRects };
}

// ---------------- Başlangıç ----------------
app.whenReady().then(() => {
  store.all();
  app.setAppUserModelId('com.cyaturn.desk');

  // Ses görselleştirici için sistem sesi (loopback) yakalama
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((src) => cb({ video: src[0], audio: 'loopback' })).catch(() => cb({}));
  });

  // file:// sayfalardan gömülen YouTube oynatıcısı Referer ister (yoksa "Hata 153")
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*', 'https://www.youtube.com/embed/*'] }, (d, cb) => {
    cb({ requestHeaders: { ...d.requestHeaders, Referer: 'https://www.youtube-nocookie.com/' } });
  });

  clip.start(win32, () => broadcast('clipboard:changed'));
  setupIpc();
  createDesktop();
  createTaskbar();
  createInfo();
  createIsland();
  phone.onEvent((ev) => {
    broadcast('phone:changed', phone.state());
    if (ev.type === 'received') islandNotify({ title: 'Telefondan dosya geldi', body: ev.name, icon: 'file' });
  });
  music.onLoad((wc) => eq.apply(wc, store.get('eq').gains));
  createFlyout();
  applySettings(store.all());

  media.on('state', (s, prev) => {
    broadcast('media:state', s);
    const f = store.get('flyout');
    if (f.onTrackChange && s.hasSession && prev.hasSession !== undefined &&
      (s.trackKey !== prev.trackKey || s.status !== prev.status) && s.title) showFlyout('media');
    // Ses nereden değiştirilirse değiştirilsin ayrıntılı ses penceresini göster
    if (f.volumeKeys && prev.receivedAt && (s.volume !== prev.volume || s.muted !== prev.muted)) showFlyout('volume');
    if (s.hasSession !== prev.hasSession) updateOverlays();
  });
  media.on('thumb', (t) => broadcast('media:thumb', t));
  // Cyaturn Desk'in kendi görselleştirici oturumu listede gösterilmez
  media.on('mixer', (m) => alive(flyoutWin) && flyoutWin.webContents.send('media:mixer', { ...m, apps: m.apps.filter((a) => a.path !== process.execPath) }));
  media.start();

  if (process.env.AURA_OPEN === 'picker') setTimeout(openPicker, 1500);
  if (process.env.AURA_OPEN?.startsWith('panel')) setTimeout(() => openPanel(process.env.AURA_OPEN.split(':')[1]), 1500);

  setInterval(pollSystem, 2000);
  setInterval(checkCovered, 1000);
  setInterval(() => win32 && engine.sink(win32), 1500);
  setInterval(updateOverlays, 700);
  setInterval(hitTest, 80);
  setInterval(pollDesktops, 600);
  items.list().then((apps) => {
    games.list(wallpaper.locate, apps);
    gamemode.start({ setSettings, broadcast, topmost: (w) => win32 && win32.bringTopmost(w), foregroundPid: () => (win32 ? win32.foregroundPid() : 0), windowPids: () => (win32 ? win32.windowPids() : null) });
  });
  // video / web duvar kağıdımız açılışta geri gelsin (resimleri Windows zaten saklar)
  const wp = store.get('wallpaper');
  setTimeout(() => {
    const saved = Object.entries(wp.perMonitor || {});
    if (!saved.length && wp.engine === 'aura') saved.push([null, { id: wp.current, engine: 'aura' }]);
    for (const [i, entry] of saved) {
      if (entry.engine !== 'aura') continue;
      const item = wallpaper.list().items.find((x) => x.id === entry.id);
      if (item && engine.visualOf(item)?.kind !== 'image') engine.apply(item, win32, i === null ? null : Number(i));
    }
  }, 1500);

  const reposition = () => {
    if (alive(desktopWin)) desktopWin.setBounds(primary().workArea);
    if (alive(taskbarWin)) taskbarWin.setBounds(taskbarBounds());
    if (alive(infoWin)) infoWin.setBounds(infoBounds());
    if (alive(islandWin)) islandWin.setBounds(islandBounds());
    broadcast('layout', layout());
  };
  screen.on('display-metrics-changed', reposition);
  screen.on('display-added', reposition);
  screen.on('display-removed', reposition);
});

app.on('second-instance', (_e, argv) => (argv.includes('--quit') ? app.quit() : openPanel()));
app.on('window-all-closed', (e) => e.preventDefault());
app.on('before-quit', () => {
  app.isQuitting = true;
  globalShortcut.unregisterAll();
  media.stop();
  gamemode.shutdown();
  phone.stop();
  gpu.revert(); // onaylanmamış ekran modu geri alınır
  color.reset();
  store.flush();
  clip.flush();
  engine.hide();
  win32 && win32.setTaskbarOpacity(100);
});
