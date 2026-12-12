// Cyaturn Desk'in kendi duvar kağıdı motoru (Wallpaper Engine gerekmez):
// resimler Windows duvar kağıdı olarak ayarlanır, video ve web içerikleri en alttaki bir pencerede oynatılır
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { BrowserWindow, screen } = require('electron');
const { pathToFileURL } = require('url');

const IMAGE = /\.(jpe?g|png|bmp|webp|gif)$/i;
const VIDEO = /\.(mp4|webm)$/i;
const windows = new Map(); // monitör numarası -> video/web penceresi
let covered = false;

// Projeden neyin gösterileceğini bulur
function visualOf(item) {
  const dir = path.dirname(item.project);
  let pj;
  try { pj = JSON.parse(fs.readFileSync(item.project, 'utf8').replace(/^[^{]*/, '')); } catch { return null; }
  const inside = (f) => f && path.join(dir, f);
  if (pj.auraType === 'resim') return { kind: 'image', file: inside(pj.preview) };
  const file = inside(pj.file);
  if (!file || !fs.existsSync(file)) return null;
  if (VIDEO.test(file)) return { kind: 'video', file };
  if (IMAGE.test(file)) return { kind: 'image', file };
  if (/\.html?$/i.test(file)) return { kind: 'web', file };
  return null;
}

// Monitörler: ana ekran 0, diğerleri soldan sağa (Wallpaper Engine ile aynı numaralar)
function displays() {
  const main = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().sort((a, b) => (b.id === main) - (a.id === main) || a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
}

// monitor verilmezse hepsi
function hide(monitor = null) {
  for (const [i, w] of windows) {
    if (monitor !== null && i !== monitor) continue;
    if (!w.isDestroyed()) w.destroy();
    windows.delete(i);
  }
}

function showWindow(visual, win32, display, index) {
  hide(index);
  const win = new BrowserWindow({
    ...display.bounds, frame: false, show: false, focusable: false, skipTaskbar: true, resizable: false,
    enableLargerThanScreen: true, backgroundColor: '#000000', title: 'Cyaturn Duvar Kağıdı',
    // Web duvar kağıtları yabancı kod çalıştırır: köprü verilmez. Video sayfası yalnızca kısıtlı köprüyü alır
    webPreferences: { preload: visual.kind === 'web' ? undefined : path.join(__dirname, 'wallpaper-preload.js'), sandbox: true, contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.setIgnoreMouseEvents(true);
  if (visual.kind === 'web') win.loadFile(visual.file);
  else win.loadFile(path.join(__dirname, '..', 'renderer', 'wallpaper.html'), { query: { src: pathToFileURL(visual.file).href } });
  win.webContents.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    win.showInactive();
    win.auraRect = screen.dipToScreenRect(null, display.bounds);
    win32.placeWallpaper(win, win.auraRect);
    win.webContents.send('desktop:covered', covered);
  });
  windows.set(index, win);
}

// Tek monitöre resim: Windows'un monitör başına duvar kağıdı arabirimi
function setImageOn(display, file) {
  const r = screen.dipToScreenRect(null, display.bounds);
  return new Promise((resolve) => {
    const proc = execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'helpers', 'wall.ps1')],
      { windowsHide: true, timeout: 30000 }, (err) => { if (err) console.error('duvar kağıdı:', err.message); resolve(!err); });
    proc.stdin.end(JSON.stringify({ x: r.x, y: r.y, file }), 'utf8');
  });
}

// Wallpaper Engine açıksa üstümüzü örtmesin
function closeWallpaperEngine(control, monitor = null) {
  execFile('tasklist', ['/FI', 'IMAGENAME eq wallpaper64.exe', '/NH'], { windowsHide: true }, (_err, out) => {
    if (/wallpaper64\.exe/i.test(out || '')) control(monitor === null ? ['closeWallpaper'] : ['closeWallpaper', '-monitor', String(monitor)]);
  });
}

async function apply(item, win32, monitor = null) {
  const visual = item && visualOf(item);
  if (!visual || !win32) return false;
  const all = displays();
  if (monitor !== null && !all[monitor]) return false;
  if (visual.kind === 'image') {
    hide(monitor);
    return monitor === null ? win32.setWindowsWallpaper(visual.file) : setImageOn(all[monitor], visual.file);
  }
  all.forEach((display, i) => { if (monitor === null || monitor === i) showWindow(visual, win32, display, i); });
  return true;
}

// Widget penceresi en alta itildiğinde duvar kağıdı tekrar onun altına alınır
function sink(win32) {
  windows.forEach((w) => !w.isDestroyed() && w.auraRect && win32.placeWallpaper(w, w.auraRect));
}

function setCovered(value) {
  covered = value;
  windows.forEach((w) => !w.isDestroyed() && w.webContents.send('desktop:covered', value));
}

module.exports = { apply, hide, sink, setCovered, closeWallpaperEngine, visualOf, displays };
