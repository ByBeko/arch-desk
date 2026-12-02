// Denetim merkezi: Windows karanlık modu ve ekran parlaklığı.
// Parlaklık yalnızca dahili ekranlarda (dizüstü) çalışır; masaüstü monitörlerde null döner.
const { execFile } = require('child_process');

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const exec = (file, args) => new Promise((resolve) => execFile(file, args, { windowsHide: true, timeout: 15000 }, (err, out) => resolve(err ? null : String(out))));
const ps = (cmd) => exec('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', cmd]);

async function isDark() {
  const out = await exec('reg.exe', ['query', KEY, '/v', 'AppsUseLightTheme']);
  return out ? /0x0\b/.test(out) : null;
}

async function setDark(dark) {
  const v = dark ? '0' : '1';
  const ok = await Promise.all(['AppsUseLightTheme', 'SystemUsesLightTheme'].map((name) => exec('reg.exe', ['add', KEY, '/v', name, '/t', 'REG_DWORD', '/d', v, '/f'])));
  return ok.every(Boolean) ? !!dark : isDark();
}

async function brightness() {
  const out = await ps('(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness');
  const n = parseInt(out, 10);
  return Number.isFinite(n) ? n : null;
}

async function setBrightness(value) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const out = await ps(`Invoke-CimMethod -InputObject (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1) -MethodName WmiSetBrightness -Arguments @{Timeout=1;Brightness=${v}} | Out-Null; 'ok'`);
  return out && out.includes('ok') ? v : null;
}

// Windows grafik ayarları (Ayarlar → Ekran → Grafik): pencereli oyunlar için iyileştirme ve değişken yenileme hızı.
// Değer "Anahtar=1;Anahtar2=0;" biçiminde tek bir dizedir; diğer anahtarlar (ör. Otomatik HDR) korunur.
const DX = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
async function dxRead() {
  const out = await exec('reg.exe', ['query', DX, '/v', 'DirectXUserGlobalSettings']);
  const m = out && /DirectXUserGlobalSettings\s+REG_SZ\s+(.*)/.exec(out);
  const map = new Map();
  for (const part of (m ? m[1].trim() : '').split(';')) { const [k, v] = part.split('='); if (k) map.set(k.trim(), (v || '').trim()); }
  return map;
}
async function dxGet() {
  const m = await dxRead();
  return { windowed: m.get('SwapEffectUpgradeEnable') === '1', vrr: m.get('VRROptimizeEnable') === '1' };
}
async function dxSet({ windowed, vrr }) {
  const m = await dxRead();
  if (typeof windowed === 'boolean') m.set('SwapEffectUpgradeEnable', windowed ? '1' : '0');
  if (typeof vrr === 'boolean') m.set('VRROptimizeEnable', vrr ? '1' : '0');
  const value = [...m].map(([k, v]) => `${k}=${v};`).join('');
  await exec('reg.exe', ['add', DX, '/v', 'DirectXUserGlobalSettings', '/t', 'REG_SZ', '/d', value, '/f']);
  return dxGet();
}

module.exports = { isDark, setDark, brightness, setBrightness, dxGet, dxSet };
