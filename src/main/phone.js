// Telefonla dosya alışverişi: aynı Wi‑Fi ağındaki telefon QR kodu okutup bir sayfa açar.
// Sayfadan bilgisayardaki paylaşılan dosyalar indirilir, telefondan gönderilenler İndirilenler'e kaydedilir.
// Adres rastgele bir anahtar içerir, yalnızca yerel ağda dinlenir ve 15 dakika kullanılmazsa kapanır.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');
const QRCode = require('qrcode');

const IDLE_MS = 15 * 60 * 1000;
const MAX_UPLOAD = 4 * 1024 * 1024 * 1024; // 4 GB
let server = null, token = null, files = [], url = null, qr = null, idleTimer = null, onEvent = () => {};

function lanAddress() {
  const all = Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal);
  // önce özel ağ adresleri (ev / ofis Wi‑Fi)
  return (all.find((a) => /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address)) || all[0])?.address || null;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const size = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

function page() {
  const list = files.length
    ? files.map((f, i) => `<a class="f" href="f/${i}" download><b>${esc(f.name)}</b><small>${size(f.size)} · indir</small></a>`).join('')
    : '<p class="e">Bilgisayardan paylaşılan dosya yok.</p>';
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cyaturn Desk</title><style>
body{margin:0;font:16px system-ui,sans-serif;background:#0d0f16;color:#fff;padding:22px}h1{font-size:22px;margin:0 0 4px}p{color:#aab}
.f{display:flex;flex-direction:column;gap:3px;padding:14px;margin:8px 0;border-radius:14px;background:#1b1f2d;color:#fff;text-decoration:none}.f small{color:#9ab}
.e{padding:10px 0}label{display:block;margin-top:22px;padding:18px;border-radius:14px;background:#a8c7ff;color:#111;text-align:center;font-weight:600}
input{display:none}#s{margin-top:12px;color:#cde}</style></head><body>
<h1>Cyaturn Desk</h1><p>Bilgisayarla dosya alışverişi</p><h3>Bilgisayardan</h3>${list}
<h3>Bilgisayara gönder</h3><label>Dosya seç ve gönder<input id="i" type="file" multiple></label><div id="s"></div>
<script>
const s=document.getElementById('s');
document.getElementById('i').onchange=async(e)=>{for(const f of e.target.files){s.textContent=f.name+' gönderiliyor…';
const r=await fetch('up',{method:'POST',headers:{'x-name':encodeURIComponent(f.name)},body:f}).catch(()=>null);
s.textContent=r&&r.ok?f.name+' gönderildi ✓':f.name+' gönderilemedi';}e.target.value='';};
</script></body></html>`;
}

function uniquePath(dir, name) {
  const safe = path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'dosya';
  const ext = path.extname(safe), base = safe.slice(0, safe.length - ext.length);
  let p = path.join(dir, safe), n = 1;
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${n++})${ext}`);
  return p;
}

function touch() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(stop, IDLE_MS);
}

function handle(req, res) {
  const prefix = `/${token}/`;
  if (!req.url.startsWith(prefix)) { res.writeHead(404); return res.end(); }
  touch();
  const rest = req.url.slice(prefix.length).split('?')[0];
  if (req.method === 'GET' && rest === '') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(page());
  }
  const m = /^f\/(\d+)$/.exec(rest);
  if (req.method === 'GET' && m && files[+m[1]]) {
    const f = files[+m[1]];
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': f.size, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` });
    fs.createReadStream(f.path).on('error', () => res.destroy()).pipe(res);
    onEvent({ type: 'sent', name: f.name });
    return;
  }
  if (req.method === 'POST' && rest === 'up') {
    let name = 'dosya';
    try { name = decodeURIComponent(req.headers['x-name'] || 'dosya'); } catch {}
    const dest = uniquePath(app.getPath('downloads'), name);
    let got = 0, failed = false;
    const out = fs.createWriteStream(dest);
    req.on('data', (c) => { got += c.length; if (got > MAX_UPLOAD && !failed) { failed = true; req.destroy(); out.destroy(); fs.rm(dest, () => {}); } });
    req.pipe(out);
    out.on('finish', () => {
      if (failed) return;
      res.writeHead(200); res.end('ok');
      onEvent({ type: 'received', name: path.basename(dest), path: dest });
    });
    out.on('error', () => { res.writeHead(500); res.end(); });
    return;
  }
  res.writeHead(404); res.end();
}

// paths: paylaşılacak dosyalar (boş olabilir: yalnızca telefondan alma)
async function start(paths = []) {
  stop();
  const ip = lanAddress();
  if (!ip) return { ok: false, error: 'Bilgisayar bir ağa bağlı değil.' };
  files = paths.filter((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } })
    .map((p) => ({ path: p, name: path.basename(p), size: fs.statSync(p).size }));
  token = crypto.randomBytes(12).toString('hex');
  server = http.createServer(handle);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, ip, resolve); }).catch(() => (server = null));
  if (!server) return { ok: false, error: 'Bağlantı açılamadı.' };
  url = `http://${ip}:${server.address().port}/${token}/`;
  qr = await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#000000', light: '#ffffff' } });
  touch();
  return state();
}

function stop() {
  clearTimeout(idleTimer);
  if (server) { try { server.close(); server.closeAllConnections?.(); } catch {} }
  server = null; token = null; url = null; qr = null; files = [];
  onEvent({ type: 'state' });
}

const state = () => ({ ok: true, active: !!server, url, qr, files: files.map((f) => ({ name: f.name, size: f.size })) });

module.exports = { start, stop, state, onEvent: (fn) => (onEvent = fn) };
