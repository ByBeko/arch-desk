// Soldaki menünün kategorileri
const GROUPS = [
  ['', [['home', 'Ana Sayfa', 'home']]],
  ['Masaüstü', [['layout', 'Ekran Düzeni', 'layout'], ['apps', 'Uygulamalar', 'folder'], ['wallpaper', 'Duvar Kağıdı', 'image'], ['clock', 'Saat & Hava', 'clock'], ['taskbar', 'Görev Çubuğu', 'taskbar']]],
  ['Araçlar', [['clipboard', 'Pano Geçmişi', 'clipboard']]],
  ['Müzik & Medya', [['music', 'Müzik', 'music'], ['flyout', 'Açılır Pencereler', 'flyout']]],
  ['Oyun & Performans', [['games', 'Oyunlarım', 'game'], ['boost', 'Oyun Modu', 'rocket'], ['speed', 'Temizlik & Hız', 'broom'], ['nvidia', 'Ekran & Grafik', 'gpu']]],
  ['İnternet', [['fragma', 'Fragma', 'link']]],
  ['', [['system', 'Sistem', 'gear']]],
];
const PAGES = GROUPS.flatMap(([, pages]) => pages);
const WIDGETS = {
  workspaces: ['Çalışma alanları', 'Sanal masaüstü numaraları'], timers: ['Zamanlayıcılar', 'Odak, kronometre, geri sayım'],
  calendar: ['Takvim', 'Aylık takvim'], notes: ['Notlar', 'Hızlı notlar'], todo: ['Yapılacaklar', 'Görev listesi'], bigclock: ['Ortadaki saat', 'Gün, tarih ve saat'],
  stats: ['Sistem', 'CPU, RAM, pil'], categories: ['Uygulamalar', 'Yüklü tüm uygulamalar, aramalı'],
  weather: ['Hava durumu', 'Durum ve sıcaklık'], clock: ['Saat & dünya saatleri', 'Dijital saat'], media: ['Medya kartı', 'Kapak ve oynatma tuşları'],
  visualizer: ['Ses görselleştirici', 'Ekranın altında ses çubukları'],
  ...EXTRA_WIDGETS,
};

let s = {}, layout = { width: 1920, height: 1032, rects: [] }, dragging = false;
const get = (k) => k.split('.').reduce((o, p) => o?.[p], s);
const patchFor = (k, v) => k.split('.').reduceRight((acc, p) => ({ [p]: acc }), v);
const save = (patch) => aura.invoke('settings:set', patch);

// ---------- Gezinme ----------
$('.winbtns #close').innerHTML = ICONS.close;
$('#close').onclick = () => aura.send('win:close');
$('#min').onclick = () => aura.send('win:minimize');
$('#max').onclick = () => aura.send('win:maximize');
$('#search-ic').innerHTML = ICONS.search;
$('#nav').innerHTML = `<button id="burger">${ICONS.menu}</button>` + GROUPS.map(([title, pages]) =>
  (title ? `<div class="group">${title}</div>` : '') + pages.map(([id, label, icon]) =>
    `<button data-go="${id}" title="${label}" class="${id === 'system' ? 'push' : ''}">${ICONS[icon]}<span>${label}</span></button>`).join('')).join('');
$('#burger').onclick = () => $('#nav').classList.toggle('mini');
function go(page) {
  if (!PAGES.some((p) => p[0] === page)) page = 'home';
  $('#search').value = ''; runSearch();
  $$('.page').forEach((p) => p.classList.toggle('on', p.dataset.page === page));
  $$('nav [data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === page));
  $('#main').scrollTop = 0;
  if (page === 'layout') renderStage();
  if (page === 'wallpaper') loadWe();
  if (page === 'boost') { loadProcesses(); aura.invoke('fps:permission').then(showFps); }
  if (page === 'games') loadGames();
  if (page === 'speed') loadStartup();
  if (page === 'fragma') { refreshFragma(); loadFragmaList(); }
  if (page === 'nvidia') loadNvidia();
  if (page === 'clipboard') loadClipboard();
}
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (!g) return;
  go(g.dataset.go);
  // sayfanın belli bir bölümüne git (ör. Ekran Düzeni → ekran ayarları)
  if (g.dataset.scroll) setTimeout(() => document.getElementById(g.dataset.scroll)?.previousElementSibling?.previousElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
});

function runSearch() {
  const q = $('#search').value.trim().toLocaleLowerCase('tr');
  document.body.classList.toggle('searching', !!q);
  let any = false;
  $$('.page').forEach((page) => {
    let hit = false;
    $$('.row, .wcard', page).forEach((r) => {
      const m = !q || r.textContent.toLocaleLowerCase('tr').includes(q);
      r.classList.toggle('nomatch', !m); hit = hit || m;
    });
    page.classList.toggle('nomatch', !hit);
    if (hit && page.dataset.page !== 'home') any = true;
  });
  $('#no-result').hidden = !q || any;
}
$('#search').oninput = runSearch;

// ---------- Ana sayfa ----------
// Hızlı ayarlar: [anahtar yolu, başlık, açıklama, ikon]
const QUICK = [
  ['showWidgets', "Widget'lar", 'Masaüstündeki tüm widget\'lar', 'layout'],
  ['musicBg.enabled', 'Video ve sözler', 'Çalan şarkı masaüstü arka planı', 'music'],
  ['taskbarMusic.enabled', 'Görev çubuğu müziği', 'Çalan şarkı ve tuşlar', 'taskbar'],
  ['widgets.visualizer', 'Ses görselleştirici', 'Ekranın altında ses dalgası', 'volume'],
  ['island.enabled', 'Dinamik ada', 'Üstte çalan şarkı ve bildirimler', 'flyout'],
  ['clipboard.enabled', 'Pano geçmişi', 'Kopyaladıklarını sakla', 'clipboard'],
];
const KEYS = [
  ['Ctrl+Alt+P', 'Bu panel'], ['Ctrl+Alt+M', 'Müzik'], ['Ctrl+Alt+A', 'Launchpad (tüm uygulamalar)'], ['Ctrl+Alt+W', 'Duvar kağıdı seç'],
  ['Ctrl+Alt+→ / ←', 'Sonraki / önceki duvar kağıdı'], ['Ctrl+Alt+R', 'Rastgele duvar kağıdı'], ['Ctrl+Alt+H', "Widget'ları gizle / göster"],
  ['Ctrl+Alt+V', 'Pano geçmişi'], ['Ctrl+Alt+F', 'Oyun içi FPS göstergesi'],
];
$('#keys').innerHTML = KEYS.map(([k, t]) => `<div><span>${t}</span><kbd>${k}</kbd></div>`).join('');
const ACTIONS_HOME = [
  ['layout', 'Launchpad', () => aura.send('launchpad:open')],
  ['image', 'Duvar kağıdı seç', () => aura.send('win:open', 'picker')],
  ['shuffle', 'Rastgele duvar kağıdı', () => aura.send('wallpaper:step', 'random')],
  ['music', 'Müziği aç', () => aura.send('music:open')],
];
$('#home-actions').innerHTML = ACTIONS_HOME.map(([i, t], n) => `<button class="btn" data-act="${n}">${ICONS[i]}${t}</button>`).join('');
$$('[data-act]').forEach((b) => (b.onclick = ACTIONS_HOME[b.dataset.act][2]));

function renderHome() {
  const on = (v) => (v ? 'Açık' : 'Kapalı');
  const active = Object.keys(WIDGETS).filter((k) => s.widgets[k]).length;
  // durum özeti
  const playing = Media.state.hasSession && Media.state.title ? Media.state.title : 'Çalmıyor';
  $('#home-stats').innerHTML = [
    ["Açık widget", `${active} widget`],
    ['Müzik', playing],
    ['Duvar kağıdı', s.wallpaper.rotateMinutes ? `${s.wallpaper.rotateMinutes} dk'da bir değişir` : 'Sabit'],
    ['Oyun modu', s.booster.active ? 'Açık' : 'Kapalı'],
  ].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${esc(v)}</b></div>`).join('');
  // hızlı ayarlar
  $('#quick').innerHTML = QUICK.map(([k, t, d, i]) => `<button class="qt ${get(k) ? 'on' : ''}" data-q="${k}"><span>${ICONS[i]}</span><div><b>${t}</b><small>${get(k) ? 'Açık' : 'Kapalı'} · ${d}</small></div></button>`).join('');
  $$('[data-q]').forEach((b) => (b.onclick = () => save(patchFor(b.dataset.q, !get(b.dataset.q)))));
  // tüm ayarlar kartları (soldaki menüyle aynı sıra)
  const cards = {
    clipboard: [on(s.clipboard.enabled), s.clipboard.enabled],
    layout: [`${active} widget açık`, s.showWidgets],
    apps: [s.widgets.categories ? `${s.apps.hidden.length} uygulama gizli` : 'Kapalı', s.widgets.categories],
    wallpaper: [s.wallpaper.rotateMinutes ? `${s.wallpaper.rotateMinutes} dk'da bir değişiyor` : 'Seç, ekle, değiştir', true],
    clock: [s.city, true],
    taskbar: [`Müzik ${on(s.taskbarMusic.enabled).toLocaleLowerCase('tr')} · arka plan ${on(s.musicBg.enabled).toLocaleLowerCase('tr')}`, s.taskbarMusic.enabled],
    music: ['Aç ve dinle', true],
    flyout: [on(s.flyout.onTrackChange || s.flyout.volumeKeys), s.flyout.onTrackChange || s.flyout.volumeKeys],
    games: ['Kitaplık ve profiller', true],
    boost: [on(s.booster.active), s.booster.active],
    speed: ['Temizleyici, açılış programları', true],
    nvidia: ['Çözünürlük, Hz, V-Sync, ekran kartı', true],
    fragma: [FR_TEXT[frState] || 'Engel aşma', frState !== 'off'],
    system: ['Genel ayarlar', true],
  };
  const card = ([id, title, icon]) => `<button class="card ${cards[id][1] ? '' : 'off'}" data-go="${id}">${ICONS[icon]}<div><b>${title}</b><small>${esc(cards[id][0])}</small></div><span class="chev">${ICONS.right}</span></button>`;
  $('#cards').innerHTML = GROUPS.map(([title, pages]) => {
    const shown = pages.filter(([id]) => cards[id]);
    return shown.length ? (title ? `<h3>${title}</h3>` : '') + shown.map(card).join('') : '';
  }).join('');
}
// çalan şarkı durum özetinde görünür
Media.on(() => { if (s.widgets) renderHome(); });
Media.init();

// ---------- Ekran düzeni ----------
// Kutuya tıkla: seç (aşağıda boyut ayarı). Tekerlek: boyut. Sürüklerken ızgaraya ve diğer widget'ların kenar/ortalarına oturur.
const GRID = 10, SNAP = 10; // masaüstü pikseli
let selected = null;
const scaleOf = (id) => Number(s.widgetScale?.[id]) || 1;
function setScale(id, v) {
  const sc = Math.round(Math.max(0.5, Math.min(2, v)) * 20) / 20; // %5 adım
  save({ widgetScale: { [id]: sc === 1 ? null : sc } });
}
// x, y: sürüklenen kutunun sol üstü (masaüstü pikseli). Diğer kutulara hizalanır, olmazsa ızgaraya oturur
function snapPos(r, x, y, others) {
  const snap = s.layoutSnap || {};
  let gx = null, gy = null, bx = SNAP + 1, by = SNAP + 1;
  if (snap.align !== false) {
    const mineX = [0, r.w / 2, r.w], mineY = [0, r.h / 2, r.h];
    const rawX = x, rawY = y;
    for (const o of others) {
      for (const t of [o.x, o.x + o.w / 2, o.x + o.w]) for (const m of mineX) { const d = Math.abs(rawX + m - t); if (d < bx) { bx = d; gx = t; x = t - m; } }
      for (const t of [o.y, o.y + o.h / 2, o.y + o.h]) for (const m of mineY) { const d = Math.abs(rawY + m - t); if (d < by) { by = d; gy = t; y = t - m; } }
    }
    // ekranın ortası da hizalama çizgisidir
    const cx = layout.width / 2, dc = Math.abs(rawX + r.w / 2 - cx);
    if (dc < bx) { gx = cx; x = cx - r.w / 2; }
  }
  if (snap.grid !== false) {
    if (gx === null) x = Math.round(x / GRID) * GRID;
    if (gy === null) y = Math.round(y / GRID) * GRID;
  }
  return { x: Math.round(x), y: Math.round(y), gx, gy };
}
function renderStage() {
  if (dragging) return;
  const stage = $('#stage');
  const W = stage.clientWidth;
  if (!W) return;
  const k = W / layout.width;
  stage.style.height = layout.height * k + 'px';
  stage.innerHTML = '<i class="guide gx" hidden></i><i class="guide gy" hidden></i>';
  const visible = layout.rects.filter((r) => s.widgets[r.id]);
  if (selected && !visible.some((r) => r.id === selected)) selected = null;
  for (const r of visible) {
    const box = document.createElement('div');
    box.className = 'box' + (r.id === selected ? ' sel' : '');
    Object.assign(box.style, { left: r.x * k + 'px', top: r.y * k + 'px', width: r.w * k + 'px', height: r.h * k + 'px' });
    const sc = scaleOf(r.id);
    box.innerHTML = `<span>${WIDGETS[r.id]?.[0] || r.id}${sc !== 1 ? `<small> %${Math.round(sc * 100)}</small>` : ''}</span><button title="Kaldır">${ICONS.close}</button>`;
    $('button', box).onpointerdown = (e) => e.stopPropagation();
    $('button', box).onclick = () => save({ widgets: { [r.id]: false } });
    box.onwheel = (e) => { e.preventDefault(); selected = r.id; setScale(r.id, scaleOf(r.id) + (e.deltaY < 0 ? 0.05 : -0.05)); };
    box.onpointerdown = (e) => {
      dragging = true; box.classList.add('drag'); box.setPointerCapture(e.pointerId);
      const sx = e.clientX, sy = e.clientY;
      const others = visible.filter((o) => o.id !== r.id);
      let x = r.x, y = r.y, moved = false;
      const gxEl = $('.gx', stage), gyEl = $('.gy', stage);
      box.onpointermove = (ev) => {
        if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
        moved = true;
        const rawX = Math.max(0, Math.min(r.x + (ev.clientX - sx) / k, layout.width - r.w));
        const rawY = Math.max(0, Math.min(r.y + (ev.clientY - sy) / k, layout.height - r.h));
        // Alt basılıyken serbest
        const p = ev.altKey ? { x: Math.round(rawX), y: Math.round(rawY), gx: null, gy: null } : snapPos(r, rawX, rawY, others);
        x = p.x; y = p.y;
        box.style.left = x * k + 'px'; box.style.top = y * k + 'px';
        gxEl.hidden = p.gx === null; gyEl.hidden = p.gy === null;
        if (p.gx !== null) gxEl.style.left = p.gx * k + 'px';
        if (p.gy !== null) gyEl.style.top = p.gy * k + 'px';
      };
      box.onpointerup = box.onpointercancel = () => {
        box.onpointermove = box.onpointerup = box.onpointercancel = null;
        box.classList.remove('drag'); dragging = false;
        gxEl.hidden = gyEl.hidden = true;
        if (moved) { r.x = x; r.y = y; save({ widgetPos: { [r.id]: { x, y } } }); }
        else { selected = selected === r.id ? null : r.id; renderStage(); }
      };
    };
    stage.appendChild(box);
  }
  renderSizeBar();
}
// Seçili widget'ın boyut çubuğu
function renderSizeBar() {
  const bar = $('#size-bar');
  if (!selected) { bar.innerHTML = '<small>Boyutunu değiştirmek için yukarıda bir widget\'a tıkla ya da üzerinde fare tekerleğini çevir.</small>'; return; }
  const sc = scaleOf(selected);
  bar.innerHTML = `<b>${WIDGETS[selected]?.[0] || selected}</b><span>Boyut</span><input type="range" min="50" max="200" step="5" value="${Math.round(sc * 100)}" /><output>%${Math.round(sc * 100)}</output>
    <button class="btn" data-sz="-">−</button><button class="btn" data-sz="+">+</button><button class="btn" data-sz="0">%100</button>`;
  const range = $('input', bar), out = $('output', bar);
  range.oninput = () => (out.textContent = '%' + range.value);
  range.onchange = () => setScale(selected, range.value / 100);
  $$('[data-sz]', bar).forEach((b) => (b.onclick = () => setScale(selected, b.dataset.sz === '0' ? 1 : sc + (b.dataset.sz === '+' ? 0.1 : -0.1))));
}
// Tümünü hizala: ızgaraya oturt; aynı sıradakilerin üst kenarını, aynı sütundakilerin sol kenarını eşitle.
// "Boyutları da eşitle" açıksa aynı sütundaki widget'lar aynı genişliğe getirilir ve üst üste binmesinler diye alt alta dizilir.
function alignAll() {
  const wide = (r) => r.w > layout.width * 0.4; // menü çubuğu, ortadaki saat, dock gibi geniş olanlar boyutlanmaz
  const rs = layout.rects.filter((r) => s.widgets[r.id]).map((r) => {
    const sc = scaleOf(r.id);
    return { ...r, sc, bw: r.w / sc, bh: r.h / sc, x: Math.round(r.x / GRID) * GRID, y: Math.round(r.y / GRID) * GRID };
  });
  const groups = (key, tol, list = rs) => {
    const out = [], sorted = [...list].sort((a, b) => a[key] - b[key]);
    for (const r of sorted) { const g = out[out.length - 1]; if (g && r[key] - g[0][key] <= tol) g.push(r); else out.push([r]); }
    return out.filter((g) => g.length > 1);
  };
  for (const g of groups('y', 30)) { const v = Math.min(...g.map((r) => r.y)); g.forEach((r) => (r.y = v)); } // aynı sıra
  for (const g of groups('x', 30)) { const v = Math.min(...g.map((r) => r.x)); g.forEach((r) => (r.x = v)); } // aynı sütun
  const scales = {};
  if (s.layoutSnap?.size !== false) {
    for (const g of groups('x', 30, rs.filter((r) => !wide(r)))) {
      const widths = g.map((r) => r.w).sort((a, b) => a - b);
      const target = widths[Math.floor(widths.length / 2)]; // ortanca genişlik
      const byY = [...g].sort((a, b) => a.y - b.y);
      let prevOld = null, prevNew = null;
      for (const r of byY) {
        const sc = Math.round(Math.max(0.5, Math.min(2, target / r.bw)) * 20) / 20;
        const h = r.bh * sc, gap = prevOld ? Math.max(10, r.y - (prevOld.y + prevOld.h)) : 0;
        const oldBox = { y: r.y, h: r.h };
        if (prevNew) r.y = Math.round((prevNew.y + prevNew.h + gap) / GRID) * GRID; // eski aralık korunur
        scales[r.id] = sc === 1 ? null : sc;
        prevOld = oldBox; prevNew = { y: r.y, h };
      }
    }
  }
  const patch = { widgetPos: Object.fromEntries(rs.map((r) => [r.id, { x: r.x, y: r.y }])) };
  if (Object.keys(scales).length) patch.widgetScale = scales;
  save(patch);
}
$('#align-all').onclick = alignAll;
// ---------- Sayfa açıklamaları (her başlığın altına) ----------
const PAGE_DESC = {
  home: 'Masaüstünü, müziği ve oyun performansını tek yerden yönet.',
  layout: "Masaüstündeki widget'ları ekle, sürükleyerek yerleştir, boyutlandır ve hizala.",
  apps: 'Masaüstündeki Uygulamalar kutusunda neyin, hangi grupta görüneceğini seç.',
  wallpaper: 'Duvar kağıdını seç, kendi resim ve videolarını ekle, otomatik değiştir.',
  clock: 'Ortadaki saatin dili, yazı tipi ve boyutu; hava durumu şehri ve dünya saatleri.',
  taskbar: "Görev çubuğundaki müzik ve bilgi widget'ları, şeffaflık, müzik videosu arka planı ve Dinamik ada.",
  clipboard: 'Kopyaladığın metinler burada birikir; ara, yeniden kopyala, sabitle.',
  music: '',
  flyout: 'Şarkı değişince ya da ses ayarlanınca çıkan küçük pencere.',
  games: 'Bilgisayardaki oyunların; tek tıkla aç, oynama süresini gör, oyuna özel ayar yap.',
  boost: 'Oyun oynarken arka planı hafiflet: güç planı, bellek, gereksiz uygulamalar.',
  speed: 'Gereksiz dosyaları temizle, açılışta başlayan programları yönet.',
  nvidia: 'Ekran kartı bilgisi, çözünürlük ve yenileme hızı, eşitleme (V-Sync) ve oyun başına grafik ayarları.',
  fragma: 'Ayrı kurulan fragma programının durumu ve ayarları.',
  system: 'Cyaturn Desk ile ilgili genel ayarlar.',
};
$$('.page').forEach((p) => {
  const h = $('h2.big', p), d = PAGE_DESC[p.dataset.page];
  if (!h || !d) return;
  const el = document.createElement('p');
  el.className = 'page-desc'; el.textContent = d;
  (h.closest('.ytm-head') || h).after(el);
});

// ---------- Widget listesi: kategoriler, arama, kartlar ----------
const W_CATS = [
  ['clockcal', 'Saat & Takvim', ['bigclock', 'clock', 'analog', 'lockclock', 'calendar', 'countdown', 'yearbar', 'greeting']],
  ['weather', 'Hava', ['weather', 'forecast', 'hourly', 'sun', 'air', 'moon', 'prayer']],
  ['music', 'Müzik', ['media', 'vinyl', 'eq', 'visualizer', 'volume']],
  ['system', 'Sistem', ['stats', 'gauges', 'disk', 'network', 'gpu', 'uptime', 'control', 'power', 'menubar', 'dock', 'workspaces', 'themes']],
  ['work', 'Verimlilik', ['search', 'categories', 'notes', 'todo', 'timers', 'habits', 'water', 'clips', 'links', 'folders', 'phone', 'photo']],
  ['tools', 'Araçlar', ['calc', 'converter', 'currency', 'crypto', 'password', 'random', 'breathe']],
];
let wlTab = 'all';
function widgetCat(id) { return (W_CATS.find(([, , ids]) => ids.includes(id)) || ['other'])[0]; }
function renderWidgetTabs() {
  const active = Object.keys(WIDGETS).filter((k) => s.widgets[k]).length;
  const tabs = [['all', 'Tümü'], ['on', `Açık (${active})`], ...W_CATS.map(([id, name]) => [id, name])];
  $('#wl-tabs').innerHTML = tabs.map(([id, name]) => `<button class="chip-btn ${wlTab === id ? 'on' : ''}" data-tab="${id}">${name}</button>`).join('');
  $$('[data-tab]', $('#wl-tabs')).forEach((b) => (b.onclick = () => { wlTab = b.dataset.tab; renderWidgetList(); }));
}
function renderWidgetList() {
  renderWidgetTabs();
  const q = $('#wl-q').value.trim().toLocaleLowerCase('tr');
  const list = Object.entries(WIDGETS).filter(([id, [name, desc]]) => {
    if (wlTab === 'on' && !s.widgets[id]) return false;
    if (wlTab !== 'all' && wlTab !== 'on' && widgetCat(id) !== wlTab) return false;
    return !q || (name + ' ' + desc).toLocaleLowerCase('tr').includes(q);
  });
  const box = $('#widget-list');
  box.innerHTML = list.map(([id, [name, desc]]) => {
    const on = !!s.widgets[id], moved = s.widgetPos?.[id], sc = Number(s.widgetScale?.[id]) || 1;
    return `<div class="wcard ${on ? 'on' : ''}"><div><b>${name}${on && sc !== 1 ? ` <em>%${Math.round(sc * 100)}</em>` : ''}</b><small>${desc}</small></div>
      ${on && (moved || sc !== 1) ? `<button class="mini" data-reset="${id}" title="Konumu ve boyutu sıfırla">${ICONS.refresh}</button>` : ''}
      <label class="tg" title="${on ? 'Kaldır' : 'Ekle'}"><input type="checkbox" data-w="${id}" ${on ? 'checked' : ''} /><span></span></label></div>`;
  }).join('') || '<div class="wempty">Bu filtrede widget yok.</div>';
  $$('[data-w]', box).forEach((b) => (b.onchange = () => save({ widgets: { [b.dataset.w]: b.checked } })));
  $$('[data-reset]', box).forEach((b) => (b.onclick = () => save({ widgetPos: { [b.dataset.reset]: null }, widgetScale: { [b.dataset.reset]: null } })));
}
$('#wl-q').oninput = renderWidgetList;
$('#pos-reset').onclick = async () => { await save({ widgetPos: null, widgetScale: null }); await save({ widgetPos: {}, widgetScale: {} }); };
addEventListener('resize', renderStage);

// ---------- Duvar kağıdı sürükle-bırak ----------
const clearDrop = () => $('#wp-drop').classList.remove('drop');
document.addEventListener('dragover', (e) => {
  e.preventDefault(); clearDrop();
  const c = e.target.closest?.('#wp-drop');
  e.dataTransfer.dropEffect = c ? 'link' : 'none';
  c?.classList.add('drop');
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) clearDrop(); });
document.addEventListener('drop', (e) => {
  e.preventDefault(); clearDrop();
  if (!e.target.closest?.('#wp-drop')) return;
  const paths = [...e.dataTransfer.files].map((f) => aura.pathOf(f)).filter(Boolean);
  if (paths.length) addWallpapers(paths);
});
// ---------- Genel ayar alanları ----------
function renderFields() {
  $$('[data-k]').forEach((el) => {
    if (el === document.activeElement && el.type !== 'checkbox') return;
    const v = get(el.dataset.k);
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
  });
  const c = s.taskbar.color || '#00000040';
  if (document.activeElement !== $('#tb-color')) $('#tb-color').value = c.slice(0, 7);
  if (document.activeElement !== $('#tb-alpha')) $('#tb-alpha').value = parseInt(c.slice(7, 9) || 'ff', 16);
  $('#off-v').textContent = s.taskbarMusic.offset + ' px';
  $('#w-v').textContent = s.taskbarMusic.width + ' px';
  $('#op-v').textContent = '%' + s.taskbar.opacity;
  $('#sc-v').textContent = Math.round(s.clockScale * 100) + '%';
  $('#font-v').textContent = 'Ortadaki büyük saatte kullanılır';
}
$$('[data-k]').forEach((el) => {
  el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.hasAttribute('data-num')) v = Number(v) || 0;
    save(patchFor(el.dataset.k, v));
  });
});
const saveColor = () => save({ taskbar: { color: $('#tb-color').value + (+$('#tb-alpha').value).toString(16).padStart(2, '0') } });
$('#tb-color').oninput = saveColor; $('#tb-alpha').oninput = saveColor;
$('#font-pick').onclick = () => aura.invoke('font:pick');
async function addWallpapers(paths) {
  $('#wp-msg').textContent = 'Ekleniyor…';
  const r = await aura.invoke('wallpaper:add', paths);
  $('#wp-msg').textContent = `${r.added} duvar kağıdı eklendi${r.skipped ? `, ${r.skipped} dosya desteklenmiyor` : ''}. Seçicideki "Benim" sekmesinden uygulayabilirsin.`;
}
$('#wp-add').onclick = () => addWallpapers();
$('#picker').onclick = () => aura.send('win:open', 'picker');
$('#fly-test').onclick = () => aura.send('flyout:show', 'media');
// ---------- Müzik ----------
// gömülü görünüm bu alanın üstüne yerleştirilir (sayfa gizlenince alan 0 olur)
const ytmHost = $('#ytm-host');
function placeMusic() {
  const r = ytmHost.getBoundingClientRect();
  aura.send('music:bounds', r.width && r.height ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);
}
new ResizeObserver(placeMusic).observe(ytmHost);
let musicProviders = [];
function showProvider(id) {
  const p = musicProviders.find((x) => x.id === id);
  if (!p) return;
  $('#music-note').hidden = p.embed;
  $('#music-note b').textContent = p.name;
  ytmHost.hidden = !p.embed;
  placeMusic();
}
aura.invoke('music:list').then(({ providers, current }) => {
  musicProviders = providers;
  $('#music-provider').innerHTML = providers.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
  $('#music-provider').value = current;
  showProvider(current);
});
$('#music-provider').onchange = async (e) => { await save({ music: { provider: e.target.value } }); showProvider(e.target.value); };
$('#music-browser').onclick = $('#music-open').onclick = () => aura.send('music:browser');

// ---------- Dünya saatleri ----------
const wcRows = () => $$('#wc .wc-row').map((r) => ({ name: $('.n', r).value.trim(), tz: $('.z', r).value.trim() }));
function renderWc(list) {
  $('#wc').innerHTML = list.map((c) => `<div class="wc-row"><input type="text" class="n" value="${esc(c.name)}" placeholder="İsim" /><input type="text" class="z" value="${esc(c.tz)}" placeholder="Europe/Istanbul" /><button class="btn rm">✕</button></div>`).join('');
  $$('#wc .rm').forEach((b) => (b.onclick = () => b.parentElement.remove()));
}
$('#wc-add').onclick = () => renderWc([...wcRows(), { name: '', tz: '' }]);
$('#wc-save').onclick = () => {
  const bad = [];
  const list = wcRows().filter((c) => {
    if (!c.name || !c.tz) return false;
    try { new Intl.DateTimeFormat('en', { timeZone: c.tz }); return true; } catch { bad.push(c.tz); return false; }
  });
  $('#wc-msg').textContent = bad.length ? 'Geçersiz saat dilimi: ' + bad.join(', ') : 'Kaydedildi';
  if (!bad.length) save({ worldClocks: list });
};

// ---------- Oyunlarım ----------
let gameData = { games: [], current: null }, openProfile = null;
const playTime = (sec = 0) => (sec < 60 ? 'Henüz oynanmadı' : sec < 3600 ? `${Math.floor(sec / 60)} dk` : `${(sec / 3600).toFixed(1)} saat`);
async function loadGames() {
  gameData = await aura.invoke('games:list');
  renderGames();
}
function renderGames() {
  const grid = $('#game-grid');
  grid.innerHTML = gameData.games.length ? '' : '<p class="hint">Oyun bulunamadı. <b>+ Oyun ekle</b> ile ekleyebilirsin.</p>';
  for (const g of gameData.games) {
    const card = document.createElement('div');
    card.className = 'game' + (gameData.current?.id === g.id ? ' playing' : '');
    card.innerHTML = `<button class="art" title="Oyna">${g.cover ? `<img src="${esc(g.cover)}" />` : '<span class="ico"></span>'}</button>
      <b class="ellipsis">${esc(g.name)}</b><small data-time="${esc(g.id)}"></small><button class="btn">Profil</button>`;
    if (!g.cover) { const ico = $('.ico', card); if (g.iconPath) paintIcon(ico, { path: g.iconPath }); else ico.innerHTML = ICONS.game; }
    $('.art', card).onclick = () => aura.invoke('games:launch', g.id);
    $('.btn', card).onclick = () => { openProfile = openProfile === g.id ? null : g.id; renderProfile(); };
    grid.appendChild(card);
  }
  syncGames();
  renderProfile();
}
function syncGames() {
  $$('[data-time]').forEach((el) => {
    const g = gameData.games.find((x) => x.id === el.dataset.time);
    el.textContent = `${g?.source || ''} · ${gameData.current?.id === el.dataset.time ? 'Şu an açık' : playTime(s.games?.stats?.[el.dataset.time]?.seconds)}`;
  });
}
function renderProfile() {
  const box = $('#game-profile');
  const g = gameData.games.find((x) => x.id === openProfile);
  if (!g) { box.innerHTML = ''; return; }
  const p = { ...g.profile, ...s.games.profiles?.[g.id] };
  const rows = [['auto', 'Açılınca otomatik hızlandır'], ['priority', 'Oyuna yüksek işlemci önceliği ver'], ['memory', 'Belleği boşalt'], ['power', 'Yüksek performans güç planı'], ['overlay', 'Oyun içi göstergeyi aç']];
  box.innerHTML = `<h3>${esc(g.name)} profili</h3>` + rows.map(([k, label]) => `<div class="row"><div class="l"><b>${label}</b></div><label class="tg"><input type="checkbox" data-p="${k}" ${p[k] ? 'checked' : ''} /><span></span></label></div>`).join('') +
    (g.source === 'Elle' ? '<button class="btn" id="game-del">Listeden kaldır</button>' : '');
  $$('[data-p]', box).forEach((c) => (c.onchange = () => save({ games: { profiles: { [g.id]: { [c.dataset.p]: c.checked } } } })));
  const del = $('#game-del', box);
  if (del) del.onclick = async () => { await aura.invoke('games:remove', g.id); openProfile = null; loadGames(); };
  box.scrollIntoView({ block: 'nearest' });
}
$('#game-add').onclick = async () => { if (await aura.invoke('games:add')) loadGames(); };
$('#game-refresh').onclick = loadGames;
$('#overlay-test').onclick = () => aura.send('overlay:toggle');
aura.on('game:current', (c) => { gameData.current = c; renderGames(); });

// ---------- Açılış programları ve ağ ----------
async function loadStartup() {
  const box = $('#startup-list');
  box.innerHTML = '<p class="hint">Yükleniyor…</p>';
  const list = await aura.invoke('startup:list');
  box.innerHTML = list.length ? '' : '<p class="hint">Açılışta başlayan program bulunamadı.</p>';
  for (const i of list) {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="l"><b class="ellipsis">${esc(i.name)}</b><small class="ellipsis" style="display:block">${esc(i.command)}</small></div><label class="tg"><input type="checkbox" ${i.enabled ? 'checked' : ''} /><span></span></label>`;
    $('input', row).onchange = async (e) => { if (!(await aura.invoke('startup:set', i.name, i.kind, e.target.checked))) e.target.checked = !e.target.checked; };
    box.appendChild(row);
  }
}
$('#startup-refresh').onclick = loadStartup;
$('#dns-go').onclick = async () => { $('#dns-msg').textContent = (await aura.invoke('dns:flush')) ? 'DNS önbelleği temizlendi.' : 'Temizlenemedi.'; };

function showFps(state) {
  $('#fps-msg').textContent = {
    granted: 'Hazır: gösterge FPS değerini okuyabilir.',
    pending: 'Yetki verildi. Etkin olması için Windows oturumunu kapatıp aç.',
    none: 'FPS okumak için hesabın "Performance Log Users" grubuna eklenmeli. Windows yönetici onayı ister.',
  }[state];
  $('#fps-go').hidden = state !== 'none';
}
$('#fps-go').onclick = async () => { $('#fps-msg').textContent = 'Yönetici onayı bekleniyor…'; showFps(await aura.invoke('fps:request')); };

// ---------- Oyun modu ----------
let closeSet = null;
function syncBoost() {
  const b = s.booster;
  if (!closeSet) closeSet = new Set(b.close || []);
  $('#boost-title').textContent = b.active ? 'Oyun modu açık' : 'Oyun modu kapalı';
  $('#boost-go').textContent = b.active ? 'Kapat' : 'Hızlandır';
  if (document.activeElement !== $('#boost-power')) $('#boost-power').checked = b.power;
  if (document.activeElement !== $('#boost-mem')) $('#boost-mem').checked = b.memory;
}
$('#boost-power').onchange = (e) => save({ booster: { power: e.target.checked } });
$('#boost-mem').onchange = (e) => save({ booster: { memory: e.target.checked } });
$('#boost-go').onclick = async () => {
  const btn = $('#boost-go');
  btn.disabled = true;
  if (s.booster.active) {
    const ok = await aura.invoke('boost:stop');
    $('#boost-msg').textContent = ok ? 'Eski güç planına dönüldü.' : 'Güç planı geri alınamadı.';
  } else {
    $('#boost-msg').textContent = 'Uygulanıyor…';
    const r = await aura.invoke('boost:start', { close: [...closeSet], power: $('#boost-power').checked, memory: $('#boost-mem').checked });
    const parts = [];
    if (r.power !== undefined) parts.push(r.power ? 'yüksek performans açık' : 'bu bilgisayarda yüksek performans planı yok');
    if (r.memory) parts.push(`${r.memory.freedMb} MB bellek boşaldı`);
    if (r.closed) parts.push(`${r.closed.requested - r.closed.remaining.length} uygulama kapandı${r.closed.remaining.length ? `, açık kalan: ${r.closed.remaining.join(', ')}` : ''}`);
    $('#boost-msg').textContent = parts.join(' · ') || 'Seçili işlem yok.';
    loadProcesses();
  }
  btn.disabled = false;
};
$('#mem-go').onclick = async () => {
  $('#mem-msg').textContent = 'Boşaltılıyor…';
  const r = await aura.invoke('boost:memory');
  $('#mem-msg').textContent = `${r.freedMb} MB boşaldı (${r.processes} süreç)`;
};
async function loadProcesses() {
  $('#proc-list').innerHTML = '<p class="hint">Yükleniyor…</p>';
  const list = await aura.invoke('boost:processes');
  $('#proc-list').innerHTML = list.map((p) => `<label class="row check"><input type="checkbox" value="${esc(p.name)}" ${closeSet?.has(p.name) ? 'checked' : ''} />
    <div class="l"><b class="ellipsis">${esc(p.title || p.name)}</b><small>${esc(p.name)}.exe${p.window ? ' · pencere açık' : ''}</small></div><span>${p.mb} MB</span></label>`).join('');
  $$('#proc-list input').forEach((c) => (c.onchange = () => {
    c.checked ? closeSet.add(c.value) : closeSet.delete(c.value);
    save({ booster: { close: [...closeSet] } });
  }));
}
$('#proc-refresh').onclick = loadProcesses;
async function scanJunk() {
  $('#junk-msg').textContent = 'Taranıyor…';
  const list = await aura.invoke('junk:scan');
  $('#junk-list').innerHTML = list.map((j) => `<label class="row check"><input type="checkbox" value="${j.id}" ${j.mb ? 'checked' : ''} />
    <div class="l"><b>${esc(j.name)}</b><small class="ellipsis">${esc(j.path)}</small></div><span>${j.mb} MB · ${j.files} dosya</span></label>`).join('');
  $('#junk-msg').textContent = `Toplam ${list.reduce((n, j) => n + j.mb, 0)} MB. Silinenler geri dönüşüm kutusuna gitmez.`;
  $('#junk-clean').hidden = false;
}
$('#junk-scan').onclick = scanJunk;
confirmButton($('#junk-clean'), 'Seçilenleri temizle', async () => {
  const ids = $$('#junk-list input:checked').map((c) => c.value);
  if (!ids.length) return;
  $('#junk-msg').textContent = 'Temizleniyor…';
  const r = await aura.invoke('junk:clean', ids);
  await scanJunk();
  $('#junk-msg').textContent = `${r.files} dosya silindi, ${r.mb} MB açıldı.`;
});
// İlk tıklamada onay ister
function confirmButton(btn, label, action) {
  btn.onclick = () => {
    if (btn.classList.contains('danger')) { btn.classList.remove('danger'); btn.textContent = label; return action(); }
    btn.classList.add('danger'); btn.textContent = 'Emin misin?';
  };
  btn.onmouseleave = () => { btn.classList.remove('danger'); btn.textContent = label; };
}

// ---------- Uygulamalar: göster / gizle / ekle ----------
let appItems = [];
const saveApps = (patch) => save({ apps: patch });
function filterApps() {
  const q = $('#app-q').value.trim().toLocaleLowerCase('tr');
  $$('#app-list .row').forEach((r) => r.classList.toggle('filtered', !!q && !r.dataset.name.includes(q)));
}
function syncApps() {
  if (!s.apps) return;
  const hidden = new Set(s.apps.hidden);
  $$('#app-list .row').forEach((r) => {
    const on = !hidden.has(r.dataset.id);
    $('input', r).checked = on;
    r.classList.toggle('off', !on);
  });
  $('#app-count').textContent = appItems.length ? `${appItems.filter((a) => !hidden.has(a.id)).length} / ${appItems.length} uygulama gösteriliyor` : 'Yükleniyor…';
}
async function loadAppList() {
  appItems = await aura.invoke('apps:list');
  const box = $('#app-list');
  box.innerHTML = '';
  for (const a of appItems) {
    const row = document.createElement('div');
    row.className = 'row';
    row.dataset.id = a.id;
    row.dataset.name = a.name.toLocaleLowerCase('tr');
    row.innerHTML = `<div class="ico"></div><div class="l"><b class="ellipsis">${esc(a.name)}</b>${a.custom ? '<small>Elle eklendi</small>' : ''}</div>
      ${a.custom ? '<button class="btn">Kaldır</button>' : ''}<label class="tg" title="Masaüstünde göster"><input type="checkbox" /><span></span></label>`;
    paintIcon($('.ico', row), a);
    $('input', row).onchange = (e) => {
      const hidden = new Set(s.apps.hidden);
      e.target.checked ? hidden.delete(a.id) : hidden.add(a.id);
      saveApps({ hidden: [...hidden] });
    };
    const remove = $('button', row);
    if (remove) remove.onclick = () => aura.invoke('apps:remove', a.id);
    box.appendChild(row);
  }
  syncApps();
  filterApps();
  if ($('#search').value) runSearch();
}
$('#app-q').oninput = filterApps;
$('#app-add').onclick = () => aura.invoke('apps:add');
$('#app-all').onclick = () => saveApps({ hidden: [] });
$('#app-none').onclick = () => saveApps({ hidden: appItems.map((a) => a.id) });
aura.on('apps:changed', loadAppList);

// ---------- Wallpaper Engine ayarları ----------
let weMonitor = 0;
const toHex = (v) => '#' + String(v).split(' ').slice(0, 3).map((n) => Math.round(Math.min(1, Math.max(0, +n || 0)) * 255).toString(16).padStart(2, '0')).join('');
const fromHex = (h) => [1, 3, 5].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join(' ');

async function loadWe() {
  const info = await aura.invoke('wallpaper:properties', weMonitor);
  weMonitor = info.monitor ?? 0;
  $('#we-monitor').innerHTML = info.monitors.map((m) => `<option value="${m}" ${m === weMonitor ? 'selected' : ''}>Monitör ${m + 1}</option>`).join('');
  $('#we-title').textContent = info.title ? info.title : 'Açık duvar kağıdı bulunamadı.';
  const box = $('#we-props');
  box.innerHTML = info.title && !info.props.length ? '<p class="hint">Bu duvar kağıdının ayarlanabilir bir özelliği yok.</p>' : '';
  for (const p of info.props) {
    const row = document.createElement('div');
    if (p.type === 'text' || p.type === 'group') { row.className = 'row sub'; row.innerHTML = `<b>${esc(p.label)}</b>`; box.appendChild(row); continue; }
    row.className = 'row';
    const control = {
      bool: () => `<label class="tg"><input type="checkbox" ${p.value === true || p.value === 'true' || p.value === 1 ? 'checked' : ''} /><span></span></label>`,
      slider: () => `<input type="range" class="grow" min="${+p.min || 0}" max="${p.max ?? 100}" step="${p.step}" value="${+p.value || 0}" /><span class="num">${+(+p.value || 0).toFixed(2)}</span>`,
      color: () => `<input type="color" value="${toHex(p.value)}" />`,
      combo: () => `<select>${p.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(p.value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`,
      textinput: () => `<input type="text" value="${esc(p.value)}" />`,
    }[p.type]();
    row.innerHTML = `<div class="l"><b>${esc(p.label)}</b></div>${control}`;
    const input = $('input, select', row);
    input.onchange = () => {
      const v = p.type === 'bool' ? input.checked : p.type === 'color' ? fromHex(input.value) : input.value;
      aura.invoke('wallpaper:setProperty', weMonitor, p.key, v);
    };
    if (p.type === 'slider') input.oninput = () => ($('.num', row).textContent = +(+input.value).toFixed(2));
    box.appendChild(row);
  }
  if ($('#search').value) runSearch();
}
$('#we-monitor').onchange = (e) => { weMonitor = +e.target.value; loadWe(); };
$('#we-refresh').onclick = loadWe;
$('#we-open').onclick = () => aura.send('wallpaper:openEngine');
$$('[data-we]').forEach((b) => (b.onclick = () => aura.send('wallpaper:control', b.dataset.we)));
// Wallpaper Engine ayar dosyasını biraz gecikmeyle yazar
aura.on('wallpaper:current', () => setTimeout(loadWe, 1500));

// ---------- Saat yazı tipleri ----------
let customLoaded = null;
function renderFonts() {
  const sample = s.clockLang === 'tr' ? 'PERŞEMBE' : 'THURSDAY';
  const all = [...CLOCK_FONTS, ...(s.clockFontUrl ? [{ id: 'custom', name: decodeURIComponent(s.clockFontUrl.split('/').pop()), family: 'AuraCustom' }] : [])];
  $('#fonts').innerHTML = all.map((f) => `<button class="font ${(s.clockFont || 'default') === f.id ? 'on' : ''}" data-font="${f.id}"><b style="font-family:'${f.family}', Bahnschrift">${sample}</b><small>${esc(f.name)}</small></button>`).join('');
  $$('[data-font]').forEach((b) => (b.onclick = () => save({ clockFont: b.dataset.font })));
  if (s.clockFontUrl && customLoaded !== s.clockFontUrl) {
    customLoaded = s.clockFontUrl;
    new FontFace('AuraCustom', `url("${s.clockFontUrl}")`).load().then((f) => document.fonts.add(f)).catch(() => {});
  }
}

// ---------- NVIDIA ----------
let nvGames = [], rateTimer = null;
async function loadNvGames() {
  const box = $('#nv-games');
  nvGames = await aura.invoke('nvidia:games');
  box.innerHTML = nvGames.length ? '' : '<p class="hint">Oyun bulunamadı.</p>';
  for (const g of nvGames) {
    const row = document.createElement('div');
    row.className = 'row';
    const found = g.exes.length > 0;
    row.innerHTML = `<div class="l"><b>${esc(g.name)}</b><small class="ellipsis" style="display:block">${esc(found ? g.exes[0] : 'Oyun dosyası bulunamadı')}</small></div>
      <label class="tg"><input type="checkbox" ${g.dedicated ? 'checked' : ''} ${found ? '' : 'disabled'} /><span></span></label>`;
    $('input', row).onchange = async (e) => { await aura.invoke('nvidia:set', [g.id], e.target.checked); loadNvGames(); };
    box.appendChild(row);
  }
}
async function loadMonitors() {
  const list = await aura.invoke('nvidia:monitors');
  const box = $('#nv-monitors');
  box.innerHTML = '';
  list.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'row';
    const resKey = (r) => r.width + 'x' + r.height;
    row.innerHTML = `<div class="l"><b>Ekran ${i + 1}${m.primary ? ' (ana)' : ''} · ${m.width}×${m.height} · ${m.hz} Hz</b><small>${esc(m.adapter)} · en yüksek ${m.max} Hz</small></div>
      <div class="mon-ctl"><select class="mon-res">${m.modes.map((r) => `<option value="${resKey(r)}">${r.width} × ${r.height}${r.width === m.width && r.height === m.height ? ' (şu an)' : ''}</option>`).join('')}</select>
      <select class="mon-hz"></select><button class="btn accent">Uygula</button></div>`;
    const res = $('.mon-res', row), hz = $('.mon-hz', row), btn = $('button', row);
    res.value = m.width + 'x' + m.height;
    const fillHz = () => {
      const r = m.modes.find((x) => resKey(x) === res.value);
      hz.innerHTML = r.hz.map((h) => `<option value="${h}">${h} Hz</option>`).join('');
      hz.value = r.hz.includes(m.hz) ? m.hz : r.hz[0];
    };
    const same = () => res.value === m.width + 'x' + m.height && +hz.value === m.hz;
    fillHz();
    btn.disabled = true;
    res.onchange = () => { fillHz(); btn.disabled = same(); };
    hz.onchange = () => (btn.disabled = same());
    btn.onclick = () => { const r = m.modes.find((x) => resKey(x) === res.value); tryRate(m.device, r.width, r.height, +hz.value); };
    box.appendChild(row);
  });
}
function endRate(message) {
  clearInterval(rateTimer);
  $('#nv-rate-msg').textContent = message;
  loadMonitors();
}
async function tryRate(device, w, h, hz) {
  const r = await aura.invoke('nvidia:mode', device, w, h, hz);
  if (!r.ok) return ($('#nv-rate-msg').textContent = r.game ? 'Oyun açıkken ekran ayarı değiştirilmez.' : 'Bu ayar uygulanamadı.');
  let left = r.seconds;
  const msg = $('#nv-rate-msg');
  msg.innerHTML = `<span></span> <button class="btn accent" id="nv-keep">Bu ayarı koru</button> <button class="btn" id="nv-revert">Geri dön</button>`;
  const tick = () => ($('span', msg).textContent = `${r.width}×${r.height} · ${r.hz} Hz deneniyor, ${Math.max(0, left--)} saniye içinde onayla.`);
  tick();
  clearInterval(rateTimer);
  rateTimer = setInterval(tick, 1000);
  $('#nv-keep').onclick = async () => endRate((await aura.invoke('nvidia:keep')) ? `${r.width}×${r.height} · ${r.hz} Hz kaydedildi.` : 'Kaydedilemedi.');
  $('#nv-revert').onclick = async () => { await aura.invoke('nvidia:revert'); endRate('Eski ayara dönüldü.'); };
}
aura.on('nvidia:reverted', () => endRate('Onay gelmedi, eski ayara dönüldü.'));
// ---------- Eşitleme ----------
function showSync(st) {
  if (!st) return;
  $('#sync-windowed').checked = st.windowed;
  $('#sync-vrr').checked = st.vrr;
  $('#sync-vsync').value = st.vsync || 'default';
  $('#sync-vsync').disabled = !st.nvidia;
  if (!st.nvidia) $('#sync-msg').textContent = 'Dikey eşitleme için NVIDIA sürücüsü gerekir.';
}
async function setSync(patch, done) {
  $('#sync-msg').textContent = 'Uygulanıyor…';
  showSync(await aura.invoke('display:sync:set', patch));
  $('#sync-msg').textContent = done;
}
$('#sync-windowed').onchange = (e) => setSync({ windowed: e.target.checked }, 'Kaydedildi. Açık oyunlarda yeniden başlatınca geçerli olur.');
$('#sync-vrr').onchange = (e) => setSync({ vrr: e.target.checked }, 'Kaydedildi. Açık oyunlarda yeniden başlatınca geçerli olur.');
$('#sync-vsync').onchange = (e) => setSync({ vsync: e.target.value }, 'Oyunlarım listesindeki oyunlara uygulandı. Oyunu yeniden başlatınca geçerli olur.');
async function loadNvidia() {
  loadNvGames(); loadMonitors(); loadNv3d(); loadGameOpt();
  aura.invoke('display:sync').then(showSync);
  const cards = await aura.invoke('nvidia:info');
  $('#nv-cards').innerHTML = cards.length ? cards.map((c) => `<div class="row"><div class="l"><b>${esc(c.name)}</b><small>Sürücü ${esc(c.driver)}${c.memoryGb ? ` · ${c.memoryGb} GB · ${c.temp}°C · %${c.load} kullanım` : ''}</small></div>
    ${c.vendor !== 'other' ? `<button class="btn" data-driver="${c.vendor}">Sürücü sayfasını aç</button>` : ''}</div>`).join('') : '<p class="hint">Ekran kartı bulunamadı.</p>';
  $$('[data-driver]').forEach((b) => (b.onclick = () => aura.send('link:open', b.dataset.driver)));
  const nvidia = cards.some((c) => c.vendor === 'nvidia');
  $('#nv-note').hidden = nvidia || !cards.length;
  $('#nv-note').textContent = 'Sürücü içi 3D ayarları şimdilik yalnızca NVIDIA kartlarda var. AMD ve Intel kartlarda bunları kartın kendi yazılımından yapabilirsin; bu sayfadaki diğer özellikler her kartta çalışır.';
}
$('#nv-all').onclick = async () => {
  const n = await aura.invoke('nvidia:set', nvGames.map((g) => g.id), true);
  $('#nv-msg').textContent = `${n} oyun dosyası yüksek performanslı karta ayarlandı. Bir sonraki açılışta geçerli olur.`;
  loadNvGames();
};
$('#nv-undo').onclick = async () => {
  $('#nv-msg').textContent = (await aura.invoke('nvidia:restore')) ? 'Cyaturn Desk öncesindeki tercihlere dönüldü.' : 'Bazı tercihler geri alınamadı.';
  loadNvGames();
};

// ---------- NVIDIA 3D ayarları ----------
let nvSchema = null;
const nvTarget = () => $('#nv-game').value;
const nvSelected = () => Object.fromEntries($$('#nv-settings select').map((x) => [x.dataset.key, x.value]).filter(([, v]) => v !== ''));
async function readNvValues() {
  const all = nvTarget() === 'all';
  const current = all ? null : await aura.invoke('nvidia:driverRead', nvTarget());
  // "Tüm oyunlar" seçiliyken yalnızca değiştirilenler yazılır
  $$('#nv-settings select').forEach((x) => (x.value = all ? '' : current?.values[x.dataset.key] ?? 'default'));
  $('#nv-profile').textContent = current?.profile ? `Sürücü profili: ${current.profile}` : 'Ayarlar oyun başına yazılır; bir sonraki açılışta geçerli olur.';
}
async function loadNv3d() {
  nvSchema = await aura.invoke('nvidia:driverInfo');
  if (nvSchema.dlssNeeds) $('#nv-3d-msg').textContent = `DLSS ayarları için sürücün (${nvSchema.driver}) eski: ${nvSchema.dlssNeeds} ya da daha yenisi gerekiyor. "En yüksek performans" güç ayarı dizüstünde ısıyı artırır.`;
  const games = (await aura.invoke('nvidia:games')).filter((g) => g.exes.length);
  $('#nv-3d').hidden = !nvSchema.available || !games.length;
  if ($('#nv-3d').hidden) return;
  const keep = $('#nv-game').value;
  $('#nv-game').innerHTML = games.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('') + '<option value="all">Tüm oyunlar</option>';
  if (keep) $('#nv-game').value = keep;
  $('#nv-settings').innerHTML = nvSchema.settings.map((s2) => `<div class="row"><div class="l"><b>${esc(s2.label)}</b></div><select data-key="${s2.key}">
    <option value="">Değiştirme</option><option value="default">Sürücü varsayılanı</option>${s2.options.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></div>`).join('');
  readNvValues();
}
async function applyNv(changes) {
  if (!Object.keys(changes).length) return ($('#nv-3d-msg').textContent = 'Değiştirilecek bir ayar seçmedin.');
  $('#nv-3d-msg').textContent = 'Uygulanıyor…';
  const r = await aura.invoke('nvidia:driverApply', nvTarget() === 'all' ? 'all' : [nvTarget()], changes);
  $('#nv-3d-msg').textContent = [`${r.done} oyun dosyasına yazıldı.`, r.unsupported.length ? `Bu sürücü desteklemiyor: ${r.unsupported.join(', ')}.` : '', r.error ? `Hata: ${r.error}` : ''].filter(Boolean).join(' ');
  readNvValues();
}
$('#nv-game').onchange = readNvValues;
$('#nv-apply').onclick = () => applyNv(nvSelected());
$('#nv-perf').onclick = () => applyNv(nvSchema.presets.performance);
$('#nv-quality').onclick = () => applyNv(nvSchema.presets.quality);
$('#nv-3d-undo').onclick = async () => {
  $('#nv-3d-msg').textContent = (await aura.invoke('nvidia:driverRestore')) ? 'Cyaturn Desk öncesindeki sürücü ayarlarına dönüldü.' : 'Bazı ayarlar geri alınamadı.';
  readNvValues();
};

// ---------- Dış sayfalar ----------
$('#fr-site').onclick = () => aura.send('link:open', 'fragma');
$$('[data-link]').forEach((b) => (b.onclick = () => aura.send('link:open', b.dataset.link)));

// ---------- Fragma ----------
// Durumun tek kaynağı fragma'nın kendisidir; Cyaturn Desk ayarlarında saklanmaz
let frState = null;
const FR_TEXT = { on: 'Açık', off: 'Kapalı', unknown: 'Durum bilinmiyor', missing: 'Kurulu değil' };
function showFragma(state) {
  const changed = state !== frState;
  frState = state;
  $('#fr-title').textContent = { on: 'Fragma açık', off: 'Fragma kapalı', unknown: 'Fragma durumu okunamadı', missing: 'Fragma kurulu değil' }[state];
  const btn = $('#fr-toggle');
  btn.hidden = state === 'missing'; // durum okunamasa da yeniden açılabilsin
  if (!btn.classList.contains('danger')) btn.textContent = state === 'on' ? 'Kapat' : 'Aç';
  if (changed && s.widgets) renderHome();
}
const refreshFragma = async () => showFragma(await aura.invoke('fragma:status'));
const loadFragmaList = async () => ($('#fr-list').textContent = (await aura.invoke('fragma:list')) || 'Liste alınamadı.');
async function toggleFragma(on) {
  const btn = $('#fr-toggle');
  btn.disabled = true;
  $('#fr-msg').textContent = on ? 'Açılıyor…' : 'Kapatılıyor…';
  const state = await aura.invoke('fragma:set', on);
  btn.disabled = false;
  $('#fr-msg').textContent = state === (on ? 'on' : 'off') ? 'Engellenen sitelere (Discord, Roblox, …) erişim' : 'İşlem tamamlanamadı.';
  showFragma(state);
}
// kapatmak bağlantıları kestiği için ikinci tıklamayla onaylanır
$('#fr-toggle').onclick = () => {
  const btn = $('#fr-toggle');
  if (frState === 'on' && !btn.classList.contains('danger')) { btn.classList.add('danger'); btn.textContent = 'Emin misin?'; return; }
  btn.classList.remove('danger');
  toggleFragma(frState !== 'on');
};
$('#fr-toggle').onmouseleave = () => { const b = $('#fr-toggle'); if (b.classList.contains('danger')) { b.classList.remove('danger'); b.textContent = 'Kapat'; } };
async function addSite() {
  const r = await aura.invoke('fragma:add', $('#fr-host').value);
  $('#fr-add-msg').textContent = r.out;
  if (r.ok) { $('#fr-host').value = ''; loadFragmaList(); }
}
$('#fr-add').onclick = addSite;
$('#fr-host').onkeydown = (e) => e.key === 'Enter' && addSite();
$('#fr-probe').onclick = async () => {
  const out = $('#fr-probe-out'), btn = $('#fr-probe');
  btn.disabled = true; out.hidden = false; out.textContent = 'Test çalışıyor, bir iki dakika sürebilir…';
  out.textContent = await aura.invoke('fragma:probe');
  btn.disabled = false;
};
const frApps = async (on) => {
  $('#fr-apps-msg').textContent = 'Yönetici onayı bekleniyor…';
  $('#fr-apps-msg').textContent = (await aura.invoke('fragma:apps', on)) ? `Uygulama desteği ${on ? 'açıldı' : 'kapatıldı'}.` : 'İşlem tamamlanamadı.';
};
$('#fr-apps-on').onclick = () => frApps(true);
$('#fr-apps-off').onclick = () => frApps(false);
// yalnızca sayfa açıkken yoklanır
setInterval(() => { if (!document.hidden && $('.page[data-page=fragma]').classList.contains('on') && !$('#fr-toggle').disabled) refreshFragma(); }, 5000);

// ---------- Görev çubuğu bilgi widget'ı ----------
const TASK_ITEMS = { cpu: 'İşlemci', ram: 'Bellek', gpu: 'Ekran kartı', net: 'Ağ hızı', disk: 'Disk', weather: 'Hava', battery: 'Pil', date: 'Tarih', seconds: 'Saniyeli saat', week: 'Hafta numarası', volume: 'Ses', uptime: 'Açık kalma', usd: 'Dolar', eur: 'Euro', btc: 'Bitcoin', moon: 'Ay evresi', yearleft: 'Yılın kalanı', stopwatch: 'Kronometre', timer: '25 dk sayaç',
  a_screenshot: 'Düğme: Ekran alıntısı', a_desktop: 'Düğme: Masaüstü', a_lock: 'Düğme: Kilitle', a_mute: 'Düğme: Sustur', a_wallpaper: 'Düğme: Duvar kağıdı', a_calc: 'Düğme: Hesap makinesi', a_clipboard: 'Pano geçmişi' };
function syncTaskInfo() {
  if (!s.taskbarInfo) return;
  const chosen = s.taskbarInfo.items;
  $('#ti-items').innerHTML = Object.entries(TASK_ITEMS).map(([id, label]) => `<button class="chip-btn ${chosen.includes(id) ? 'on' : ''}" data-ti="${id}">${label}</button>`).join('');
  $$('[data-ti]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.ti;
    save({ taskbarInfo: { items: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] } });
  }));
  $('#ti-v').textContent = s.taskbarInfo.offset + ' px';
}

// ---------- Sürücü güncellemesi (ana sayfa) ----------
async function checkDriver() {
  const d = await aura.invoke('driver:check');
  $('#home-driver').hidden = !d.available || !d.update;
  if ($('#home-driver').hidden) return;
  $('#home-driver-title').textContent = `Yeni ekran kartı sürücüsü: ${d.latest}`;
  $('#home-driver-info').textContent = `Kurulu: ${d.installed} · ${d.name} · yayın: ${d.date}`;
}
$('#home-driver-go').onclick = () => aura.send('driver:open');
checkDriver();

// ---------- Renk ve filtreler ----------
const COLOR_NAMES = { normal: 'Normal', vivid: 'Canlı', warm: 'Sıcak', cool: 'Soğuk', night: 'Gece', mono: 'Siyah beyaz' };
let colorPresets = {};
function syncColor() {
  if (!s.color) return;
  $('#color-presets').innerHTML = Object.keys(colorPresets).map((k) => `<button class="chip-btn ${s.color.preset === k ? 'on' : ''}" data-preset="${k}">${COLOR_NAMES[k]}</button>`).join('');
  $$('[data-preset]').forEach((b) => (b.onclick = () => save({ color: { preset: b.dataset.preset, ...colorPresets[b.dataset.preset] } })));
  $$('[data-color]').forEach((x) => { if (x !== document.activeElement) x.value = s.color[x.dataset.color]; });
  $('#c-sat').textContent = '%' + s.color.saturation; $('#c-bri').textContent = s.color.brightness; $('#c-con').textContent = '%' + s.color.contrast; $('#c-war').textContent = s.color.warmth;
}
$$('[data-color]').forEach((x) => (x.oninput = () => save({ color: { preset: 'custom', [x.dataset.color]: +x.value } })));
aura.invoke('color:presets').then((p) => { colorPresets = p; syncColor(); });

// ---------- Oyun grafik ayarları ----------
async function loadGameOpt() {
  const list = await aura.invoke('gameopt:list');
  const box = $('#opt-list');
  box.innerHTML = list.length ? '' : '<p class="hint">Desteklenen bir oyun bulunamadı.</p>';
  for (const g of list) {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="l"><b>${esc(g.name)}</b><small>${g.found ? (g.changed ? 'Cyaturn Desk değiştirdi · yedek var' : 'Özgün ayarlar') : 'Ayar dosyası bulunamadı; oyunu bir kez aç'}</small></div>
      ${g.found ? '<button class="btn" data-l="performance">Performans</button><button class="btn" data-l="balanced">Dengeli</button><button class="btn" data-l="quality">Kalite</button>' : ''}${g.changed ? '<button class="btn" data-l="undo">Geri al</button>' : ''}`;
    $$('[data-l]', row).forEach((b) => (b.onclick = async () => {
      const level = b.dataset.l;
      const r = level === 'undo' ? await aura.invoke('gameopt:restore', g.id) : await aura.invoke('gameopt:apply', g.id, level);
      $('#opt-msg').textContent = r.ok ? (level === 'undo' ? `${g.name}: özgün ayarlar geri yüklendi.` : r.same ? `${g.name} zaten bu düzeyde.` : `${g.name}: "${b.textContent}" düzeyi yazıldı. Oyunu açınca geçerli olur.`) : `${g.name}: ${r.error}`;
      loadGameOpt();
    }));
    box.appendChild(row);
  }
}

// ---------- Pano geçmişi ----------
let clipLoad = 0;
async function loadClipboard() {
  const mine = ++clipLoad;
  const r = await aura.invoke('clipboard:list', $('#clip-q').value.trim());
  if (mine !== clipLoad) return;
  $('#clip-count').textContent = r.total
    ? `${r.found === r.total ? r.total : `${r.found} / ${r.total}`} kayıt · metne tıklayınca tamamı açılır`
    : s.clipboard?.enabled ? 'Henüz kayıt yok. Bir metin kopyala.' : 'Kayıt kapalı. Yukarıdaki anahtarı aç.';
  const open = new Set($$('#clip-list .clip.open').map((x) => x.dataset.id));
  $('#clip-list').innerHTML = r.items.map((i) => `<div class="row clip" data-id="${i.id}"><div class="l"><pre>${esc(i.preview)}${i.length > i.preview.length ? '…' : ''}</pre><small>${i.pinned ? '📌 ' : ''}${new Date(i.time).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} · ${i.length} karakter</small></div><button class="btn accent" data-c="copy">Kopyala</button><button class="btn" data-c="pin">${i.pinned ? 'Sabiti kaldır' : 'Sabitle'}</button><button class="btn" data-c="remove">Sil</button></div>`).join('');
  for (const row of $$('#clip-list .clip')) {
    const id = Number(row.dataset.id);
    const expand = async (on) => {
      const full = on ? await aura.invoke('clipboard:text', id) : null;
      if (full !== null) $('pre', row).textContent = full;
      row.classList.toggle('open', on);
    };
    if (open.has(row.dataset.id)) expand(true);
    // metin seçerken kapanmasın
    $('.l', row).onclick = () => { if (!String(getSelection())) expand(!row.classList.contains('open')); };
    $$('[data-c]', row).forEach((b) => (b.onclick = async () => {
      await aura.invoke('clipboard:' + b.dataset.c, id);
      if (b.dataset.c === 'copy') $('#clip-count').textContent = 'Panoya kopyalandı.';
    }));
  }
}
$('#clip-q').oninput = loadClipboard;
confirmButton($('#clip-clear'), 'Tümünü sil', async () => { await aura.invoke('clipboard:clear'); $('#clip-count').textContent = 'Sabitlenenler dışındaki kayıtlar silindi.'; });
aura.on('clipboard:changed', () => { if ($('.page[data-page=clipboard]').classList.contains('on')) loadClipboard(); });

// ---------- Başlat ----------
function render() {
  renderFields(); renderHome(); renderWidgetList(); renderStage(); renderFonts(); syncApps(); syncBoost(); syncGames(); syncTaskInfo(); syncColor();
  if ($('#search').value) runSearch();
}
aura.on('settings', (n) => { s = n; render(); });
aura.on('layout', (l) => { layout = l; renderStage(); });
aura.on('panel:page', go);
refreshFragma();
aura.invoke('taskbar:available').then((ok) => { if (!ok) $('#tb-engine').textContent = 'TranslucentTB kurulu değil: yalnızca Yarı şeffaf ve Varsayılan kullanılabilir'; });
(async () => {
  [s, layout] = await Promise.all([aura.invoke('settings:get'), aura.invoke('layout:get')]);
  renderWc(s.worldClocks);
  render();
  go(location.hash.slice(1) || 'home');
  loadAppList();
})();
