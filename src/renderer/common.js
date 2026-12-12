// Ortak yardımcılar: ikonlar, medya durumu, biçimlendirme
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="currentColor" ${extra}>${d}</svg>`;
const ICONS = {
  clipboard: svg('<path d="M9 2h6a2 2 0 0 1 2 2h1a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1a2 2 0 0 1 2-2zm0 2v2h6V4zM6 6v14h12V6h-1v2H7V6zm2 5h8v1.8H8zm0 4h6v1.8H8z"/>'),
  play: svg('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1.3"/><rect x="14" y="5" width="4" height="14" rx="1.3"/>'),
  next: svg('<path d="M5 6.2v11.6a1 1 0 0 0 1.55.83L15 13v4.5a1 1 0 0 0 2 0v-11a1 1 0 0 0-2 0V11L6.55 5.37A1 1 0 0 0 5 6.2z"/>'),
  prev: svg('<path d="M19 6.2v11.6a1 1 0 0 1-1.55.83L9 13v4.5a1 1 0 0 1-2 0v-11a1 1 0 0 1 2 0V11l8.45-5.63A1 1 0 0 1 19 6.2z"/>'),
  plus: svg('<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>'),
  close: svg('<path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6 10.6 12 5 6.4z"/>'),
  left: svg('<path d="M14.7 6.3 9 12l5.7 5.7-1.4 1.4L6.2 12l7.1-7.1z"/>'),
  right: svg('<path d="m9.3 6.3 5.7 5.7-5.7 5.7 1.4 1.4 7.1-7.1-7.1-7.1z"/>'),
  pin: svg('<path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/>'),
  drop: svg('<path d="M12 2.7S5 10.4 5 15a7 7 0 0 0 14 0c0-4.6-7-12.3-7-12.3z"/>'),
  umbrella: svg('<path d="M12 2a10 10 0 0 0-10 10h9v7a2 2 0 0 1-4 0H5a4 4 0 0 0 8 0v-7h9A10 10 0 0 0 12 2z"/>'),
  wind: svg('<path d="M3 8h10a3 3 0 1 0-3-3h2a1 1 0 1 1 1 1H3zm0 4h15a3 3 0 1 1-3 3h2a1 1 0 1 0 1-1H3zm0 4h7v2H3z"/>'),
  eye: svg('<path d="M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>'),
  cpu: svg('<path d="M9 2h2v2h2V2h2v2h2a2 2 0 0 1 2 2v2h2v2h-2v2h2v2h-2v2a2 2 0 0 1-2 2h-2v2h-2v-2h-2v2H9v-2H7a2 2 0 0 1-2-2v-2H3v-2h2v-2H3V8h2V6a2 2 0 0 1 2-2h2zm-2 4v12h10V6zm2 2h6v8H9z"/>'),
  ram: svg('<path d="M3 7h18v8h-2v2h-2v-2h-2v2h-2v-2H9v2H7v-2H5v2H3zm3 2v4h2V9zm4 0v4h2V9zm4 0v4h2V9z"/>'),
  battery: svg('<path d="M9 2h6v2h1a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1z"/>'),
  focus: svg('<path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm0-13a5 5 0 1 0 5 5 5 5 0 0 0-5-5zm0 7a2 2 0 1 1 2-2 2 2 0 0 1-2 2z"/>'),
  stopwatch: svg('<path d="M9 1h6v2H9zm10 6.4 1.4-1.4L19 4.6l-1.4 1.4A9 9 0 1 0 21 13a8.9 8.9 0 0 0-2-5.6zM12 20a7 7 0 1 1 7-7 7 7 0 0 1-7 7zm1-12h-2v6h2z"/>'),
  hourglass: svg('<path d="M6 2h12v6l-4 4 4 4v6H6v-6l4-4-4-4zm2 2v3.2l4 4 4-4V4zm4 8.8-4 4V20h8v-3.2z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4.5"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g>'),
  moon: svg('<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z"/>'),
  cloud: svg('<path d="M7 19a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 10a4.5 4.5 0 0 1-.5 9z"/>'),
  rain: svg('<path d="M7 15a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 6a4.5 4.5 0 0 1-.5 9z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  snow: svg('<path d="M7 14a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 5a4.5 4.5 0 0 1-.5 9z"/><circle cx="8" cy="18" r="1.3"/><circle cx="12" cy="20" r="1.3"/><circle cx="16" cy="18" r="1.3"/>'),
  storm: svg('<path d="M7 14a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 5a4.5 4.5 0 0 1-.5 9z"/><path d="M13 13l-3 5h3l-2 4 5-6h-3l2-3z"/>'),
  fog: svg('<path d="M3 9h18v2H3zm2 4h14v2H5zm-2 4h18v2H3zM7 5h10v2H7z"/>'),
  partly: svg('<circle cx="8" cy="8" r="3.5"/><path d="M9 20a4.5 4.5 0 0 1-.5-9 5.8 5.8 0 0 1 11 1.5A3.8 3.8 0 0 1 19 20z"/>'),
  gear: svg('<path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.3 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.3-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5z"/>'),
  star: svg('<path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.6l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z"/>'),
  shuffle: svg('<path d="M17 3l4 4-4 4V8h-2.6l-3 3.4-1.3-1.5L13.5 6H17zM3 6h4.5l9.9 11H17v-3l4 4-4 4v-3h-2.4L4.7 8H3zm0 10h3.8l2.3-2.6 1.3 1.5L7.7 18H3z"/>'),
  music: svg('<path d="M9 3v11.6A3.5 3.5 0 1 0 11 18V8h7V3z"/>'),
  volume: svg('<path d="M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/>'),
  mute: svg('<path d="M3 9v6h4l5 5V4L7 9zm13.6 3L19 9.6 17.6 8.2 15.2 10.6 12.8 8.2 11.4 9.6l2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4z" transform="translate(2 0)"/>'),
  refresh: svg('<path d="M17.6 6.4A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.8-4.2L13 11h7V4z"/>'),
  search: svg('<path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/>'),
  crop: svg('<path d="M4 4h5v2H6v3H4zm11 0h5v5h-2V6h-3zM4 15h2v3h3v2H4zm14 0h2v5h-5v-2h3zm-7-6h2v2h2v2h-2v2h-2v-2H9v-2h2z"/>'),
  dropper: svg('<path d="M20.7 5.6 18.4 3.3a1 1 0 0 0-1.4 0l-3 3-1.9-1.9-1.4 1.4 1.4 1.4L3 16.3V21h4.7l9.1-9.1 1.4 1.4 1.4-1.4-1.9-1.9 3-3a1 1 0 0 0 0-1.4zM6.9 19H5v-1.9l8.1-8.1 1.9 1.9z"/>'),
  mic: svg('<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5.3-3a5.3 5.3 0 0 1-10.6 0H5a7 7 0 0 0 6 6.9V22h2v-3.1a7 7 0 0 0 6-6.9z"/>'),
  micOff: svg('<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5.3-3a5.3 5.3 0 0 1-10.6 0H5a7 7 0 0 0 6 6.9V22h2v-3.1a7 7 0 0 0 6-6.9z"/><path d="M4 3 21 20" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
  wifi: svg('<path d="M12 4C7.3 4 3.1 5.8 0 8.8L12 21 24 8.8C20.9 5.8 16.7 4 12 4z"/>'),
  bluetooth: svg('<path d="M11 2h1l5.7 5.7-4.3 4.3 4.3 4.3L12 22h-1v-7.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5 11 9.6zm2 3.8v3.8l1.9-1.9zm0 8.6v3.8l1.9-1.9z"/>'),
  power: svg('<path d="M11 2h2v10h-2zm6.8 3.2-1.4 1.4A7 7 0 1 1 7.6 6.6L6.2 5.2a9 9 0 1 0 11.6 0z"/>'),
  chevronUp: svg('<path d="m12 8 7 7-1.4 1.4L12 10.8l-5.6 5.6L5 15z"/>'),
  taskview: svg('<path d="M3 5h12v14H3zm14 2h4v10h-4zM5 7v10h8V7z"/>'),
  lock: svg('<path d="M12 2a5 5 0 0 1 5 5v2h2v13H5V9h2V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v2h6V7a3 3 0 0 0-3-3z"/>'),
  logout: svg('<path d="M4 3h9v2H6v14h7v2H4zm12 4 5 5-5 5-1.4-1.4 2.6-2.6H10v-2h7.2l-2.6-2.6z"/>'),
  home: svg('<path d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/>'),
  menu: svg('<path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/>'),
  layout: svg('<path d="M3 3h8v10H3zm10 0h8v6h-8zM3 15h8v6H3zm10-4h8v10h-8z"/>'),
  folder: svg('<path d="M3 5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  topbar: svg('<path d="M3 4h18v16H3zm2 6v8h14v-8z"/>'),
  taskbar: svg('<path d="M3 4h18v16H3zm2 2v8h14V6z"/>'),
  flyout: svg('<path d="M4 4h16v10H4zm2 2v6h12V6zM3 17h18v3H3z"/>'),
  clock: svg('<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v4.6l3.5 2-1 1.7L11 12.8V7z"/>'),
  link: svg('<path d="M10 13a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6 1.4 1.4L14.7 6.2a2 2 0 0 1 2.9 2.9l-3 3a2 2 0 0 1-3-.2zm4-2a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6-1.4-1.4-1.6 1.6a2 2 0 0 1-2.9-2.9l3-3a2 2 0 0 1 3 .2z"/>'),
  file: svg('<path d="M6 2h8l6 6v14H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 2v5h5z"/>'),
  game: svg('<path d="M7 6h10a6 6 0 0 1 6 6l-.6 4a3 3 0 0 1-5.1 1.6L15 15H9l-2.3 2.6A3 3 0 0 1 1.6 16L1 12a6 6 0 0 1 6-6zm0 3v2H5v2h2v2h2v-2h2v-2H9V9zm9 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm2 3.4a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/>'),
  gpu: svg('<path d="M2 5h2v1h17a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8v2H7v-2H4v2H2zm12 3.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 9v5h3V9z"/>'),
  broom: svg('<path d="M19 2l3 3-7 7 1 3-2 2-7-7 2-2 3 1zM6 11l7 7c-2 3-6 4-11 4 1-1 2-2 2-3l-2 1c2-3 2-6 4-9z"/>'),
  rocket: svg('<path d="M14 2c3.5 0 7.5.5 8 1-.0 3.5-.5 7-3 9.5L15 16l-1 5-4-3-4-4-3-4 5-1 3.5-4C12.5 3.5 13 2 14 2zm2 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 16l3 3-5 2z"/>'),
  lyrics: svg('<path d="M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7l-4 3.5V17H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm2 4v1.8h9V8zm0 3.6v1.8h6v-1.8zm11-3.9v4.1a1.6 1.6 0 1 0 1.4 1.6V9.2H19V7.7z"/>'),
  disc: svg('<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>'),
  contrast: svg('<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2v16a8 8 0 0 0 0-16z"/>'),
  bell: svg('<path d="M12 2a6 6 0 0 1 6 6v5l2 3v1H4v-1l2-3V8a6 6 0 0 1 6-6zm-2 17h4a2 2 0 0 1-4 0z"/>'),
  image: svg('<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 13h16l-5-6.5-4 5-2.5-3z"/>'),
};

function weatherIcon(code, isDay = true) {
  if (code === 0 || code === 1) return isDay ? ICONS.sun : ICONS.moon;
  if (code === 2) return ICONS.partly;
  if (code === 3) return ICONS.cloud;
  if (code === 45 || code === 48) return ICONS.fog;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ICONS.snow;
  if (code >= 95) return ICONS.storm;
  if (code >= 51) return ICONS.rain;
  return ICONS.cloud;
}
const WEATHER_TEXT = {
  0: 'açık', 1: 'çoğunlukla açık', 2: 'parçalı bulutlu', 3: 'kapalı', 45: 'sisli', 48: 'kırağılı sis',
  51: 'hafif çisenti', 53: 'çisenti', 55: 'yoğun çisenti', 61: 'hafif yağmur', 63: 'yağmur', 65: 'şiddetli yağmur',
  66: 'dondurucu yağmur', 67: 'dondurucu yağmur', 71: 'hafif kar', 73: 'kar', 75: 'yoğun kar', 77: 'kar taneleri',
  80: 'sağanak', 81: 'sağanak', 82: 'şiddetli sağanak', 85: 'kar sağanağı', 86: 'kar sağanağı', 95: 'gök gürültülü', 96: 'dolu', 99: 'dolu',
};

const pad = (n) => String(n).padStart(2, '0');
const fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Medya durumu aboneliği (konum enterpolasyonu ile)
const Media = {
  state: { hasSession: false }, thumb: null, subs: [],
  async init() {
    const r = await aura.invoke('media:get');
    this.state = r.state || this.state; this.state.receivedAt = Date.now(); this.thumb = r.thumb;
    aura.on('media:state', (s) => { this.state = s; this.state.receivedAt = Date.now(); this.emit(); });
    aura.on('media:thumb', (t) => { this.thumb = t.data; this.emit(); });
    this.emit();
  },
  position() {
    const s = this.state;
    if (!s.hasSession) return 0;
    let p = s.position || 0;
    if (s.status === 'Playing') p += (Date.now() - (s.updatedAt && s.updatedAt > 1e12 && Math.abs(Date.now() - s.updatedAt) < 6 * 3600e3 ? s.updatedAt : s.receivedAt)) / 1000;
    return s.duration ? Math.min(p, s.duration) : p;
  },
  on(fn) { this.subs.push(fn); },
  emit() { this.subs.forEach((f) => f(this.state, this.thumb)); },
  cmd(c) { aura.send('media:cmd', c); },
};

// Uygulama simgesi (gelene kadar yedek ikon)
const iconMemo = new Map();
function paintIcon(el, item) {
  el.innerHTML = ICONS.file;
  if (!iconMemo.has(item.path)) iconMemo.set(item.path, aura.invoke('item:icon', item.path));
  iconMemo.get(item.path).then((src) => { if (src) el.innerHTML = `<img src="${src}" draggable="false">`; else iconMemo.delete(item.path); });
}
function appLabel(id = '') {
  const s = id.toLowerCase();
  if (s.includes('spotify')) return 'Spotify';
  if (s.includes('com.cyaturn.desk') || s.includes('electron')) return 'Cyaturn Desk';
  if (s.includes('chrome')) return 'Chrome';
  if (s.includes('msedge')) return 'Edge';
  if (s.includes('firefox') || s.includes('308046b0af4a39cb')) return 'Firefox';
  if (s.includes('zunemusic') || s.includes('media')) return 'Medya Oynatıcı';
  if (s.includes('vlc')) return 'VLC';
  return id.split('!')[0].replace(/\.exe$/i, '').split('.').pop() || 'Medya';
}

// Tema rengi (Temalar widget'ı): tüm Cyaturn Desk pencereleri aynı vurgu rengini kullanır
(() => {
  if (!window.aura?.invoke) return;
  const set = (s) => {
    const a = s?.theme?.accent;
    if (a && /^#[0-9a-f]{6}$/i.test(a)) document.documentElement.style.setProperty('--accent', a);
    else document.documentElement.style.removeProperty('--accent');
  };
  aura.invoke('settings:get').then(set).catch(() => {});
  aura.on('settings', set);
})();
