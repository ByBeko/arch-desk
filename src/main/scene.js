// Wallpaper Engine "scene.pkg" paketinden ana görseli çıkarır (PKG + TEX biçimleri)
const fs = require('fs');

class Reader {
  constructor(buf) { this.b = buf; this.p = 0; }
  int() { const v = this.b.readInt32LE(this.p); this.p += 4; return v; }
  bytes(n) {
    if (n < 0 || this.p + n > this.b.length) throw new Error('dosya bozuk');
    const v = this.b.subarray(this.p, this.p + n); this.p += n; return v;
  }
  sized() { return this.bytes(this.int()).toString('utf8'); }
  zstr() {
    const end = this.b.indexOf(0, this.p);
    if (end < 0) throw new Error('dosya bozuk');
    const v = this.b.toString('latin1', this.p, end); this.p = end + 1; return v;
  }
}

function readPackage(file) {
  const r = new Reader(fs.readFileSync(file));
  if (!r.sized().startsWith('PKGV')) throw new Error('paket tanınmadı');
  const count = r.int();
  const entries = [];
  for (let i = 0; i < count; i++) entries.push({ name: r.sized(), offset: r.int(), length: r.int() });
  const base = r.p;
  return entries.map((e) => ({ name: e.name, data: () => r.b.subarray(base + e.offset, base + e.offset + e.length) }));
}

// LZ4 blok açma
function lz4(src, size) {
  const out = Buffer.alloc(size);
  let s = 0, d = 0;
  const more = (n) => { if (n === 15) { let x; do { x = src[s++]; n += x; } while (x === 255); } return n; };
  while (s < src.length) {
    const token = src[s++];
    const lit = more(token >> 4);
    src.copy(out, d, s, s + lit); s += lit; d += lit;
    if (s >= src.length) break;
    const offset = src[s] | (src[s + 1] << 8); s += 2;
    const len = more(token & 15) + 4;
    if (!offset || offset > d) throw new Error('sıkıştırma bozuk');
    for (let i = 0; i < len; i++, d++) out[d] = out[d - offset];
  }
  return out;
}

// DXT1/3/5 -> BGRA
function dxt(data, w, h, kind) {
  const out = Buffer.alloc(w * h * 4);
  const c565 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
  let p = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    let alpha = null;
    if (kind === 5) {
      const a0 = data[p], a1 = data[p + 1];
      const table = [a0, a1];
      if (a0 > a1) for (let i = 1; i < 7; i++) table.push(((7 - i) * a0 + i * a1) / 7);
      else { for (let i = 1; i < 5; i++) table.push(((5 - i) * a0 + i * a1) / 5); table.push(0, 255); }
      const lo = data.readUIntLE(p + 2, 3), hi = data.readUIntLE(p + 5, 3);
      alpha = (i) => table[((i < 8 ? lo : hi) >> (3 * (i % 8))) & 7];
      p += 8;
    } else if (kind === 3) {
      const q = p;
      alpha = (i) => ((data[q + (i >> 1)] >> ((i & 1) * 4)) & 15) * 17;
      p += 8;
    }
    const c0 = data.readUInt16LE(p), c1 = data.readUInt16LE(p + 2), bits = data.readUInt32LE(p + 4);
    p += 8;
    const a = c565(c0), b = c565(c1);
    const four = kind !== 1 || c0 > c1;
    const pal = [a, b,
      a.map((v, i) => (four ? (2 * v + b[i]) / 3 : (v + b[i]) / 2)),
      four ? a.map((v, i) => (v + 2 * b[i]) / 3) : [0, 0, 0]];
    for (let i = 0; i < 16; i++) {
      const x = bx + (i % 4), y = by + (i >> 2);
      if (x >= w || y >= h) continue;
      const c = pal[(bits >>> (2 * i)) & 3], o = (y * w + x) * 4;
      out[o] = c[2]; out[o + 1] = c[1]; out[o + 2] = c[0]; out[o + 3] = alpha ? alpha(i) : 255;
    }
  }
  return out;
}

function readTexture(buf) {
  const r = new Reader(buf);
  if (r.zstr() !== 'TEXV0005' || r.zstr() !== 'TEXI0001') throw new Error('doku tanınmadı');
  const format = r.int(); r.int();
  r.int(); r.int();
  const width = r.int(), height = r.int(); r.int();
  const version = Number(r.zstr().slice(4));
  const images = r.int();
  let fif = -1, video = false;
  if (version >= 3) fif = r.int();
  if (version === 4) video = r.int() === 1;
  if (images < 1) throw new Error('doku boş');
  r.int(); // mip sayısı: yalnızca ilki (en büyüğü) okunur
  if (version === 4 && video) { r.int(); r.int(); r.zstr(); r.int(); }
  const w = r.int(), h = r.int();
  let compressed = 0, size = 0;
  if (version >= 2) { compressed = r.int(); size = r.int(); }
  let data = r.bytes(r.int());
  if (compressed === 1) data = lz4(data, size);
  return { format, fif, width, height, w, h, data };
}

// { ext, buffer } ya da { bgra, width, height } döndürür
function decode(tex) {
  const d = tex.data;
  if (d.length > 8 && d.readUInt32BE(0) === 0x89504e47) return { ext: '.png', buffer: d };
  if (d.length > 3 && d[0] === 0xff && d[1] === 0xd8) return { ext: '.jpg', buffer: d };
  if (d.length > 12 && d.toString('latin1', 4, 8) === 'ftyp') return { ext: '.mp4', buffer: d };
  const { w, h } = tex;
  let full;
  if (tex.format === 0 && d.length >= w * h * 4) {
    full = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) { full[i] = d[i + 2]; full[i + 1] = d[i + 1]; full[i + 2] = d[i]; full[i + 3] = d[i + 3]; }
  } else if (tex.format === 4) full = dxt(d, w, h, 5);
  else if (tex.format === 6) full = dxt(d, w, h, 3);
  else if (tex.format === 7) full = dxt(d, w, h, 1);
  else throw new Error('desteklenmeyen doku biçimi');
  // doku dolgusunu kırp ve arka planı opak yap
  const cw = Math.min(w, tex.width || w), ch = Math.min(h, tex.height || h);
  const out = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) full.copy(out, y * cw * 4, y * w * 4, (y * w + cw) * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return { bgra: out, width: cw, height: ch };
}

const HELPER = /mask|normal|noise|util|effects?\/|particle|gradient|flow|phase|_map/i;

// En büyük (yardımcı olmayan) dokuyu seçer
function mainImage(pkgFile) {
  const textures = [];
  for (const e of readPackage(pkgFile)) {
    if (!/\.tex$/i.test(e.name) || HELPER.test(e.name)) continue;
    try {
      const r = new Reader(e.data());
      r.zstr(); r.zstr(); r.int(); r.int(); r.int(); r.int();
      textures.push({ e, area: r.int() * r.int() });
    } catch {}
  }
  textures.sort((a, b) => b.area - a.area);
  for (const t of textures.slice(0, 6)) {
    if (t.area < 640 * 360) break;
    try { return decode(readTexture(t.e.data())); } catch (err) { if (process.env.AURA_DEBUG) console.error(t.e.name, err.message); }
  }
  return null;
}

module.exports = { mainImage };
