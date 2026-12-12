// Dördüncü widget paketi (videolardan): telefon, ekolayzer, dock, menü çubuğu, temalar, göstergeler, kilit ekranı saati
(() => {
  const { widgets, job } = window.AuraWidgets;
  const lower = (t) => t.toLocaleLowerCase('tr');
  const allApps = () => {
    const seen = new Set();
    return [...(typeof categories !== 'undefined' ? categories.flatMap((c) => c.items || []) : []), ...(typeof apps !== 'undefined' ? apps : [])]
      .filter((a) => a?.id && a.name && !seen.has(a.name) && seen.add(a.name));
  };

  // ---------- Telefonla dosya (QR) ----------
  const ph = widgets.phone;
  function drawPhone(st) {
    if (!st?.active) {
      ph.innerHTML = `<p class="x-empty" style="margin:0 0 8px">Telefon aynı Wi‑Fi ağında olmalı. QR kodu telefonun kamerasıyla okut.</p>
        <div class="x-buttons"><button data-p="send">Dosya gönder</button><button data-p="recv">Telefondan al</button></div>`;
    } else {
      ph.innerHTML = `<img class="x-qr" src="${st.qr}" alt="QR" /><p class="x-empty" style="text-align:center">${st.files.length ? st.files.length + ' dosya paylaşılıyor · ' : ''}Gelenler İndirilenler'e kaydedilir</p>
        <div class="x-buttons"><button data-p="send">Başka dosya</button><button data-p="stop">Kapat</button></div><div class="x-got"></div>`;
    }
    $$('[data-p]', ph).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.p;
      const r = a === 'stop' ? await aura.invoke('phone:stop') : await aura.invoke('phone:start', a === 'send');
      if (r && r.ok === false) { drawPhone(null); $('.x-empty', ph).textContent = r.error; return; }
      drawPhone(r);
    }));
  }
  aura.invoke('phone:state').then(drawPhone);
  aura.on('phone:changed', (st) => { if (!st.active || !$('.x-qr', ph)) drawPhone(st); });

  // ---------- Ekolayzer ----------
  const ew = widgets.eq;
  const PRESET_NAMES = { flat: 'Düz', bass: 'Bas', vocal: 'Vokal', treble: 'Tiz', pop: 'Pop', rock: 'Rock', electronic: 'Elektronik' };
  (async () => {
    const info = await aura.invoke('eq:info');
    const label = (hz) => (hz >= 1000 ? hz / 1000 + 'k' : hz);
    ew.innerHTML = `<select class="x-sel x-eqp">${Object.keys(info.presets).map((k) => `<option value="${k}">${PRESET_NAMES[k] || k}</option>`).join('')}<option value="custom">Özel</option></select>
      <div class="x-eq">${info.bands.map((hz, i) => `<label><input type="range" min="-12" max="12" step="1" value="${info.gains[i]}" orient="vertical" data-i="${i}" /><small>${label(hz)}</small></label>`).join('')}</div>
      <p class="x-empty">Cyaturn Desk içindeki YouTube Music ve SoundCloud'a uygulanır.</p>`;
    const sel = $('.x-eqp', ew), sliders = $$('input', ew);
    sel.value = info.preset in info.presets ? info.preset : 'custom';
    const send = (preset) => aura.invoke('eq:set', sliders.map((s) => +s.value), preset);
    sel.onchange = () => { const g = info.presets[sel.value]; if (!g) return; sliders.forEach((s, i) => (s.value = g[i])); send(sel.value); };
    let t;
    sliders.forEach((s) => (s.oninput = () => { sel.value = 'custom'; clearTimeout(t); t = setTimeout(() => send('custom'), 120); }));
  })();

  // ---------- Dock ----------
  const DEFAULT_DOCK = ['Dosya Gezgini', 'Google Chrome', 'Microsoft Edge', 'Opera GX tarayıcı', 'Discord', 'Steam', 'WhatsApp', 'Visual Studio Code', 'Ayarlar'];
  const dw = widgets.dock;
  let dockKey = '';
  function dockApps() {
    const list = allApps();
    if (Array.isArray(settings.dock)) return settings.dock.map((id) => list.find((a) => a.id === id)).filter(Boolean);
    return DEFAULT_DOCK.map((n) => list.find((a) => a.name === n)).filter(Boolean).slice(0, 8);
  }
  function drawDock() {
    const items = dockApps();
    const key = JSON.stringify([items.map((a) => a.id), typeof apps !== 'undefined' ? apps.length : 0]);
    if (key === dockKey) return;
    dockKey = key;
    dw.innerHTML = `<div class="x-dock"><button class="x-di x-lp" title="Launchpad (Ctrl+Alt+A)">${ICONS.layout}</button><i class="x-dsep"></i></div>`;
    const bar = $('.x-dock', dw);
    $('.x-lp', dw).onclick = () => aura.send('launchpad:open');
    for (const a of items) {
      const b = document.createElement('button');
      b.className = 'x-di'; b.title = a.name + ' · sağ tık: Dock\'tan çıkar';
      paintIcon(b, a);
      b.onclick = () => aura.invoke('apps:open', a.id);
      b.oncontextmenu = () => window.AuraDock.remove(a.id);
      bar.appendChild(b);
    }
    const m = document.createElement('button');
    m.className = 'x-di x-music'; m.title = 'Müzik'; m.innerHTML = ICONS.music; m.onclick = () => aura.send('music:open');
    bar.append(Object.assign(document.createElement('i'), { className: 'x-dsep' }), m);
    if (!items.length) bar.insertAdjacentHTML('beforeend', '<small class="x-empty" style="margin:0 6px">Arama widget\'ında uygulamaya 📌 ile ekle</small>');
  }
  window.AuraDock = {
    ids: () => dockApps().map((a) => a.id),
    add(id) { const ids = this.ids(); if (!ids.includes(id)) aura.invoke('settings:set', { dock: [...ids, id].slice(0, 16) }); },
    remove(id) { aura.invoke('settings:set', { dock: this.ids().filter((x) => x !== id) }); },
  };
  job('dock', 2, drawDock);
  aura.on('settings', () => { dockKey = ''; });

  // ---------- Menü çubuğu (ekranın üstü) ----------
  const mb = widgets.menubar;
  mb.innerHTML = `<div class="x-mb"><div class="x-mbl"><button class="x-mblogo" title="Yönetim paneli">${ICONS.star}</button>
      <button data-m="panel"><b>Cyaturn Desk</b></button><button data-m="launch">Uygulamalar</button><button data-m="wall">Duvar kağıdı</button>
      <button data-m="music">Müzik</button><button data-m="files">Dosyalar</button></div>
    <div class="x-mbr"><span class="x-mbnow ellipsis"></span><button data-m="wifi" title="Wi‑Fi">${ICONS.wifi}</button><button data-m="vol" class="x-mbvol"></button>
      <span class="x-mbbat"></span><button data-m="quick" class="x-mbclock"></button></div></div>`;
  const MB = {
    panel: () => aura.send('win:open', 'panel'), launch: () => aura.send('launchpad:open'), wall: () => aura.send('win:open', 'picker'),
    music: () => aura.send('music:open'), files: () => aura.send('task:action', 'documents'), wifi: () => aura.send('task:action', 'wifi'),
    vol: () => aura.send('flyout:show', 'volume'), quick: () => aura.send('task:action', 'quick'),
  };
  $('.x-mblogo', mb).onclick = MB.panel;
  $$('[data-m]', mb).forEach((b) => (b.onclick = () => MB[b.dataset.m]()));
  $('.x-mbvol', mb).onwheel = (e) => Media.cmd(e.deltaY < 0 ? 'vol+' : 'vol-');
  let battery = null;
  navigator.getBattery?.().then((b) => (battery = b));
  job('menubar', 1, (el) => {
    const d = new Date(), s = Media.state;
    $('.x-mbclock', el).textContent = d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    $('.x-mbvol', el).innerHTML = (s.muted ? ICONS.mute : ICONS.volume) + `<small>${s.muted ? '' : s.volume ?? ''}</small>`;
    $('.x-mbnow', el).textContent = s.hasSession && s.title ? `♪ ${s.title}${s.artist ? ' — ' + s.artist : ''}` : '';
    const laptop = battery && !(battery.charging && battery.level === 1 && battery.chargingTime === 0);
    $('.x-mbbat', el).innerHTML = laptop ? `${ICONS.battery}<small>%${Math.round(battery.level * 100)}${battery.charging ? ' ⚡' : ''}</small>` : '';
  });

  // ---------- Temalar ----------
  const THEMES = [
    ['Cyaturn', null], ['Mavi', '#a8c7ff'], ['Sakura', '#ffb3c7'], ['Orman', '#8fd19e'],
    ['Mor', '#c3a6ff'], ['Altın', '#ffd36e'], ['Buz', '#9be7ff'], ['Kırmızı', '#ff7a7a'],
  ];
  const tw = widgets.themes;
  tw.innerHTML = `<div class="x-themes">${THEMES.map(([n, c]) => `<button data-c="${c || ''}" title="${n}"><i style="background:${c || '#4ec5b9'}"></i><small>${n}</small></button>`).join('')}</div>
    <div class="x-line"><span>Görselleştirici</span><span class="x-seg"><button data-v="bars">Çubuk</button><button data-v="wave">Dalga</button></span></div>`;
  $$('[data-c]', tw).forEach((b) => (b.onclick = () => aura.invoke('settings:set', { theme: { accent: b.dataset.c || null } })));
  $$('[data-v]', tw).forEach((b) => (b.onclick = () => aura.invoke('settings:set', { theme: { viz: b.dataset.v }, widgets: { visualizer: true } })));
  job('themes', 1, (el) => {
    const t = settings.theme || {};
    $$('[data-c]', el).forEach((b) => b.classList.toggle('on', (b.dataset.c || null) === (t.accent || null)));
    $$('[data-v]', el).forEach((b) => b.classList.toggle('on', b.dataset.v === (t.viz || 'bars')));
  });

  // ---------- Göstergeler (halka) ----------
  const gw = widgets.gauges;
  const ring = (key, label) => `<div class="x-ring" data-g="${key}"><div class="x-rv"><b>-</b><small>${label}</small></div></div>`;
  gw.innerHTML = `<div class="x-rings">${ring('cpu', 'CPU')}${ring('ram', 'RAM')}${ring('gpu', 'GPU')}${ring('disk', 'Disk C')}</div>`;
  const setRing = (key, pct, text) => {
    const r = $(`[data-g=${key}]`, gw);
    r.style.setProperty('--p', Math.max(0, Math.min(100, pct || 0)));
    $('b', r).textContent = text;
  };
  aura.on('sys', (d) => {
    if (gw.closest('.widget').hidden) return;
    setRing('cpu', d.cpu, d.cpu + '%');
    setRing('ram', d.ram, d.ram + '%');
    $('[data-g=gpu]', gw).hidden = !d.gpu;
    if (d.gpu) setRing('gpu', d.gpu.load, `${d.gpu.load}% ${d.gpu.temp}°`);
  });
  job('gauges', 60, async () => {
    const c = (await aura.invoke('system:disks')).find((x) => x.name === 'C:');
    if (c) setRing('disk', (100 * (c.totalGb - c.freeGb)) / c.totalGb, `${c.freeGb} GB boş`);
  });

  // ---------- Kilit ekranı saati + şimdi çalıyor ----------
  const lw = widgets.lockclock;
  lw.innerHTML = `<div class="x-lktime"></div><div class="x-lkdate"></div>
    <div class="x-lknp"><div class="x-lkart"></div><div class="x-lkmeta"><b class="ellipsis"></b><small class="ellipsis"></small><div class="x-bar"><i></i></div></div>
    <div class="x-lkctl"><button class="icon-btn" data-c="prev">${ICONS.prev}</button><button class="icon-btn" data-c="toggle"></button><button class="icon-btn" data-c="next">${ICONS.next}</button></div></div>`;
  $$('[data-c]', lw).forEach((b) => (b.onclick = () => Media.cmd(b.dataset.c)));
  $('.x-lkart', lw).onclick = () => aura.send('music:open');
  job('lockclock', 1, (el) => {
    const d = new Date(), s = Media.state, has = s.hasSession && s.title;
    $('.x-lktime', el).textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    $('.x-lkdate', el).textContent = d.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    $('.x-lknp', el).hidden = !has;
    if (!has) return;
    $('.x-lkart', el).style.backgroundImage = Media.thumb ? `url("${Media.thumb}")` : '';
    $('.x-lkmeta b', el).textContent = s.title;
    $('.x-lkmeta small', el).textContent = s.artist || appLabel(s.app);
    $('.x-lkmeta .x-bar i', el).style.width = s.duration ? `${(100 * Media.position()) / s.duration}%` : '0';
    $('[data-c=toggle]', el).innerHTML = s.status === 'Playing' ? ICONS.pause : ICONS.play;
  });
})();
