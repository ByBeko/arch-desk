// Şeffaf görev çubuğu. 'own': yarı saydamlık (win32.js, ek program gerekmez).
// Tam şeffaf / renkli / bulanık / akrilik: kurulu TranslucentTB arka planda motor olarak kullanılır;
// ayarı Cyaturn Desk yazar, programı kendisi başlatır ve tepsi simgesini gizler.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { app } = require('electron');

const FAMILY = '28017CharlesMilette.TranslucentTB_v826wp6bftszj';
const ACCENT = { off: 'normal', own: 'normal', clear: 'clear', tint: 'clear', blur: 'blur', acrylic: 'acrylic' };

const dir = () => path.join(process.env.LOCALAPPDATA, 'Packages', FAMILY);
const installed = () => fs.existsSync(dir());
const configFile = () => path.join(dir(), 'RoamingState', 'settings.json');

function writeConfig(mode, color) {
  const file = configFile();
  let raw = null, cfg = {};
  try {
    raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    cfg = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ''));
  } catch {
    if (raw !== null) return false; // okunamayan dosyanın üzerine yazma
  }
  const accent = ACCENT[mode] || 'normal';
  const tint = mode === 'tint' || mode === 'blur' || mode === 'acrylic' ? color : '#00000000';
  const cur = cfg.desktop_appearance || {};
  // Cyaturn Desk yönetirken ayrı bir tepsi simgesi gösterilmez; yönetmiyorken eski haline döner
  const managed = NEEDS_TTB.has(mode);
  if (cur.accent === accent && cur.color === tint && !!cfg.hide_tray === managed) return true;
  if (raw !== null) {
    const backup = path.join(app.getPath('userData'), 'translucenttb-yedek.json');
    if (!fs.existsSync(backup)) fs.writeFileSync(backup, raw);
  }
  cfg.desktop_appearance = { show_peek: true, show_line: false, blur_radius: 9, ...cur, accent, color: tint };
  cfg.hide_tray = managed;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '// See https://TranslucentTB.github.io/config for more information\n' + JSON.stringify(cfg, null, 2));
  return true;
}

function ensureRunning() {
  execFile('tasklist', ['/FI', 'IMAGENAME eq TranslucentTB.exe', '/NH'], { windowsHide: true }, (err, out) => {
    if (err || /TranslucentTB\.exe/i.test(out)) return;
    spawn('explorer.exe', [`shell:AppsFolder\\${FAMILY}!TranslucentTB`], { detached: true, stdio: 'ignore' }).unref();
  });
}

const NEEDS_TTB = new Set(['clear', 'tint', 'blur', 'acrylic']);

function apply(mode, color) {
  if (!installed()) return;
  try { if (writeConfig(mode, color) && NEEDS_TTB.has(mode)) ensureRunning(); } catch (e) { console.error('TranslucentTB', e.message); }
}

module.exports = { apply, installed };
