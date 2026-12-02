// Tam şeffaf görev çubuğu: native/aura_tap.dll'i Explorer'a yükler ve "şeffaf" işaretini tutar
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const koffi = require('koffi');

const SOURCE = path.join(__dirname, '..', '..', 'native', 'bin', 'aura_tap.dll');
const FLAG = 'Local\\AuraDeskTaskbarClear';
const CLSID = { Data1: 0x7c1e5b0a, Data2: 0x4d0f, Data3: 0x4f5e, Data4: [0x9c, 0x43, 0x2b, 0x7a, 0x1d, 0x9e, 0x6a, 0x51] };
const ERROR_NOT_FOUND = 0x80070490 | 0;

let api = null;
function load() {
  if (api) return api;
  const kernel32 = koffi.load('kernel32.dll'), user32 = koffi.load('user32.dll'), xaml = koffi.load('Windows.UI.Xaml.dll');
  koffi.struct('AURA_GUID', { Data1: 'uint32', Data2: 'uint16', Data3: 'uint16', Data4: koffi.array('uint8', 8) });
  api = {
    CreateEventW: kernel32.func('intptr_t __stdcall CreateEventW(void *attr, bool manual, bool initial, const char16_t *name)'),
    OpenEventW: kernel32.func('intptr_t __stdcall OpenEventW(uint32 access, bool inherit, const char16_t *name)'),
    CloseHandle: kernel32.func('bool __stdcall CloseHandle(intptr_t h)'),
    OpenProcess: kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'),
    GetProcessTimes: kernel32.func('bool __stdcall GetProcessTimes(intptr_t h, _Out_ void *created, _Out_ void *exited, _Out_ void *kernel, _Out_ void *user)'),
    FindWindowW: user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)'),
    GetWindowThreadProcessId: user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)'),
    Inject: xaml.func('long __stdcall InitializeXamlDiagnosticsEx(const char16_t *endpoint, uint32 pid, const char16_t *diagDll, const char16_t *tapDll, AURA_GUID clsid, const char16_t *data)'),
  };
  return api;
}

function explorerPid() {
  const hwnd = load().FindWindowW('Shell_TrayWnd', null);
  if (!hwnd) return 0;
  const pid = [0];
  load().GetWindowThreadProcessId(hwnd, pid);
  return pid[0];
}

function isLoaded(pid) {
  const h = load().OpenEventW(0x00100000 /* SYNCHRONIZE */, false, `Local\\AuraDeskTap10-${pid}`);
  if (h) load().CloseHandle(h);
  return !!h;
}

// Explorer dosyayı kilitlediği için sürüme özel bir kopya yüklenir
function stagedDll() {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(SOURCE)).digest('hex').slice(0, 10);
  const dir = path.join(require('electron').app.getPath('userData'), 'tap');
  const dest = path.join(dir, `aura_tap_${hash}.dll`);
  if (!fs.existsSync(dest)) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(SOURCE, dest); }
  return dest;
}

// Yanıt veren ilk tanılama ucuna tek bir kez bağlanılır. Birden çok bağlantı açmak
// birbirini engelliyor: görev çubuğunun öğeleri hiçbirine ulaşmıyor.
function inject(pid) {
  const dll = stagedDll();
  return new Promise((resolve) => {
    const attempt = (i) => load().Inject.async(`VisualDiagConnection${i}`, pid, null, dll, CLSID, null, (err, hr) => {
      if (err) return resolve({ ok: false, error: err.message });
      if (hr === ERROR_NOT_FOUND && i < 60) return attempt(i + 1);
      resolve({ ok: hr === 0, error: hr === 0 ? null : '0x' + (hr >>> 0).toString(16) });
    });
    attempt(1);
  });
}

// Explorer kaç saniyedir çalışıyor
function ageOf(pid) {
  const h = load().OpenProcess(0x1000 /* sınırlı sorgu */, false, pid);
  if (!h) return Infinity;
  const created = Buffer.alloc(8), other = [Buffer.alloc(8), Buffer.alloc(8), Buffer.alloc(8)];
  const ok = load().GetProcessTimes(h, created, ...other);
  load().CloseHandle(h);
  if (!ok) return Infinity;
  return (Date.now() - (Number(created.readBigUInt64LE(0) / 10000n) - 11644473600000)) / 1000;
}

let flag = 0, timer = null, busy = false, failures = 0, lastPid = 0;

function hasEvent(name) {
  const h = load().OpenEventW(0x00100000 /* SYNCHRONIZE */, false, name);
  if (h) load().CloseHandle(h);
  return !!h;
}

// Görev çubuğu tam kurulmadan bağlanılırsa öğeler hiç gelmiyor: Explorer en az
// 30 saniyelik olana kadar beklenir ve her Explorer'a yalnızca bir kez yüklenir
async function ensure() {
  if (busy) return;
  const pid = explorerPid();
  if (!pid || isLoaded(pid) || ageOf(pid) < 30) return;
  if (pid !== lastPid) { lastPid = pid; failures = 0; }
  if (failures >= 3) return;
  busy = true;
  try {
    const r = await inject(pid);
    if (!r.ok) { failures++; console.error('görev çubuğu bileşeni yüklenemedi:', r.error); }
  } catch (e) { failures++; console.error('görev çubuğu bileşeni:', e.message); } finally { busy = false; }
}
const available = () => fs.existsSync(SOURCE);

function setClear(on) {
  if (on && available()) {
    if (!flag) flag = load().CreateEventW(null, true, false, FLAG);
    ensure();
    if (!timer) timer = setInterval(ensure, 5000);
  } else {
    clearInterval(timer);
    timer = null;
    if (flag) { load().CloseHandle(flag); flag = 0; }
  }
}

module.exports = { setClear, available };
