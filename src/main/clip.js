// Pano geçmişi: kopyalanan metinler yalnızca bu bilgisayarda, Windows hesabına bağlı şifreyle saklanır
const fs = require('fs');
const path = require('path');
const { app, clipboard, safeStorage } = require('electron');

const MAX_ITEMS = 300;
const MAX_LENGTH = 100000; // daha uzun metinler kaydedilmez (yarım kopya olmasın)
// parola yöneticilerinin "bunu kaydetme" işaretleri
const SKIP_FORMATS = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore'];

let items = null; // { id, text, time, pinned }, en yenisi başta
let timer = null, saveTimer = null, win32 = null, lastSeq = null, lastText = null, nextId = 1;
let onChange = () => {};

const file = () => path.join(app.getPath('userData'), 'clipboard.dat');

function load() {
  if (items) return items;
  items = [];
  try { items = JSON.parse(safeStorage.decryptString(fs.readFileSync(file()))); } catch {}
  nextId = items.reduce((m, i) => Math.max(m, i.id), 0) + 1;
  return items;
}
function write() {
  clearTimeout(saveTimer); saveTimer = null;
  // şifreleme yoksa diske yazılmaz, geçmiş yalnızca bellekte kalır
  if (!items || !safeStorage.isEncryptionAvailable()) return;
  try { fs.writeFileSync(file(), safeStorage.encryptString(JSON.stringify(items))); } catch (e) { console.error('pano geçmişi:', e.message); }
}
function changed() {
  clearTimeout(saveTimer); saveTimer = setTimeout(write, 500);
  onChange();
}

function add(text) {
  load();
  const old = items.find((i) => i.text === text);
  const item = old ? { ...old, time: Date.now() } : { id: nextId++, text, time: Date.now(), pinned: false };
  items = [item, ...items.filter((i) => i !== old)];
  // sınır aşılınca sabitlenmemiş en eskiler düşer
  for (let i = items.length - 1; i >= 0 && items.length > MAX_ITEMS; i--) if (!items[i].pinned) items.splice(i, 1);
  changed();
}

function isPrivate() {
  if (win32 && SKIP_FORMATS.some((f) => win32.hasClipboardFormat(f))) return true;
  if (win32 && win32.hasClipboardFormat('CanIncludeInClipboardHistory')) {
    const b = clipboard.readBuffer('CanIncludeInClipboardHistory');
    return !b.length || b[0] === 0;
  }
  return false;
}

function poll() {
  try {
    // sıra numarası değişmediyse pano hiç okunmaz
    const seq = win32 ? win32.clipboardSeq() : null;
    if (seq !== null && seq === lastSeq) return;
    if (isPrivate()) { lastSeq = seq; lastText = null; return; }
    const text = clipboard.readText();
    // pano o an başka program tarafından açık olabilir: boş okunursa sonraki turda yeniden denenir
    if (!text && clipboard.availableFormats().includes('text/plain')) return;
    lastSeq = seq;
    if (seq === null && text === lastText) return;
    lastText = text;
    if (text.trim() && text.length <= MAX_LENGTH) add(text);
  } catch (e) { console.error('pano okunamadı:', e.message); }
}

// açılınca panoda o an duran metin kaydedilmez, yalnızca sonraki kopyalar
function skipCurrent() {
  lastSeq = win32 ? win32.clipboardSeq() : null;
  lastText = win32 ? null : clipboard.readText();
}

function setEnabled(on) {
  if (on && !timer) { load(); skipCurrent(); timer = setInterval(poll, 600); }
  if (!on && timer) { clearInterval(timer); timer = null; }
}

// geçmişe girmemesi gereken metinler (üretilen parola gibi)
function writeSilently(text) {
  clipboard.writeText(text);
  skipCurrent();
}

module.exports = {
  start(w, listener) { win32 = w; onChange = listener; },
  setEnabled,
  writeSilently,
  list(query = '', limit = MAX_ITEMS) {
    const q = String(query).toLocaleLowerCase('tr');
    const all = load();
    const found = q ? all.filter((i) => i.text.toLocaleLowerCase('tr').includes(q)) : all;
    const sorted = [...found.filter((i) => i.pinned), ...found.filter((i) => !i.pinned)];
    return { total: all.length, found: found.length, items: sorted.slice(0, limit).map((i) => ({ id: i.id, time: i.time, pinned: i.pinned, length: i.text.length, preview: i.text.slice(0, 400) })) };
  },
  text: (id) => load().find((i) => i.id === id)?.text ?? null,
  copy(id) {
    const item = load().find((i) => i.id === id);
    if (!item) return false;
    writeSilently(item.text);
    add(item.text);
    return true;
  },
  pin(id) { const item = load().find((i) => i.id === id); if (item) { item.pinned = !item.pinned; changed(); } },
  remove(id) { items = load().filter((i) => i.id !== id); changed(); },
  clear() { items = load().filter((i) => i.pinned); changed(); write(); },
  flush() { if (saveTimer) write(); },
};
