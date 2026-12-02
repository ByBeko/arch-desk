// Widget'ların sistem bilgileri: diskler, ağ hızı, ekran kartı, fotoğraf klasörü
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const koffi = require('koffi');
const { dialog } = require('electron');

function disks() {
  const out = [];
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    try {
      const s = fs.statfsSync(letter + ':\\');
      const total = Number(s.blocks) * Number(s.bsize);
      if (total > 0) out.push({ name: letter + ':', totalGb: Math.round(total / 1073741824), freeGb: Math.round((Number(s.bavail) * Number(s.bsize)) / 1073741824) });
    } catch {}
  }
  return out;
}

const uptime = () => ({ seconds: Math.round(os.uptime()), freeGb: +(os.freemem() / 1073741824).toFixed(1), totalGb: +(os.totalmem() / 1073741824).toFixed(1) });

// ---------- Ağ hızı (GetIfTable): fiziksel arabirimlerin en yoğun olanı ----------
let getIfTable = null, previous = null;
function net() {
  try {
    if (!getIfTable) getIfTable = koffi.load('iphlpapi.dll').func('uint32 __stdcall GetIfTable(void *table, _Inout_ uint32 *size, bool order)');
    const buf = Buffer.alloc(860 * 128 + 4), size = [buf.length];
    if (getIfTable(buf, size, false) !== 0) return { down: 0, up: 0 };
    const now = { at: Date.now(), rows: new Map() };
    for (let i = 0, n = buf.readUInt32LE(0); i < n; i++) {
      const o = 4 + i * 860;
      const type = buf.readUInt32LE(o + 516);
      if ((type !== 6 && type !== 71) || buf.readUInt32LE(o + 544) < 4) continue;
      now.rows.set(buf.readUInt32LE(o + 512), [buf.readUInt32LE(o + 552), buf.readUInt32LE(o + 576)]);
    }
    let down = 0, up = 0;
    if (previous) {
      const seconds = (now.at - previous.at) / 1000;
      for (const [index, [rx, tx]] of now.rows) {
        const old = previous.rows.get(index);
        if (!old) continue;
        // 32 bitlik sayaç başa dönebilir
        down = Math.max(down, ((rx - old[0] + 2 ** 32) % 2 ** 32) / 1024 / seconds);
        up = Math.max(up, ((tx - old[1] + 2 ** 32) % 2 ** 32) / 1024 / seconds);
      }
    }
    previous = now;
    return { down, up };
  } catch { return { down: 0, up: 0 }; }
}

// ---------- Ekran kartı (NVIDIA): yalnızca bir widget isterken çalışır ----------
let gpuProc = null, gpuData = null, gpuFailed = false;
function gpu(wanted) {
  if (wanted && !gpuProc && !gpuFailed) {
    gpuProc = spawn('nvidia-smi', ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true });
    gpuProc.on('error', () => { gpuFailed = true; gpuProc = null; });
    gpuProc.on('exit', () => (gpuProc = null));
    gpuProc.stdout.on('data', (d) => {
      const v = String(d).trim().split('\n').pop().split(',').map(Number);
      if (v.length === 4 && v.every(Number.isFinite)) gpuData = { load: v[0], temp: v[1], used: v[2], total: v[3] };
    });
  } else if (!wanted && gpuProc) { gpuProc.kill(); gpuProc = null; gpuData = null; }
  return gpuData;
}

// ---------- Fotoğraf çerçevesi ----------
function photos(folder) {
  try {
    return fs.readdirSync(String(folder)).filter((f) => /\.(jpe?g|png|webp|gif|bmp)$/i.test(f)).slice(0, 500)
      .map((f) => pathToFileURL(path.join(folder, f)).href);
  } catch { return []; }
}
async function chooseFolder(win) {
  const r = await dialog.showOpenDialog(win, { title: 'Fotoğraf klasörü seç', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
}

module.exports = { disks, uptime, net, gpu, photos, chooseFolder };
