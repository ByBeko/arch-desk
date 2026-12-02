// NVIDIA sürücü güncellemesi denetimi (NVIDIA'nın herkese açık sürücü arama hizmeti).
// Gönderilen tek bilgi ekran kartı modelinin NVIDIA'daki numarası ve Windows sürümüdür.
const os = require('os');
const { execFile } = require('child_process');
const { net } = require('electron');

const run = (file, args) => new Promise((resolve) => execFile(file, args, { windowsHide: true, encoding: 'utf8', timeout: 15000 }, (_e, out) => resolve(out || '')));
const text = async (url) => {
  const r = await net.fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
};
const norm = (n) => n.toLowerCase().replace(/^nvidia\s+/, '').trim();
const newer = (a, b) => parseFloat(a) > parseFloat(b);

let cache = null, readAt = 0, pending = null;

async function lookup() {
  const out = (await run('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader'])).trim().split('\n')[0];
  const [name, installed] = out.split(',').map((x) => x.trim());
  if (!name || !installed) return { available: false };
  const xml = await text('https://www.nvidia.com/Download/API/lookupValueSearch.aspx?TypeID=3');
  const products = [...xml.matchAll(/<LookupValue[^>]*ParentID="(\d+)"[^>]*>\s*<Name>([^<]+)<\/Name>\s*<Value>(\d+)<\/Value>/g)];
  const hit = products.find((m) => norm(m[2]) === norm(name));
  if (!hit) return { available: false, installed };
  const windows11 = Number(os.release().split('.')[2]) >= 22000;
  const url = 'https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php?func=DriverManualLookup' +
    `&psid=${hit[1]}&pfid=${hit[3]}&osID=${windows11 ? 135 : 57}&languageCode=1033&isWHQL=1&dch=1&sort1=0&numberOfResults=1`;
  const info = JSON.parse(await text(url)).IDS?.[0]?.downloadInfo;
  if (!info?.Version) return { available: false, installed };
  const page = /^https:\/\/www\.nvidia\.com\//.test(info.DetailsURL) ? info.DetailsURL : 'https://www.nvidia.com/Download/index.aspx';
  return { available: true, name, installed, latest: info.Version, date: info.ReleaseDateTime, page, update: newer(info.Version, installed) };
}

// 6 saatte bir yeniden sorulur
function check(force = false) {
  if (!force && cache && Date.now() - readAt < 6 * 3600e3) return Promise.resolve(cache);
  if (!pending) {
    pending = lookup().then((r) => { cache = r; readAt = Date.now(); return r; })
      .catch((e) => ({ available: false, error: e.message })).finally(() => (pending = null));
  }
  return pending;
}
const page = () => cache?.page || null;

module.exports = { check, page };
