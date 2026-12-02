// Win32 köprüsü (koffi ile): z-sırası, tam ekran tespiti, sanal masaüstleri, görev çubuğu saydamlığı
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const advapi32 = koffi.load('advapi32.dll');

const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const MONITORINFO = koffi.struct('MONITORINFO', { cbSize: 'uint32', rcMonitor: RECT, rcWork: RECT, dwFlags: 'uint32' });

const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)');
const FindWindowExW = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, const char16_t *cls, const char16_t *name)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32 flags)');
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *rect)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int idx)');
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int idx, intptr_t value)');
const SetLayeredWindowAttributes = user32.func('bool __stdcall SetLayeredWindowAttributes(intptr_t hwnd, uint32 key, uint8 alpha, uint32 flags)');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, void *buf, int max)');
const MonitorFromWindow = user32.func('intptr_t __stdcall MonitorFromWindow(intptr_t hwnd, uint32 flags)');
const GetMonitorInfoW = user32.func('bool __stdcall GetMonitorInfoW(intptr_t mon, _Inout_ MONITORINFO *mi)');
const IsZoomed = user32.func('bool __stdcall IsZoomed(intptr_t hwnd)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)');
const RegGetValueW = advapi32.func('long __stdcall RegGetValueW(intptr_t key, const char16_t *sub, const char16_t *name, uint32 flags, void *type, void *data, _Inout_ uint32 *size)');

const HWND_BOTTOM = 1;
const HWND_TOPMOST = -1;
const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10;

const hwndOf = (win) => {
  const b = win.getNativeWindowHandle();
  return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
};

function className(hwnd) {
  const buf = Buffer.alloc(512);
  const n = GetClassNameW(hwnd, buf, 256);
  return buf.toString('utf16le', 0, n * 2);
}

// ---------- Pencere yardımcıları ----------
function sendToBottom(win) {
  try { SetWindowPos(hwndOf(win), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); } catch {}
}

function bringTopmost(win) {
  try { SetWindowPos(hwndOf(win), HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); } catch {}
}

// Masaüstü penceresini her zaman en altta tut (WM_WINDOWPOSCHANGING'i yakala)
// Sahibi Progman yapılır: sahipli pencere sahibinin altına inemez, Win+D'de de görünür kalır
function pinToBottom(win) {
  try {
    const progman = FindWindowW('Progman', null);
    if (progman) SetWindowLongPtrW(hwndOf(win), -8 /* GWLP_HWNDPARENT */, progman);
  } catch {}
  sendToBottom(win);
  try {
    win.hookWindowMessage(0x0046, (_w, lParam) => {
      try {
        const ptr = koffi.decode(lParam, 'void *');
        const flags = koffi.decode(ptr, 32, 'uint32');
        if (!(flags & SWP_NOZORDER)) koffi.encode(ptr, 8, 'intptr_t', HWND_BOTTOM);
      } catch {}
    });
  } catch {}
}

function taskbarRect() {
  const h = FindWindowW('Shell_TrayWnd', null);
  if (!h) return null;
  const r = {};
  if (!GetWindowRect(h, r)) return null;
  return { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top };
}

const IGNORE_CLASSES = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'XamlExplorerHostIslandWindow', 'Windows.UI.Core.CoreWindow']);

// Ön plandaki pencere tüm monitörü kaplıyorsa (oyun, video) true
function isForegroundFullscreen(ownHandles = []) {
  try {
    const fg = GetForegroundWindow();
    if (!fg || ownHandles.includes(fg)) return false;
    if (IGNORE_CLASSES.has(className(fg))) return false;
    const r = {};
    if (!GetWindowRect(fg, r)) return false;
    const mi = { cbSize: koffi.sizeof(MONITORINFO), rcMonitor: {}, rcWork: {}, dwFlags: 0 };
    if (!GetMonitorInfoW(MonitorFromWindow(fg, 2), mi)) return false;
    const m = mi.rcMonitor;
    return r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom;
  } catch { return false; }
}

// Ön plandaki pencere masaüstünün monitörünü örtüyor mu (büyütülmüş veya tam ekran)
function isDesktopCovered(desktopHwnd) {
  try {
    const fg = GetForegroundWindow();
    if (!fg || fg === desktopHwnd || IGNORE_CLASSES.has(className(fg))) return false;
    if (MonitorFromWindow(fg, 2) !== MonitorFromWindow(desktopHwnd, 2)) return false;
    return IsZoomed(fg) || isForegroundFullscreen([desktopHwnd]);
  } catch { return false; }
}

// ---------- Pano ----------
const GetClipboardSequenceNumber = user32.func('uint32 __stdcall GetClipboardSequenceNumber()');
const RegisterClipboardFormatW = user32.func('uint32 __stdcall RegisterClipboardFormatW(const char16_t *name)');
const IsClipboardFormatAvailable = user32.func('bool __stdcall IsClipboardFormatAvailable(uint32 format)');
const clipboardSeq = () => GetClipboardSequenceNumber();
const hasClipboardFormat = (name) => IsClipboardFormatAvailable(RegisterClipboardFormatW(name));

// ---------- Klavye kısayolu gönderme ----------
const VK = { win: 0x5B, ctrl: 0x11, shift: 0x10, left: 0x25, right: 0x27, d: 0x44, s: 0x53 };
const EXTENDED = new Set([0x5B, 0x25, 0x27]);

function sendKeys(...names) {
  const codes = names.map((n) => VK[n]);
  for (const c of codes) keybd_event(c, 0, EXTENDED.has(c) ? 1 : 0, 0);
  for (const c of codes.reverse()) keybd_event(c, 0, (EXTENDED.has(c) ? 1 : 0) | 2, 0);
}

// ---------- Sanal masaüstleri ----------
const HKCU = -2147483647; // 0x80000001, işaret uzatılmış
const VD_KEY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VirtualDesktops';

function regBinary(name) {
  const buf = Buffer.alloc(1024);
  const size = [buf.length];
  return RegGetValueW(HKCU, VD_KEY, name, 0x0000ffff, null, buf, size) === 0 ? buf.subarray(0, size[0]) : null;
}

function virtualDesktops() {
  const ids = regBinary('VirtualDesktopIDs');
  const cur = regBinary('CurrentVirtualDesktop');
  const count = ids && ids.length >= 16 ? ids.length / 16 : 1;
  let current = 0;
  if (ids && cur) for (let i = 0; i < count; i++) if (ids.subarray(i * 16, i * 16 + 16).equals(cur)) { current = i; break; }
  return { count, current };
}

// ---------- Yarı şeffaf görev çubuğu (kendi yöntemimiz) ----------
// Windows 11'in XAML görev çubuğunda yalnızca arka planı silmek Explorer'a kod enjekte etmeyi gerektirir;
// burada pencerenin tamamına saydamlık verilir (simgeler de hafifçe saydamlaşır).
const GWL_EXSTYLE = -20, WS_EX_LAYERED = 0x80000, LWA_ALPHA = 2;
let alphaTimer = null, alphaSet = false;

function taskbarHandles() {
  const list = [];
  const main = FindWindowW('Shell_TrayWnd', null);
  if (main) list.push(main);
  let h = 0;
  for (let i = 0; i < 8; i++) {
    h = FindWindowExW(0, h, 'Shell_SecondaryTrayWnd', null);
    if (!h) break;
    list.push(h);
  }
  return list;
}

function applyAlpha(alpha) {
  for (const h of taskbarHandles()) {
    const ex = Number(GetWindowLongPtrW(h, GWL_EXSTYLE));
    if (alpha < 255) {
      if (!(ex & WS_EX_LAYERED)) SetWindowLongPtrW(h, GWL_EXSTYLE, ex | WS_EX_LAYERED);
      SetLayeredWindowAttributes(h, 0, alpha, LWA_ALPHA);
    } else if (ex & WS_EX_LAYERED) {
      SetLayeredWindowAttributes(h, 0, 255, LWA_ALPHA);
      SetWindowLongPtrW(h, GWL_EXSTYLE, ex & ~WS_EX_LAYERED);
    }
  }
}

// percent: 100 = normal. Explorer yeniden başlarsa diye düzenli olarak yeniden uygulanır
function setTaskbarOpacity(percent) {
  clearInterval(alphaTimer);
  alphaTimer = null;
  const alpha = Math.round(Math.max(25, Math.min(100, percent)) * 2.55);
  if (alpha >= 255 && !alphaSet) return;
  alphaSet = alpha < 255;
  const tick = () => { try { applyAlpha(alpha); } catch (e) { console.error('görev çubuğu:', e.message); } };
  tick();
  if (alphaSet) alphaTimer = setInterval(tick, 2000);
}

// ---------- Kendi duvar kağıdımız ----------
const SystemParametersInfoW = user32.func('bool __stdcall SystemParametersInfoW(uint32 action, uint32 param, const char16_t *value, uint32 flags)');
function setWindowsWallpaper(file) {
  return SystemParametersInfoW(0x14 /* SPI_SETDESKWALLPAPER */, 0, file, 3 /* kaydet ve bildir */);
}

// Video/web duvar kağıdı penceresini en alta yerleştirir (widget'ların da altında; masaüstü simgelerini örter).
// Explorer'ın alt penceresi yapmak Windows 11'in yeni masaüstünde boş (beyaz) görüntü verdiği için kullanılmıyor.
// rect: fiziksel ekran dikdörtgeni
function placeWallpaper(win, rect) {
  const hwnd = hwndOf(win);
  const progman = FindWindowW('Progman', null);
  if (progman) SetWindowLongPtrW(hwnd, -8 /* GWLP_HWNDPARENT */, progman);
  return SetWindowPos(hwnd, HWND_BOTTOM, rect.x, rect.y, rect.width, rect.height, SWP_NOACTIVATE | 0x40 /* göster */);
}

const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)');
function foregroundPid() {
  const pid = [0];
  GetWindowThreadProcessId(GetForegroundWindow(), pid);
  return pid[0];
}

// Ekranda (küçültülmüş olabilir) gerçek bir penceresi olan süreçler; tepsiye gizlenenler sayılmaz
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)');
function windowPids() {
  const out = new Set();
  let h = 0;
  for (let i = 0; i < 3000; i++) {
    h = FindWindowExW(0, h, null, null);
    if (!h) break;
    if (!IsWindowVisible(h)) continue;
    const r = {};
    if (!IsIconic(h) && !(GetWindowRect(h, r) && r.right - r.left >= 320 && r.bottom - r.top >= 240)) continue;
    const pid = [0];
    GetWindowThreadProcessId(h, pid);
    if (pid[0]) out.add(pid[0]);
  }
  return out;
}

module.exports = { clipboardSeq, hasClipboardFormat, windowPids, foregroundPid, setWindowsWallpaper, placeWallpaper, hwndOf, sendToBottom, bringTopmost, pinToBottom, taskbarRect, isForegroundFullscreen,
  isDesktopCovered, sendKeys, virtualDesktops, setTaskbarOpacity };
