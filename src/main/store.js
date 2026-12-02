// Basit JSON ayar deposu
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const VERSION = 3;

const DEFAULTS = {
  version: VERSION,
  city: 'Mamak',
  clockLang: 'en',
  clockFontUrl: null,
  clockFont: 'default',
  clockScale: 1,
  worldClocks: [
    { name: 'Istanbul', tz: 'Europe/Istanbul' },
    { name: 'Berlin', tz: 'Europe/Berlin' },
    { name: 'Tokyo', tz: 'Asia/Tokyo' },
    { name: 'New York', tz: 'America/New_York' },
  ],
  widgets: { phone: false, eq: false, dock: false, menubar: false, themes: false, gauges: false, lockclock: false, search: true, control: false, vinyl: false, clips: false, greeting: false, hourly: false, sun: false, air: false, prayer: false, moon: false, volume: false, power: false, folders: false, converter: false, password: false, random: false, breathe: false, crypto: false, analog: false, forecast: false, disk: false, network: false, gpu: false, uptime: false, yearbar: false, countdown: false, habits: false, water: false, links: false, calc: false, currency: false, photo: false, workspaces: true, calendar: true, notes: true, todo: true, bigclock: true, weather: true, stats: true, timers: true, categories: true, visualizer: true, clock: false, media: false },
  workspaces: 10,
  widgetPos: {},
  widgetScale: {}, // widget kimliği -> boyut (1 = %100)
  layoutSnap: { grid: true, align: true, size: true },
  color: { preset: 'normal', saturation: 100, brightness: 0, contrast: 100, warmth: 0 },
  taskbarInfo: { enabled: false, items: ['cpu', 'ram', 'net'], offset: 230 },
  music: { provider: 'youtube' },
  clipboard: { enabled: false },
  nvidia: { backup: [], driver: [] },
  games: { auto: false, overlay: true, custom: [], stats: {}, profiles: {} },
  booster: { active: false, auto: false, previousPlan: null, close: [], power: true, memory: true },
  apps: { hidden: [], custom: [] },
  categories: [], // masaüstü kutusundaki gruplar: { id, name, color, items: [{ id, name, path }] }
  showWidgets: true,
  taskbar: { mode: 'own', opacity: 65, color: '#10142080' },
  taskbarMusic: { enabled: true, position: 'left', offset: 12, width: 330, hideWhenIdle: false },
  musicBg: { enabled: false, lyrics: true, video: true },
  island: { enabled: false },
  eq: { gains: [0, 0, 0, 0, 0], preset: 'flat' },
  dock: null, // null: varsayılan uygulamalar
  theme: { accent: null, viz: 'bars' },
  display: { vsync: 'default' },
  flyout: { onTrackChange: false, volumeKeys: true },
  wallpaper: { current: null, favorites: [], rotateMinutes: 0, rotateFavoritesOnly: false },
  autostart: false,
};

const file = () => path.join(app.getPath('userData'), 'settings.json');
let data = null;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function merge(base, patch) {
  const out = { ...base };
  for (const k of Object.keys(patch || {})) {
    out[k] = isObj(base[k]) && isObj(patch[k]) ? merge(base[k], patch[k]) : patch[k];
  }
  return out;
}

// Eski sürüm ayarlarını yeni düzene taşı
function migrate(saved) {
  if (!saved || !Object.keys(saved).length) return saved;
  let s = saved;
  const from = s.version || 1;
  if (from < 2) {
    // sağ panel kaldırıldı, müzik widget'ı hep görünür
    s = { ...s, widgets: { ...s.widgets, weather: false, clock: false, media: false }, widgetPos: {}, taskbarMusic: { ...s.taskbarMusic, hideWhenIdle: false } };
  }
  if (from < 3) {
    // üst çubuk kaldırıldı; çalışma alanları, hava durumu ve zamanlayıcılar ayrı widget oldu
    const { topbar, ...rest } = s;
    const widgetPos = { ...rest.widgetPos };
    for (const k of ['stats', 'categories', 'weather']) delete widgetPos[k];
    s = { ...rest, widgetPos, widgets: { ...rest.widgets, weather: true }, flyout: { ...rest.flyout, onTrackChange: false } };
  }
  return { ...s, version: VERSION };
}
function load() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch {}
  data = merge(DEFAULTS, migrate(saved));
  return data;
}

function write() {
  try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(data, null, 2)); } catch {}
}

let saveTimer = null;

module.exports = {
  all: () => data || load(),
  get: (k) => (data || load())[k],
  set(patch) { data = merge(data || load(), patch); clearTimeout(saveTimer); saveTimer = setTimeout(write, 200); return data; },
  flush() { if (data) { clearTimeout(saveTimer); write(); } },
};
