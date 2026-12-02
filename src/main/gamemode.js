// Oyun takibi: oynama süresi, oyun profiline göre otomatik hızlandırma ve oyun içi gösterge
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { BrowserWindow, screen } = require('electron');
const store = require('./store');
const games = require('./games');
const booster = require('./booster');
const fps = require('./fps');

let current = null; // { game, pid, since, savedAt, autoBoosted }
let overlay = null, gpuProc = null, statTimer = null, focusTimer = null, focus = { pid: null, inGame: false }, gpu = null, lastCpu = null;
let manualOverlay = false;
let misses = 0;
let hooks = { setSettings: () => {}, broadcast: () => {}, topmost: () => {}, foregroundPid: () => 0, windowPids: () => null };

// Genel ayar + oyuna özel profil
function profile(id) {
  const b = store.get('booster');
  const g = store.get('games');
  return { auto: g.auto, overlay: g.overlay, power: b.power, memory: b.memory, priority: true, ...(g.profiles || {})[id] };
}

function saveTime() {
  if (!current) return;
  const now = Date.now();
  const stats = store.get('games').stats || {};
  const old = stats[current.game.id] || { seconds: 0 };
  hooks.setSettings({ games: { stats: { [current.game.id]: { seconds: old.seconds + Math.round((now - current.savedAt) / 1000), last: now } } } });
  current.savedAt = now;
}

async function started(hit) {
  current = { game: hit.game, pid: hit.pid, since: Date.now(), savedAt: Date.now(), autoBoosted: false };
  const p = profile(hit.game.id);
  // uygulama yeniden başlatıldıysa önceki otomatik hızlandırma devralınır, oyun kapanınca geri alınır
  const kept = store.get('booster');
  if (kept.active && kept.auto) current.autoBoosted = true;
  hooks.broadcast('game:current', info());
  if (p.overlay) showOverlay();
  if (!p.auto) return;
  const session = current;
  if (p.priority) games.raisePriority(hit.pid);
  if (p.memory) await booster.trimMemory(hit.pid);
  if (p.power && !store.get('booster').active) {
    const r = await booster.highPerformance();
    if (r.ok) {
      session.autoBoosted = true;
      hooks.setSettings({ booster: { active: true, auto: true, previousPlan: r.previous || store.get('booster').previousPlan } });
      // oyun bu arada kapandıysa hemen geri al
      if (current !== session) restore();
    }
  }
}

async function restore() {
  const b = store.get('booster');
  const ok = b.previousPlan ? await booster.restorePlan(b.previousPlan) : true;
  hooks.setSettings({ booster: { active: false, auto: false, previousPlan: ok ? null : b.previousPlan } });
}

function stopped() {
  saveTime();
  const auto = current?.autoBoosted;
  current = null;
  hooks.broadcast('game:current', null);
  // oyundan çıkınca gösterge (elle açılmış olsa da) kapanır
  manualOverlay = false;
  hideOverlay();
  if (auto) restore();
}

function poll() {
  let hit = null;
  try { hit = games.running(hooks.windowPids()); } catch (e) { console.error('oyun algılama:', e.message); return; }
  const gone = current && (!hit || hit.game.id !== current.game.id);
  // pencere kısa süreliğine kaybolabilir; art arda iki kez görülmezse oyun kapanmış sayılır
  misses = gone ? misses + 1 : 0;
  if (gone && misses >= 2) { misses = 0; stopped(); }
  if (hit && !current) started(hit).catch((e) => console.error('oyun modu:', e.message));
  else if (current && Date.now() - current.savedAt > 60000) saveTime();
}

const info = () => (current ? { id: current.game.id, name: current.game.name, since: current.since } : null);

// ---------- Oyun içi gösterge ----------
function cpuLoad() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const k in c.times) total += c.times[k]; idle += c.times.idle; }
  const prev = lastCpu; lastCpu = { idle, total };
  return prev && total > prev.total ? Math.round(100 * (1 - (idle - prev.idle) / (total - prev.total))) : 0;
}

// Oyun açıkken gösterge yalnızca oyun penceresi öndeyken görünür; oyun yokken elle açılan her yerde durur
function inFront() {
  if (!current) return true;
  const pid = hooks.foregroundPid();
  if (pid !== focus.pid || current.game !== focus.game) focus = { pid, game: current.game, inGame: pid === current.pid || games.belongs(pid, current.game) };
  return focus.inGame;
}
function syncVisibility() {
  if (!overlay || overlay.isDestroyed()) return;
  const want = inFront();
  if (want === overlay.isVisible()) return;
  if (want) { overlay.showInactive(); hooks.topmost(overlay); } else overlay.hide();
}

function showOverlay() {
  if (overlay && !overlay.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().bounds;
  overlay = new BrowserWindow({
    x: wa.x + 12, y: wa.y + 12, width: Math.min(760, wa.width - 24), height: 34, type: 'toolbar', frame: false, transparent: true, resizable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile(path.join(__dirname, '..', 'renderer', 'overlay.html'));
  overlay.once('ready-to-show', () => { syncVisibility(); focusTimer = setInterval(syncVisibility, 200); });

  // Ekran kartı bilgisi yalnızca gösterge açıkken okunur (NVIDIA)
  gpuProc = spawn('nvidia-smi', ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits', '-l', '1'], { windowsHide: true });
  gpuProc.on('error', () => (gpu = null));
  gpuProc.stdout.on('data', (d) => {
    const v = String(d).trim().split('\n').pop().split(',').map(Number);
    if (v.length === 4 && v.every(Number.isFinite)) gpu = { load: v[0], temp: v[1], used: v[2], total: v[3] };
  });
  cpuLoad();
  fps.start();
  statTimer = setInterval(() => {
    if (!overlay || overlay.isDestroyed()) return;
    overlay.webContents.send('overlay:stats', {
      cpu: cpuLoad(), ram: Math.round(100 * (1 - os.freemem() / os.totalmem())), gpu, game: info(),
      // önce oyunun süreci, o kare üretmiyorsa öndeki pencere
      fps: fps.read([current?.pid, hooks.foregroundPid()].filter(Boolean)),
    });
    if (overlay.isVisible()) hooks.topmost(overlay);
  }, 1000);
}

function hideOverlay() {
  if (!overlay) return;
  clearInterval(statTimer);
  clearInterval(focusTimer);
  fps.stop();
  if (gpuProc) { gpuProc.kill(); gpuProc = null; }
  if (overlay && !overlay.isDestroyed()) overlay.destroy();
  overlay = null; gpu = null;
}

function toggleOverlay() {
  if (overlay && !overlay.isDestroyed()) { manualOverlay = false; hideOverlay(); } else { manualOverlay = true; showOverlay(); }
}

function start(h) {
  hooks = h;
  setInterval(poll, 3000);
  // oyun, uygulama kapalıyken bittiyse otomatik hızlandırma geri alınır
  setTimeout(() => { const b = store.get('booster'); if (!current && b.active && b.auto) restore(); }, 15000);
}
function shutdown() {
  saveTime();
  hideOverlay();
}

module.exports = { start, shutdown, toggleOverlay, info, profile };
