let settings = {};
const LS = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};

// İkonları yerleştir
$$('[data-i]').forEach((el) => (el.innerHTML = ICONS[el.dataset.i]));
$$('.pin').forEach((el) => (el.innerHTML = ICONS.pin));
$('#cal-prev').innerHTML = ICONS.left; $('#cal-next').innerHTML = ICONS.right;
$('#note-add').innerHTML = ICONS.plus; $('#todo-add').innerHTML = ICONS.plus;
$('[data-cmd=prev]').innerHTML = ICONS.prev; $('[data-cmd=next]').innerHTML = ICONS.next;
$('.m-noart').innerHTML = ICONS.music;

// ---------- Takvim ----------
let calOffset = 0;
function renderCalendar() {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + calOffset, 1);
  const title = base.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  $('#cal-title').textContent = title.charAt(0).toLocaleUpperCase('tr-TR') + title.slice(1);
  const wd = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
  let html = wd.map((d) => `<div class="wd">${d}</div>`).join('');
  const startDow = (base.getDay() + 6) % 7;
  const start = new Date(base); start.setDate(1 - startDow);
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i >= 35 && d.getMonth() !== base.getMonth()) break;
    const cls = ['d'];
    if (d.getMonth() !== base.getMonth()) cls.push('other');
    if (d.toDateString() === now.toDateString()) cls.push('today');
    if (i % 7 >= 5) cls.push('weekend');
    html += `<div class="${cls.join(' ')}"><span>${d.getDate()}</span></div>`;
  }
  $('#cal-grid').innerHTML = html;
}
$('#cal-prev').onclick = () => { calOffset--; renderCalendar(); };
$('#cal-next').onclick = () => { calOffset++; renderCalendar(); };
$('#cal-title').ondblclick = () => { calOffset = 0; renderCalendar(); };

// ---------- Notlar ----------
let notes = LS.get('notes', []);
function renderNotes() {
  const list = $('#note-list');
  list.innerHTML = '';
  notes.forEach((n, i) => {
    const el = document.createElement('div');
    el.className = 'note';
    el.innerHTML = `<textarea rows="1" placeholder="Not yaz…"></textarea><button class="del">${ICONS.close}</button>`;
    const ta = $('textarea', el);
    ta.value = n.text;
    ta.oninput = () => { notes[i].text = ta.value; LS.set('notes', notes); };
    $('.del', el).onclick = () => { notes.splice(i, 1); LS.set('notes', notes); renderNotes(); };
    list.appendChild(el);
  });
}
$('#note-add').onclick = () => {
  notes.unshift({ text: '', at: Date.now() }); LS.set('notes', notes); renderNotes();
  setTimeout(() => $('#note-list textarea')?.focus(), 30);
};

// ---------- Yapılacaklar ----------
let todos = LS.get('todos', []);
function renderTodos() {
  const list = $('#todo-list');
  list.innerHTML = '';
  todos.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'todo-item' + (t.done ? ' done' : '');
    el.innerHTML = `<button class="chk">${t.done ? '✓' : ''}</button><span class="txt"></span><button class="del">${ICONS.close}</button>`;
    $('.txt', el).textContent = t.text;
    $('.chk', el).onclick = () => { todos[i].done = !todos[i].done; LS.set('todos', todos); renderTodos(); };
    $('.del', el).onclick = () => { todos.splice(i, 1); LS.set('todos', todos); renderTodos(); };
    list.appendChild(el);
  });
}
const todoInput = $('#todo-input');
$('#todo-add').onclick = () => { todoInput.hidden = !todoInput.hidden; if (!todoInput.hidden) todoInput.focus(); };
todoInput.onkeydown = (e) => {
  if (e.key === 'Enter' && todoInput.value.trim()) { todos.push({ text: todoInput.value.trim(), done: false }); todoInput.value = ''; LS.set('todos', todos); renderTodos(); }
  if (e.key === 'Escape') { todoInput.value = ''; todoInput.hidden = true; }
};

// ---------- Saatler ----------
const EN_DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const TR_DAYS = ['PAZAR', 'PAZARTESİ', 'SALI', 'ÇARŞAMBA', 'PERŞEMBE', 'CUMA', 'CUMARTESİ'];
const EN_MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const TR_MON = ['OCA', 'ŞUB', 'MAR', 'NİS', 'MAY', 'HAZ', 'TEM', 'AĞU', 'EYL', 'EKİ', 'KAS', 'ARA'];

function tzOffset(tz, at) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(at).find((x) => x.type === 'timeZoneName');
  return (p?.value || 'GMT').replace('GMT', 'UTC').replace(/^UTC$/, 'UTC+0');
}

let lastDay = -1;
function tickClocks() {
  const now = new Date();
  const tr = settings.clockLang === 'tr';
  $('#bc-day').textContent = (tr ? TR_DAYS : EN_DAYS)[now.getDay()];
  $('#bc-date').textContent = `${now.getDate()} ${(tr ? TR_MON : EN_MON)[now.getMonth()]} ${now.getFullYear()}`;
  $('#bc-time').textContent = `-${pad(now.getHours())}:${pad(now.getMinutes())}-`;

  $('#c-time').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const ds = now.toLocaleDateString('tr-TR', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  $('#c-date').textContent = ds;

  if (!$('#clock').hidden) $('#wc-grid').innerHTML = (settings.worldClocks || []).slice(0, 6).map((c) => {
    let t = '--:--', h = 12;
    try {
      t = now.toLocaleTimeString('tr-TR', { timeZone: c.tz, hour: '2-digit', minute: '2-digit' });
      h = +t.slice(0, 2);
    } catch {}
    return `<div class="wc"><div class="top"><span>${esc(c.name)}</span><small>${tzOffset(c.tz, now)}</small></div>
      <div class="bot"><b>${t}</b><span>${h >= 6 && h < 19 ? ICONS.sun : ICONS.moon}</span></div></div>`;
  }).join('');

  if (now.getDate() !== lastDay) { lastDay = now.getDate(); renderCalendar(); }
}

// ---------- Hava durumu (Open-Meteo, anahtarsız) ----------
let geo = null;
async function loadWeather() {
  try {
    const city = settings.city || 'Istanbul';
    if (!geo || geo.query !== city) {
      const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`).then((r) => r.json());
      if (!g.results?.length) { $('#w-desc').textContent = 'şehir bulunamadı'; return; }
      geo = { query: city, ...g.results[0] };
    }
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}` +
      '&current=temperature_2m,weather_code,is_day&timezone=auto';
    const w = await fetch(u).then((r) => r.json());
    const c = w.current;
    $('#w-temp').textContent = `${Math.round(c.temperature_2m)}°C`;
    $('#w-desc').textContent = WEATHER_TEXT[c.weather_code] || '';
    $('#w-icon').innerHTML = weatherIcon(c.weather_code, !!c.is_day);
    $('#w-city').textContent = geo.name;
    $('#c-city').textContent = geo.name;
  } catch (e) {
    $('#w-desc').textContent = 'bağlantı yok';
  }
}

// ---------- Medya ----------
function renderMedia(s, thumb) {
  const box = $('#media');
  if (!s.hasSession || !s.title) { box.setAttribute('data-empty', ''); return; }
  box.removeAttribute('data-empty');
  $('#m-title').textContent = s.title;
  $('#m-artist').textContent = s.artist || s.album || '';
  $('#m-app').textContent = appLabel(s.app);
  $('#m-play').innerHTML = s.status === 'Playing' ? ICONS.pause : ICONS.play;
  const art = $('#m-art');
  art.style.backgroundImage = thumb ? `url("${thumb}")` : '';
  art.classList.toggle('has-art', !!thumb);
}
$$('#media [data-cmd]').forEach((b) => (b.onclick = () => Media.cmd(b.dataset.cmd)));
$('.m-bar').onclick = (e) => {
  const s = Media.state; if (!s.duration) return;
  const r = e.currentTarget.getBoundingClientRect();
  Media.cmd('seek ' + (((e.clientX - r.left) / r.width) * s.duration).toFixed(1));
};
function tickMedia() {
  const s = Media.state; if (!s.hasSession || covered || $('#media').hidden) return;
  const p = Media.position();
  $('#m-pos').textContent = fmtTime(p);
  $('#m-dur').textContent = fmtTime(s.duration);
  $('#m-fill').style.width = s.duration ? `${(100 * p) / s.duration}%` : '0';
}

// ---------- Sistem ----------
aura.on('sys', (d) => {
  $('#t-cpu b').textContent = d.cpu + '%';
  $('#t-ram b').textContent = d.ram + '%';
  $('#t-ram').title = `${d.ramUsedGb} / ${d.ramTotalGb} GB`;
});
if (navigator.getBattery) navigator.getBattery().then((b) => {
  const upd = () => {
    const desktopPc = b.charging && b.level === 1 && b.chargingTime === 0;
    $('#t-bat').hidden = desktopPc;
    $('#t-bat b').textContent = Math.round(b.level * 100) + '%';
    $('#t-bat small').textContent = b.charging ? 'Şarjda' : 'Pil';
    // adada pil bildirimi: şarja takılınca ve %20'nin altına düşünce
    const lvl = Math.round(b.level * 100);
    if (!desktopPc && upd.prev && b.charging && !upd.prev.charging) aura.send('island:notify', { title: 'Şarj oluyor', body: `%${lvl}`, icon: 'battery' });
    if (!desktopPc && upd.prev && !b.charging && lvl <= 20 && upd.prev.level > 20) aura.send('island:notify', { title: 'Pil azaldı', body: `%${lvl} kaldı`, icon: 'battery' });
    upd.prev = { charging: b.charging, level: lvl };
  };
  upd(); ['levelchange', 'chargingchange', 'chargingtimechange'].forEach((ev) => b.addEventListener(ev, upd));
});

// ---------- Odak / Kronometre / Geri sayım ----------
const timers = LS.get('timers', { focusLen: 25 * 60, focusLeft: 25 * 60, focusRun: null, swAcc: 0, swRun: null, cdLeft: 0, cdRun: null });
const saveTimers = () => LS.set('timers', timers);
const left = (rem, run) => (run ? rem - (Date.now() - run) / 1000 : rem);
function notify(title, body) {
  try { new Notification(title, { body, silent: false }); } catch {}
  aura.send('island:notify', { title, body, icon: 'clock' });
}

$('#t-focus').onclick = () => {
  if (timers.focusRun) { timers.focusLeft = left(timers.focusLeft, timers.focusRun); timers.focusRun = null; }
  else { if (timers.focusLeft <= 0) timers.focusLeft = timers.focusLen; timers.focusRun = Date.now(); }
  saveTimers(); tickTimers();
};
$('#t-focus').oncontextmenu = () => { timers.focusRun = null; timers.focusLeft = timers.focusLen; saveTimers(); tickTimers(); };
$('#t-focus').onwheel = (e) => {
  if (timers.focusRun) return;
  timers.focusLen = Math.min(120 * 60, Math.max(5 * 60, timers.focusLen + (e.deltaY < 0 ? 300 : -300)));
  timers.focusLeft = timers.focusLen; saveTimers(); tickTimers();
};
$('#t-sw').onclick = () => {
  if (timers.swRun) { timers.swAcc += (Date.now() - timers.swRun) / 1000; timers.swRun = null; } else timers.swRun = Date.now();
  saveTimers(); tickTimers();
};
$('#t-sw').oncontextmenu = () => { timers.swAcc = 0; timers.swRun = null; saveTimers(); tickTimers(); };
$('#t-cd').onclick = (e) => {
  const add = e.target.closest('[data-add]');
  if (add) { timers.cdLeft = left(timers.cdLeft, timers.cdRun) + +add.dataset.add; if (timers.cdRun) timers.cdRun = Date.now(); saveTimers(); return tickTimers(); }
  if (timers.cdRun) { timers.cdLeft = left(timers.cdLeft, timers.cdRun); timers.cdRun = null; }
  else if (timers.cdLeft > 0) timers.cdRun = Date.now();
  saveTimers(); tickTimers();
};
$('#t-cd').oncontextmenu = () => { timers.cdLeft = 0; timers.cdRun = null; saveTimers(); tickTimers(); };

function tickTimers() {
  let f = left(timers.focusLeft, timers.focusRun);
  if (timers.focusRun && f <= 0) { timers.focusRun = null; timers.focusLeft = 0; f = 0; saveTimers(); notify('Odak süresi bitti', 'Biraz mola ver ☕'); }
  $('#t-focus b').textContent = fmtTime(Math.ceil(f));
  $('#t-focus').classList.toggle('running', !!timers.focusRun);
  const sw = timers.swAcc + (timers.swRun ? (Date.now() - timers.swRun) / 1000 : 0);
  $('#t-sw b').textContent = fmtTime(sw);
  $('#t-sw').classList.toggle('running', !!timers.swRun);
  let c = left(timers.cdLeft, timers.cdRun);
  if (timers.cdRun && c <= 0) { timers.cdRun = null; timers.cdLeft = 0; c = 0; saveTimers(); notify('Geri sayım bitti', 'Süre doldu ⏰'); }
  $('#t-cd b').textContent = fmtTime(Math.ceil(c));
  $('#t-cd').classList.toggle('running', !!timers.cdRun);
}
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- Ses görselleştirici (sistem sesi loopback) ----------
let vizStop = null;
let covered = false;
aura.on('desktop:covered', (v) => (covered = v));
async function startViz() {
  if (vizStop) return;
  const canvas = $('#viz'), ctx = canvas.getContext('2d');
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }); } catch (e) { console.warn('viz', e); return; }
  stream.getVideoTracks().forEach((t) => t.stop());
  if (!stream.getAudioTracks().length) return;
  const ac = new AudioContext();
  const an = ac.createAnalyser();
  an.fftSize = 512; an.smoothingTimeConstant = 0.78;
  ac.createMediaStreamSource(stream).connect(an);
  const data = new Uint8Array(an.frequencyBinCount);
  // Saniyede 20 kare; sessizken seyrek yoklar, masaüstü örtülüyken tamamen durur
  let timer, alive = true, quiet = true;
  const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);
  const draw = () => {
    if (!alive) return;
    if (covered) {
      if (ac.state === 'running') ac.suspend();
      timer = setTimeout(draw, 600);
      return;
    }
    if (ac.state === 'suspended') ac.resume();
    an.getByteFrequencyData(data);
    if (!data.some((v) => v > 4)) {
      if (!quiet) { quiet = true; clear(); }
      timer = setTimeout(draw, 300);
      return;
    }
    quiet = false;
    if (canvas.width !== innerWidth) { canvas.width = innerWidth; canvas.height = 140; }
    const w = canvas.width, h = canvas.height;
    clear();
    const bars = Math.floor(w / 9), half = Math.ceil(bars / 2);
    const level = (i) => { const k = Math.abs(i - half); return data[Math.floor(Math.pow(k / half, 1.6) * data.length * 0.7)] / 255; };
    if (settings.theme?.viz === 'wave') {
      // dolu dalga (Temalar widget'ından seçilir), tema rengiyle
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4ec5b9';
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, accent); grad.addColorStop(1, accent + '10');
      ctx.fillStyle = grad; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.moveTo(0, h);
      let px = 0, py = h;
      for (let i = 0; i <= bars; i++) {
        const v = level(Math.min(i, bars - 1)), x = i * 9, y = h - Math.max(1, v * v * h * 0.95);
        ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        px = x; py = y;
      }
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    } else for (let i = 0; i < bars; i++) {
      const v = level(i);
      const bh = Math.max(2, v * v * h * 0.95);
      ctx.fillStyle = `rgba(255,255,255,${0.18 + v * 0.45})`;
      ctx.fillRect(i * 9 + 3, h - bh, 3, bh);
    }
    timer = setTimeout(draw, 50);
  };
  draw();
  vizStop = () => { alive = false; clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); ac.close(); clear(); vizStop = null; };
}
// ---------- Çalışma alanları ----------
let desk = { count: 1, current: 0 };
function renderWorkspaces() {
  const box = $('#workspaces');
  const total = Math.max(settings.workspaces || 10, desk.count);
  if (box.children.length !== total) {
    box.innerHTML = Array.from({ length: total }, (_, i) => `<button class="ws">${i + 1}</button>`).join('');
    [...box.children].forEach((b, i) => (b.onclick = () => aura.send('desktops:switch', i)));
  }
  [...box.children].forEach((b, i) => { b.classList.toggle('exists', i < desk.count); b.classList.toggle('cur', i === desk.current); });
}
const setDesktops = (d) => { desk = d; renderWorkspaces(); };
aura.on('desktops', setDesktops);
aura.invoke('desktops:get').then(setDesktops);

// ---------- Tüm uygulamalar ----------
let apps = [], categories = [], appsKey = '';
const appSearch = $('#app-search'), appGrid = $('#app-grid');
const lower = (t) => t.toLocaleLowerCase('tr');
function appTile(a) {
  const b = document.createElement('button');
  b.className = 'item'; b.title = a.name;
  b.innerHTML = `<div class="ico"></div><span class="ellipsis">${esc(a.name)}</span>`;
  if (a.music) { $('.ico', b).innerHTML = ICONS.music; $('.ico', b).classList.add('ytm'); }
  else paintIcon($('.ico', b), a);
  b.onclick = () => (a.music ? aura.send('music:open') : aura.invoke('apps:open', a.id));
  return b;
}
const MUSIC_NAMES = { youtube: 'YouTube Music', soundcloud: 'SoundCloud', spotify: 'Spotify', apple: 'Apple Music', deezer: 'Deezer' };
// Bölümler: Müzik, kayıtlı kategoriler, sonra hiçbirinde olmayan uygulamalar
function sections() {
  const music = { name: 'Müzik', color: '#ff6b6b', items: [{ name: MUSIC_NAMES[settings.music?.provider] || 'YouTube Music', music: true }] };
  // eski YouTube Music kısayolu yerine Cyaturn Desk'inki gösterilir
  const saved = categories.map((c) => ({ ...c, items: c.items.filter((i) => lower(i.name) !== 'youtube music') }));
  const used = new Set([music, ...categories].flatMap((c) => c.items.map((i) => lower(i.name))));
  const hidden = new Set(settings.apps?.hidden || []);
  const rest = apps.filter((a) => !hidden.has(a.id) && !used.has(lower(a.name)));
  return [music, ...saved, { name: 'Diğer', color: '#c9ced8', items: rest }];
}
function renderApps() {
  const q = lower(appSearch.value.trim());
  appGrid.innerHTML = '';
  for (const c of sections()) {
    const shown = q ? c.items.filter((a) => lower(a.name).includes(q)) : c.items;
    if (!shown.length) continue;
    const head = document.createElement('div');
    head.className = 'cat-head'; head.textContent = c.name; head.style.setProperty('--cat', c.color || '#4ec5b9');
    appGrid.append(head, ...shown.map(appTile));
  }
  if (!appGrid.children.length) appGrid.innerHTML = `<div class="apps-empty">Sonuç yok.</div>`;
}
async function loadApps() {
  const [list, cats] = await Promise.all([aura.invoke('apps:list'), aura.invoke('apps:categories')]);
  const key = JSON.stringify([list, cats]);
  if (key !== appsKey) { appsKey = key; apps = list; categories = cats || []; renderApps(); }
}
appSearch.oninput = () => { appGrid.scrollTop = 0; renderApps(); };
appSearch.onkeydown = (e) => {
  if (e.key === 'Escape') { appSearch.value = ''; renderApps(); appSearch.blur(); }
  if (e.key === 'Enter') appGrid.querySelector('.item')?.click();
};
renderApps();
loadApps();
aura.on('apps:changed', loadApps);
let hiddenKey = '';
// panelde gizlenen uygulamalar değiştiyse listeyi yenile
function syncHiddenApps() {
  const key = JSON.stringify([settings.apps?.hidden || [], settings.music?.provider]);
  if (key !== hiddenKey) { hiddenKey = key; renderApps(); }
}
setInterval(loadApps, 5 * 60 * 1000);
// pencereye dosya bırakılırsa sayfa o dosyaya gitmesin
document.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; });
document.addEventListener('drop', (e) => e.preventDefault());
// ---------- Yerleşim: konumlar yönetim panelinden gelir ----------
function applyPositions() {
  const pos = settings.widgetPos || {};
  $$('.widget').forEach((w) => {
    const p = pos[w.dataset.w];
    if (p) Object.assign(w.style, { left: Math.max(0, Math.min(p.x, innerWidth - 60)) + 'px', top: Math.max(0, Math.min(p.y, innerHeight - 40)) + 'px', right: 'auto', bottom: 'auto', transform: 'none' });
    else Object.assign(w.style, { left: '', top: '', right: '', bottom: '', transform: '' });
    // boyut (Ekran Düzeni): kayıtlı konumdan sol üst köşe sabit büyür, varsayılan yerdekiler ortadan
    const sc = Number(settings.widgetScale?.[w.dataset.w]) || 1;
    w.style.scale = sc !== 1 ? String(sc) : '';
    w.style.transformOrigin = sc !== 1 ? (p ? 'top left' : 'center') : '';
  });
}
// Widget dikdörtgenlerini ana sürece bildir (tıklama algılama ve panel önizlemesi)
let lastRects = '';
function reportRects() {
  const rects = $$('.widget').map((w) => {
    const r = w.getBoundingClientRect();
    return { id: w.dataset.w, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }).filter((r) => r.w && r.h);
  const key = JSON.stringify(rects);
  if (key !== lastRects) { lastRects = key; aura.send('desktop:rects', rects); }
}
setInterval(reportRects, 700);
addEventListener('resize', applyPositions);
// ---------- Ayarları uygula ----------
// Saat yazı tipi: hazır fontlardan biri, kullanıcının dosyası ya da varsayılan
let fontLoaded = null;
function applyClockFont(s) {
  const use = (family) => {
    document.body.style.setProperty('--clock-font', `'${family}'`);
    document.body.classList.add('custom-font');
  };
  const reset = () => { document.body.style.removeProperty('--clock-font'); document.body.classList.remove('custom-font'); };
  const preset = CLOCK_FONTS.find((f) => f.id === s.clockFont);
  if (s.clockFont === 'custom' && s.clockFontUrl) {
    if (fontLoaded === s.clockFontUrl) return use('AuraCustom');
    new FontFace('AuraCustom', `url("${s.clockFontUrl}")`).load()
      .then((f) => { document.fonts.add(f); fontLoaded = s.clockFontUrl; if (settings.clockFont === 'custom') use('AuraCustom'); }).catch(reset);
  } else if (preset && preset.id !== 'default') use(preset.family);
  else { reset(); if (document.fonts.check('20px Anurati')) document.body.classList.add('custom-font'); }
}

function applySettings(s) {
  const cityChanged = settings.city !== s.city;
  settings = s;
  for (const [k, on] of Object.entries(s.widgets || {})) { const el = $(`[data-w=${k}]`); if (el) el.hidden = !on; }
  document.body.style.setProperty('--clock-scale', s.clockScale || 1);
  applyClockFont(s);
  if (s.widgets?.visualizer) startViz(); else vizStop?.();
  applyPositions();
  syncHiddenApps();
  renderWorkspaces();
  tickClocks();
  if (cityChanged) loadWeather();
}



(async () => {
  aura.on('settings', applySettings);
  applySettings(await aura.invoke('settings:get'));
  renderNotes(); renderTodos();
  Media.on(renderMedia);
  await Media.init();
  setInterval(() => { tickClocks(); }, 1000);
  setInterval(() => { tickMedia(); tickTimers(); }, 250);
  setInterval(loadWeather, 15 * 60 * 1000);
})();
