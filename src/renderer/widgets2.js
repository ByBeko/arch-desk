// İkinci widget paketi (widgets.js'in kurduğu iskeleti kullanır)
(() => {
  const W = window.AuraWidgets;
  const { widgets, job, bar, today } = W;
  const hm = (d) => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  // Şehrin koordinatları (hava ile ilgili widget'lar ortak kullanır)
  let place = null;
  async function coords() {
    const city = settings.city || 'Istanbul';
    if (place?.city !== city) {
      const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`).then((r) => r.json());
      place = { city, lat: g.results[0].latitude, lon: g.results[0].longitude };
    }
    return place;
  }
  const online = (id, seconds, render) => job(id, seconds, async (el) => {
    try { await render(el, await coords()); } catch { el.innerHTML = '<p class="x-empty">Bilgi alınamadı.</p>'; }
  });

  // ---------- Selamlama ----------
  job('greeting', 60, (el) => {
    const h = new Date().getHours(), name = LS.get('x-name', '');
    const hello = h < 6 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : h < 23 ? 'İyi akşamlar' : 'İyi geceler';
    el.innerHTML = `<div class="x-hello">${hello}${name ? ', ' + esc(name) : ''}</div><form class="x-add" ${name ? 'hidden' : ''}><input placeholder="Adın" required /><button>✓</button></form>`;
    $('form', el).onsubmit = (e) => { e.preventDefault(); LS.set('x-name', $('input', e.target).value.trim()); el.innerHTML = `<div class="x-hello">${hello}, ${esc($('input', e.target).value.trim())}</div>`; };
    $('.x-hello', el).ondblclick = () => ($('form', el).hidden = false);
  });

  // ---------- Hava ----------
  online('hourly', 1800, async (el, c) => {
    const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&hourly=temperature_2m,weather_code,is_day&forecast_hours=6&timezone=auto`).then((r) => r.json());
    el.innerHTML = `<div class="x-days x-six">${w.hourly.time.map((t, i) => `<div><small>${t.slice(11, 16)}</small><span>${weatherIcon(w.hourly.weather_code[i], !!w.hourly.is_day[i])}</span><b>${Math.round(w.hourly.temperature_2m[i])}°</b></div>`).join('')}</div>`;
  });
  online('sun', 3600, async (el, c) => {
    const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&daily=sunrise,sunset,uv_index_max&forecast_days=1&timezone=auto`).then((r) => r.json());
    const rise = new Date(w.daily.sunrise[0]), set = new Date(w.daily.sunset[0]);
    el.innerHTML = `<div class="x-big"><span>↑ ${hm(rise)}</span><span>↓ ${hm(set)}</span></div>${bar((100 * (Date.now() - rise)) / (set - rise))}<div class="x-line"><span>En yüksek UV</span><span>${w.daily.uv_index_max[0].toFixed(1)}</span></div>`;
  });
  online('air', 3600, async (el, c) => {
    const w = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${c.lat}&longitude=${c.lon}&current=european_aqi,pm10,pm2_5`).then((r) => r.json());
    const v = w.current.european_aqi;
    const word = v <= 20 ? 'Çok iyi' : v <= 40 ? 'İyi' : v <= 60 ? 'Orta' : v <= 80 ? 'Kötü' : 'Çok kötü';
    el.innerHTML = `<div class="x-big"><span>${v}</span><span>${word}</span></div>${bar(v)}<div class="x-line"><span>PM2.5 ${w.current.pm2_5}</span><span>PM10 ${w.current.pm10}</span></div>`;
  });
  online('prayer', 600, async (el, c) => {
    // method 13: Diyanet İşleri Başkanlığı
    const d = today().split('-').reverse().join('-');
    const r = await fetch(`https://api.aladhan.com/v1/timings/${d}?latitude=${c.lat}&longitude=${c.lon}&method=13`).then((x) => x.json());
    const names = { Fajr: 'İmsak', Sunrise: 'Güneş', Dhuhr: 'Öğle', Asr: 'İkindi', Maghrib: 'Akşam', Isha: 'Yatsı' };
    const now = hm(new Date());
    const next = Object.keys(names).find((k) => r.data.timings[k] > now);
    el.innerHTML = Object.entries(names).map(([k, l]) => `<div class="x-line ${k === next ? 'x-next' : ''}"><span>${l}</span><span>${r.data.timings[k]}</span></div>`).join('') + '<small class="x-empty">Kaynak: aladhan.com</small>';
  });

  // ---------- Ay evresi (hesaplanır) ----------
  job('moon', 3600, (el) => {
    const age = (((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % 29.530588 + 29.530588) % 29.530588;
    const phases = [['🌑', 'Yeni ay'], ['🌒', 'Hilal (büyüyen)'], ['🌓', 'İlk dördün'], ['🌔', 'Şişkin ay (büyüyen)'], ['🌕', 'Dolunay'], ['🌖', 'Şişkin ay (küçülen)'], ['🌗', 'Son dördün'], ['🌘', 'Hilal (küçülen)']];
    const [icon, name] = phases[Math.round((age / 29.530588) * 8) % 8];
    const full = Math.round((14.765 - age + 29.53) % 29.53);
    el.innerHTML = `<div class="x-moon">${icon}</div><div class="x-line"><b>${name}</b><span>${full ? `dolunaya ${full} gün` : 'bu gece'}</span></div>`;
  });

  // ---------- Ses ----------
  widgets.volume.innerHTML = `<div class="x-line"><button class="x-mute"></button><input type="range" min="0" max="100" class="x-range" /><span class="x-pct"></span></div>`;
  const vr = $('.x-range', widgets.volume);
  vr.oninput = () => aura.send('media:cmd', 'vol ' + vr.value);
  $('.x-mute', widgets.volume).onclick = () => aura.send('media:cmd', 'mute');
  job('volume', 1, (el) => {
    const s = Media.state;
    if (document.activeElement !== vr) vr.value = s.volume ?? 0;
    $('.x-pct', el).textContent = s.muted ? '—' : s.volume ?? '-';
    $('.x-mute', el).innerHTML = s.muted ? ICONS.mute : ICONS.volume;
  });

  // ---------- Kısayol düğmeleri ----------
  function buttons(id, list) {
    widgets[id].innerHTML = `<div class="x-grid">${list.map(([a, label]) => `<button data-a="${a}">${label}</button>`).join('')}</div>`;
    $$('button', widgets[id]).forEach((b) => {
      const label = b.textContent;
      b.onclick = () => {
        // uyku ikinci tıklamayla onaylanır
        if (b.dataset.a === 'sleep' && !b.classList.contains('ask')) { b.classList.add('ask'); b.textContent = 'Emin misin?'; return; }
        b.classList.remove('ask'); b.textContent = label;
        aura.send('task:action', b.dataset.a);
      };
      b.onmouseleave = () => { b.classList.remove('ask'); b.textContent = label; };
    });
  }
  buttons('power', [['lock', 'Kilitle'], ['sleep', 'Uyku'], ['desktop', 'Masaüstü'], ['screenshot', 'Ekran al']]);
  buttons('folders', [['downloads', 'İndirilenler'], ['documents', 'Belgeler'], ['pictures', 'Resimler'], ['videos', 'Videolar'], ['music', 'Müzikler'], ['recycle', 'Geri Dönüşüm']]);

  // ---------- Birim çevirici ----------
  const UNITS = { 'km → mil': (v) => v * 0.621371, 'mil → km': (v) => v / 0.621371, 'cm → inç': (v) => v / 2.54, 'inç → cm': (v) => v * 2.54, 'kg → lb': (v) => v * 2.20462, 'lb → kg': (v) => v / 2.20462, '°C → °F': (v) => v * 1.8 + 32, '°F → °C': (v) => (v - 32) / 1.8, 'GB → MB': (v) => v * 1024, 'MB → GB': (v) => v / 1024 };
  widgets.converter.innerHTML = `<select class="x-screen x-sel">${Object.keys(UNITS).map((k) => `<option>${k}</option>`).join('')}</select><div class="x-add"><input type="number" class="x-in" placeholder="Değer" /></div><div class="x-big x-out">-</div>`;
  const convert = () => { const v = parseFloat($('.x-in', widgets.converter).value); $('.x-out', widgets.converter).textContent = Number.isFinite(v) ? +UNITS[$('.x-sel', widgets.converter).value](v).toFixed(4) : '-'; };
  $('.x-in', widgets.converter).oninput = $('.x-sel', widgets.converter).onchange = convert;

  // ---------- Parola üretici (bilgisayarda üretilir, hiçbir yere gönderilmez) ----------
  widgets.password.innerHTML = `<input class="x-screen x-pass" readonly placeholder="Parola" /><div class="x-buttons"><button class="x-copy">Kopyala</button><button class="x-gen">Üret (16)</button></div>`;
  $('.x-gen', widgets.password).onclick = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*?-_';
    const limit = 256 - (256 % chars.length);
    let out = '';
    while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < limit && out.length < 16) out += chars[b % chars.length];
    $('.x-pass', widgets.password).value = out;
  };
  $('.x-copy', widgets.password).onclick = () => { const v = $('.x-pass', widgets.password).value; if (v) aura.send('task:copy', v); };

  // ---------- Yazı tura ve zar ----------
  widgets.random.innerHTML = `<div class="x-moon x-result">🎲</div><div class="x-buttons"><button data-r="coin">Yazı tura</button><button data-r="dice">Zar at</button></div>`;
  $$('[data-r]', widgets.random).forEach((b) => (b.onclick = () => {
    $('.x-result', widgets.random).textContent = b.dataset.r === 'coin' ? (Math.random() < 0.5 ? 'Yazı' : 'Tura') : 1 + Math.floor(Math.random() * 6);
  }));

  // ---------- Nefes egzersizi ----------
  widgets.breathe.innerHTML = `<div class="x-breath"><i></i></div><div class="x-buttons"><button class="x-start">Başlat</button></div>`;
  let breathing = null;
  $('.x-start', widgets.breathe).onclick = () => {
    const circle = $('.x-breath i', widgets.breathe), btn = $('.x-start', widgets.breathe);
    if (breathing) { clearTimeout(breathing); breathing = null; circle.className = ''; circle.textContent = ''; btn.textContent = 'Başlat'; return; }
    btn.textContent = 'Durdur';
    const steps = [['in', 'Nefes al'], ['hold', 'Tut'], ['out', 'Ver'], ['rest', 'Bekle']];
    let i = 0;
    const next = () => { const [c, t] = steps[i++ % 4]; circle.className = c; circle.textContent = t; breathing = setTimeout(next, 4000); };
    next();
  };

  // ---------- Pano geçmişi ----------
  let clipShown = null;
  job('clips', 1, async (el) => {
    const r = await aura.invoke('clipboard:list', '', 6);
    const html = (r.items.length
      ? `<div class="x-list">${r.items.map((i) => `<div class="x-item"><button class="x-link x-clip" data-id="${i.id}">${i.pinned ? '📌 ' : ''}${esc(i.preview.replace(/\s+/g, ' ').slice(0, 80))}</button></div>`).join('')}</div>`
      : `<p class="x-empty">${settings.clipboard?.enabled ? 'Henüz kayıt yok.' : 'Kayıt kapalı; tümünü gör sayfasından aç.'}</p>`)
      + '<div class="x-buttons"><button class="x-all">Tümünü gör</button></div>';
    if (html === clipShown) return;
    clipShown = html;
    el.innerHTML = html;
    $$('.x-clip', el).forEach((b) => (b.onclick = () => aura.invoke('clipboard:copy', Number(b.dataset.id))));
    $('.x-all', el).onclick = () => aura.send('win:open', 'panel', 'clipboard');
  });

  // ---------- Kripto fiyatları ----------
  job('crypto', 300, async (el) => {
    try {
      const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=try&include_24hr_change=true').then((x) => x.json());
      el.innerHTML = [['BTC', 'bitcoin'], ['ETH', 'ethereum'], ['SOL', 'solana']].map(([s, id]) => `<div class="x-line"><b>${s}</b><span>${Math.round(r[id].try).toLocaleString('tr-TR')} ₺ <em class="${r[id].try_24h_change >= 0 ? 'up' : 'down'}">${r[id].try_24h_change.toFixed(1)}%</em></span></div>`).join('') + '<small class="x-empty">Kaynak: coingecko.com</small>';
    } catch { el.innerHTML = '<p class="x-empty">Fiyatlar alınamadı.</p>'; }
  });
})();
