// Ek masaüstü widget'ları (desktop.js yardımcılarını kullanır: $, $$, esc, pad, LS, settings, ICONS)
(() => {
  const widgets = {};
  const visible = (id) => !covered && settings.widgets?.[id];
  const bar = (pct) => `<div class="x-bar"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  for (const [id, [name]] of Object.entries(EXTRA_WIDGETS)) {
    const el = document.createElement('section');
    el.className = 'widget extra';
    el.id = 'x-' + id;
    el.dataset.w = id;
    el.hidden = true;
    el.innerHTML = `<h4>${name}</h4><div class="x-body"></div>`;
    document.body.insertBefore(el, $('#viz'));
    widgets[id] = $('.x-body', el);
  }
  // her widget: render() çizer, every saniyede bir yenilenir (yalnızca görünürken)
  const jobs = [];
  function job(id, seconds, render) {
    let last = 0;
    jobs.push(() => { if (visible(id) && Date.now() - last >= seconds * 1000) { last = Date.now(); render(widgets[id]); } });
  }
  setInterval(() => jobs.forEach((f) => f()), 500);
  window.AuraWidgets = { widgets, job, bar, today };

  // ---------- Analog saat ----------
  widgets.analog.innerHTML = `<svg viewBox="0 0 100 100" class="x-analog"><circle cx="50" cy="50" r="46"/>${Array.from({ length: 12 }, (_, i) => `<line class="tick" x1="50" y1="8" x2="50" y2="13" transform="rotate(${i * 30} 50 50)"/>`).join('')}<line class="h" x1="50" y1="50" x2="50" y2="27"/><line class="m" x1="50" y1="50" x2="50" y2="17"/><line class="s" x1="50" y1="56" x2="50" y2="13"/></svg>`;
  job('analog', 1, (el) => {
    const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    for (const [c, a] of [['.h', h * 30], ['.m', m * 6], ['.s', s * 6]]) $(c, el).setAttribute('transform', `rotate(${a} 50 50)`);
  });

  // ---------- 5 günlük hava ----------
  job('forecast', 1800, async (el) => {
    try {
      const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(settings.city || 'Istanbul')}`).then((r) => r.json());
      const c = g.results[0];
      const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.latitude}&longitude=${c.longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&timezone=auto`).then((r) => r.json());
      el.innerHTML = `<div class="x-days">${w.daily.time.map((t, i) => `<div><small>${new Date(t + 'T12:00').toLocaleDateString('tr-TR', { weekday: 'short' })}</small><span>${weatherIcon(w.daily.weather_code[i])}</span><b>${Math.round(w.daily.temperature_2m_max[i])}°</b><small>${Math.round(w.daily.temperature_2m_min[i])}°</small></div>`).join('')}</div>`;
    } catch { el.innerHTML = '<p class="x-empty">Hava durumu alınamadı.</p>'; }
  });

  // ---------- Sistem ----------
  job('disk', 60, async (el) => {
    const disks = await aura.invoke('system:disks');
    el.innerHTML = disks.map((d) => `<div class="x-line"><b>${esc(d.name)}</b><span>${d.freeGb} GB boş / ${d.totalGb} GB</span></div>${bar(100 - (100 * d.freeGb) / d.totalGb)}`).join('');
  });
  let live = {};
  aura.on('sys', (d) => (live = d));
  const speed = (k) => (k >= 1024 ? `${(k / 1024).toFixed(1)} MB/s` : `${Math.round(k || 0)} KB/s`);
  const history = [];
  job('network', 2, (el) => {
    history.push(live.net?.down || 0); if (history.length > 30) history.shift();
    const max = Math.max(64, ...history);
    el.innerHTML = `<div class="x-big"><span>↓ ${speed(live.net?.down)}</span><span>↑ ${speed(live.net?.up)}</span></div><div class="x-spark">${history.map((v) => `<i style="height:${Math.max(3, (100 * v) / max)}%"></i>`).join('')}</div>`;
  });
  job('gpu', 2, (el) => {
    const g = live.gpu;
    el.innerHTML = g ? `<div class="x-big"><span>%${g.load}</span><span>${g.temp}°C</span></div>${bar(g.load)}<div class="x-line"><span>Bellek</span><span>${(g.used / 1024).toFixed(1)} / ${(g.total / 1024).toFixed(1)} GB</span></div>` : '<p class="x-empty">Ekran kartı bilgisi yok.</p>';
  });
  job('uptime', 5, async (el) => {
    const u = await aura.invoke('system:uptime');
    const h = Math.floor(u.seconds / 3600), m = Math.floor((u.seconds % 3600) / 60);
    el.innerHTML = `<div class="x-big"><span>${h} sa ${m} dk</span></div><div class="x-line"><span>Boş bellek</span><span>${u.freeGb} / ${u.totalGb} GB</span></div>`;
  });
  job('yearbar', 60, (el) => {
    const n = new Date(), y = n.getFullYear();
    const rows = [
      ['Gün', (n.getHours() * 60 + n.getMinutes()) / 14.4],
      ['Hafta', ((((n.getDay() + 6) % 7) + n.getHours() / 24) / 7) * 100],
      ['Ay', ((n.getDate() - 1 + n.getHours() / 24) / new Date(y, n.getMonth() + 1, 0).getDate()) * 100],
      ['Yıl', ((n - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1))) * 100],
    ];
    el.innerHTML = rows.map(([l, p]) => `<div class="x-line"><span>${l}</span><span>%${Math.floor(p)}</span></div>${bar(p)}`).join('');
  });

  // Ekleme satırı olan basit listeler için ortak iskelet
  function listWidget(id, key, fields, draw) {
    const el = widgets[id];
    let items = LS.get(key, []);
    el.innerHTML = `<div class="x-list"></div><form class="x-add">${fields.map((f) => `<input type="${f.type || 'text'}" placeholder="${f.label}" required />`).join('')}<button>+</button></form>`;
    const save = () => { LS.set(key, items); render(); };
    const render = () => {
      const list = $('.x-list', el);
      list.innerHTML = '';
      items.forEach((item, i) => {
        const row = document.createElement('div');
        row.className = 'x-item';
        draw(row, item, () => save());
        const del = document.createElement('button');
        del.className = 'x-del'; del.innerHTML = ICONS.close;
        del.onclick = () => { items.splice(i, 1); save(); };
        row.appendChild(del);
        list.appendChild(row);
      });
    };
    $('form', el).onsubmit = (e) => {
      e.preventDefault();
      const values = $$('input', e.target).map((x) => x.value.trim());
      if (values.some((v) => !v)) return;
      items.push({ values });
      e.target.reset(); save();
    };
    render();
    job(id, 60, render);
  }

  listWidget('countdown', 'x-countdown', [{ label: 'Etkinlik' }, { label: 'Tarih', type: 'date' }], (row, item) => {
    const [name, date] = item.values;
    const days = Math.round((new Date(date + 'T00:00') - new Date(today() + 'T00:00')) / 86400000);
    row.innerHTML = `<span class="ellipsis">${esc(name)}</span><b>${days > 0 ? `${days} gün` : days === 0 ? 'Bugün' : `${-days} gün önce`}</b>`;
  });
  listWidget('habits', 'x-habits', [{ label: 'Alışkanlık' }], (row, item, save) => {
    const done = new Set(item.done || []);
    let streak = 0;
    for (const d = new Date(); ; d.setDate(d.getDate() - 1)) {
      const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (done.has(k)) streak++; else if (k !== today()) break;
    }
    row.innerHTML = `<button class="x-check ${done.has(today()) ? 'on' : ''}">✓</button><span class="ellipsis">${esc(item.values[0])}</span><b>${streak} 🔥</b>`;
    $('.x-check', row).onclick = () => { done.has(today()) ? done.delete(today()) : done.add(today()); item.done = [...done].slice(-400); save(); };
  });
  listWidget('links', 'x-links', [{ label: 'Ad' }, { label: 'Adres (ornek.com)' }], (row, item) => {
    const [name, address] = item.values;
    row.innerHTML = `<button class="x-link ellipsis">${esc(name)}</button>`;
    $('.x-link', row).onclick = () => aura.send('link:url', address);
  });

  // ---------- Su ----------
  const water = () => { const w = LS.get('x-water', {}); return w.day === today() ? w : { day: today(), n: 0, goal: w.goal || 8 }; };
  function drawWater(el) {
    const w = water();
    el.innerHTML = `<div class="x-big"><span>${w.n} / ${w.goal} bardak</span></div>${bar((100 * w.n) / w.goal)}<div class="x-buttons"><button data-d="-1">−</button><button data-d="1">+ Bardak</button></div>`;
    $$('[data-d]', el).forEach((b) => (b.onclick = () => { const c = water(); c.n = Math.max(0, c.n + +b.dataset.d); LS.set('x-water', c); drawWater(el); }));
  }
  job('water', 60, drawWater);

  // ---------- Hesap makinesi ----------
  function evaluate(text) {
    const tokens = text.replace(/,/g, '.').match(/\d+\.?\d*|[-+*/()]/g) || [];
    let i = 0;
    const factor = () => { const t = tokens[i++]; if (t === '-') return -factor(); if (t === '(') { const v = sum(); i++; return v; } return parseFloat(t); };
    const product = () => { let v = factor(); while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * factor() : v / factor(); return v; };
    const sum = () => { let v = product(); while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product(); return v; };
    const v = sum();
    return Number.isFinite(v) && i >= tokens.length ? +v.toFixed(10) : 'Hata';
  }
  widgets.calc.innerHTML = `<input class="x-screen" placeholder="0" /><div class="x-keys">${['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', ',', 'C', '+', '(', ')', '='].map((k) => `<button class="${k === '=' ? 'eq' : ''}">${k}</button>`).join('')}</div>`;
  const screen = $('.x-screen', widgets.calc);
  $$('.x-keys button', widgets.calc).forEach((b) => (b.onclick = () => {
    const k = b.textContent;
    if (k === 'C') screen.value = ''; else if (k === '=') screen.value = evaluate(screen.value); else screen.value += k;
  }));
  screen.onkeydown = (e) => { if (e.key === 'Enter') screen.value = evaluate(screen.value); };

  // ---------- Döviz ----------
  job('currency', 3600, async (el) => {
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/USD').then((x) => x.json());
      const t = r.rates.TRY;
      el.innerHTML = [['USD', t], ['EUR', t / r.rates.EUR], ['GBP', t / r.rates.GBP]].map(([c, v]) => `<div class="x-line"><b>${c}</b><span>${v.toFixed(2)} ₺</span></div>`).join('') + '<small class="x-empty">Kaynak: open.er-api.com</small>';
    } catch { el.innerHTML = '<p class="x-empty">Kurlar alınamadı.</p>'; }
  });

  // ---------- Fotoğraf çerçevesi ----------
  let photos = [], photoAt = 0, photoFolder = null;
  job('photo', 15, async (el) => {
    const folder = LS.get('x-photo', null);
    if (folder !== photoFolder) { photoFolder = folder; photos = folder ? await aura.invoke('photo:list', folder) : []; photoAt = 0; }
    el.innerHTML = photos.length ? `<img src="${esc(photos[photoAt++ % photos.length])}" title="Klasör değiştirmek için tıkla" />` : '<button class="x-pick">Klasör seç</button>';
    (el.querySelector('img') || el.querySelector('.x-pick')).onclick = async () => {
      const chosen = await aura.invoke('photo:choose');
      if (chosen) { LS.set('x-photo', chosen); photoFolder = null; photos = await aura.invoke('photo:list', chosen); photoFolder = chosen; el.innerHTML = photos.length ? `<img src="${esc(photos[0])}" />` : '<p class="x-empty">Klasörde resim yok.</p>'; }
    };
  });
})();
