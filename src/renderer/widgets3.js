// Üçüncü widget paketi: arama, denetim merkezi, plak çalar (widgets.js'in iskeletini kullanır)
(() => {
  const { widgets, job } = window.AuraWidgets;

  // ---------- Arama ----------
  // Uygulamalar, web, YouTube ve YouTube Music tek kutuda. Enter ilk sonucu açar, oklar seçer.
  const sw = widgets.search;
  sw.innerHTML = `<div class="x-sbox"><span class="x-sic">${ICONS.search}</span><input placeholder="Uygulama, web ya da şarkı ara…" spellcheck="false" autocomplete="off" /></div><div class="x-sres"></div>`;
  const input = $('input', sw), res = $('.x-sres', sw);
  let sel = 0, rows = [];
  function results(q) {
    const out = [];
    if (!q) return out;
    const lq = q.toLocaleLowerCase('tr');
    // desktop.js'teki uygulama listesi ve kategoriler; Uygulamalar kutusunda gizlenenler de aranır
    const seen = new Set();
    [...(typeof apps !== 'undefined' ? apps : []), ...(typeof categories !== 'undefined' ? categories.flatMap((c) => c.items || []) : [])]
      .filter((a) => a?.id && a.name && !seen.has(a.name) && seen.add(a.name) && a.name.toLocaleLowerCase('tr').includes(lq))
      .sort((a, b) => a.name.toLocaleLowerCase('tr').indexOf(lq) - b.name.toLocaleLowerCase('tr').indexOf(lq))
      .slice(0, 5)
      .forEach((a) => out.push({ app: a, label: a.name, hint: 'Uygulama', run: () => aura.invoke('apps:open', a.id) }));
    const enc = encodeURIComponent(q);
    out.push({ icon: ICONS.music, label: q, hint: 'Müzikte çal', run: () => aura.send('music:search', q) });
    out.push({ icon: ICONS.search, label: q, hint: 'Web\'de ara', run: () => aura.send('link:url', 'https://www.google.com/search?q=' + enc) });
    out.push({ icon: ICONS.play, label: q, hint: 'YouTube', run: () => aura.send('link:url', 'https://www.youtube.com/results?search_query=' + enc) });
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q)) out.unshift({ icon: ICONS.link, label: q, hint: 'Siteyi aç', run: () => aura.send('link:url', q) });
    return out;
  }
  function draw() {
    rows = results(input.value.trim());
    sel = Math.min(sel, Math.max(0, rows.length - 1));
    res.innerHTML = '';
    rows.forEach((r, i) => {
      const b = document.createElement('button');
      b.className = 'x-sr' + (i === sel ? ' sel' : '');
      b.innerHTML = `<span class="x-sri"></span><span class="ellipsis">${esc(r.label)}</span><small>${esc(r.hint)}</small>`;
      if (r.app) {
        paintIcon($('.x-sri', b), r.app);
        const pin = document.createElement('span');
        pin.className = 'x-pin'; pin.title = "Dock'a ekle"; pin.textContent = '📌';
        pin.onclick = (e) => { e.stopPropagation(); window.AuraDock?.add(r.app.id); pin.textContent = '✓'; };
        b.appendChild(pin);
      } else $('.x-sri', b).innerHTML = r.icon;
      b.onclick = () => go(i);
      res.appendChild(b);
    });
  }
  function go(i) { const r = rows[i]; if (!r) return; r.run(); input.value = ''; sel = 0; draw(); input.blur(); }
  input.oninput = () => { sel = 0; draw(); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(rows.length - 1, sel + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter') go(sel);
    if (e.key === 'Escape') { input.value = ''; draw(); input.blur(); }
  };

  // ---------- Denetim merkezi ----------
  const cc = widgets.control;
  const tile = (a, icon, label) => `<button class="x-cct" data-a="${a}"><span>${ICONS[icon]}</span><b>${label}</b></button>`;
  cc.innerHTML = `<div class="x-ccg">${tile('wifi', 'wifi', 'Wi‑Fi')}${tile('bluetooth', 'bluetooth', 'Bluetooth')}${tile('focus', 'moon', 'Odak')}
    <button class="x-cct" id="x-dark"><span>${ICONS.contrast}</span><b>Karanlık mod</b></button>${tile('notifications', 'bell', 'Bildirimler')}${tile('quick', 'gear', 'Hızlı ayarlar')}</div>
    <div class="x-ccs"><span>${ICONS.volume}</span><input type="range" min="0" max="100" class="x-range" id="x-ccvol" /></div>
    <div class="x-ccs" id="x-ccbr" hidden><span>${ICONS.sun}</span><input type="range" min="0" max="100" class="x-range" /></div>
    <div class="x-ccm"><div class="x-ccart"></div><div class="x-ccmt"><b class="ellipsis"></b><small class="ellipsis"></small></div>
      <button class="icon-btn" data-c="prev">${ICONS.prev}</button><button class="icon-btn" data-c="toggle"></button><button class="icon-btn" data-c="next">${ICONS.next}</button></div>`;
  $$('[data-a]', cc).forEach((b) => (b.onclick = () => aura.send('task:action', b.dataset.a)));
  $$('[data-c]', cc).forEach((b) => (b.onclick = () => Media.cmd(b.dataset.c)));
  const dark = $('#x-dark', cc), vol = $('#x-ccvol', cc), br = $('#x-ccbr input', cc);
  let darkOn = null;
  const showDark = (v) => { darkOn = v; dark.classList.toggle('on', !!v); dark.hidden = v === null; };
  dark.onclick = async () => showDark(await aura.invoke('sys:theme', !darkOn));
  vol.oninput = () => aura.send('media:cmd', 'vol ' + vol.value);
  let brTimer;
  br.oninput = () => { clearTimeout(brTimer); brTimer = setTimeout(() => aura.invoke('sys:brightness', +br.value), 150); };
  job('control', 1, (el) => {
    const s = Media.state;
    if (document.activeElement !== vol) vol.value = s.volume ?? 0;
    $('.x-ccmt b', el).textContent = s.hasSession && s.title ? s.title : 'Çalan yok';
    $('.x-ccmt small', el).textContent = s.hasSession ? s.artist || appLabel(s.app) : '';
    $('[data-c=toggle]', el).innerHTML = s.status === 'Playing' ? ICONS.pause : ICONS.play;
    $('.x-ccart', el).style.backgroundImage = Media.thumb ? `url("${Media.thumb}")` : '';
  });
  // tema ve parlaklık dışarıdan da değişebilir: seyrek yoklanır
  job('control', 20, async () => {
    showDark(await aura.invoke('sys:theme'));
    const b = await aura.invoke('sys:brightness');
    $('#x-ccbr', cc).hidden = b === null;
    if (b !== null && document.activeElement !== br) br.value = b;
  });

  // ---------- Plak çalar ----------
  const vw = widgets.vinyl;
  vw.innerHTML = `<div class="x-vin"><div class="x-disc"><div class="x-label"></div></div><div class="x-arm"></div></div>
    <div class="x-vmeta"><b class="ellipsis"></b><small class="ellipsis"></small></div>
    <div class="x-vctl"><button class="icon-btn" data-c="prev">${ICONS.prev}</button><button class="icon-btn big" data-c="toggle"></button><button class="icon-btn" data-c="next">${ICONS.next}</button></div>`;
  $$('[data-c]', vw).forEach((b) => (b.onclick = () => Media.cmd(b.dataset.c)));
  $('.x-disc', vw).onclick = () => aura.send('music:open');
  job('vinyl', 1, (el) => {
    const s = Media.state, playing = s.status === 'Playing';
    // masaüstü örtülüyken dönme durur (ekran kartını boşuna meşgul etmesin)
    $('.x-vin', el).classList.toggle('spin', playing && !covered);
    $('.x-label', el).style.backgroundImage = Media.thumb ? `url("${Media.thumb}")` : '';
    $('.x-vmeta b', el).textContent = s.hasSession && s.title ? s.title : 'Çalan yok';
    $('.x-vmeta small', el).textContent = s.hasSession ? s.artist || appLabel(s.app) : 'Müziği aç';
    $('[data-c=toggle]', el).innerHTML = playing ? ICONS.pause : ICONS.play;
  });
})();
