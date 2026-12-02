// assets/icon-*.png dosyalarından Windows .ico üretir (PNG sıkıştırmalı girdiler)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets'), sizes = [16, 24, 32, 48, 64, 128, 256];
const pngs = sizes.map((s) => fs.readFileSync(path.join(dir, `icon-${s}.png`)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head[e] = s >= 256 ? 0 : s; head[e + 1] = s >= 256 ? 0 : s;
  head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(off, e + 12);
  off += pngs[i].length;
});
fs.writeFileSync(path.join(dir, 'icon.ico'), Buffer.concat([head, ...pngs]));
console.log('assets/icon.ico yazıldı');
