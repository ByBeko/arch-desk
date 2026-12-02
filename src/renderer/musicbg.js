// Müzik arka planı: çalan şarkının videosu (sessiz, YouTube) ve sözleri (lrclib.net) masaüstünün arka planı olur.
// Katman .widget değildir: fareyi yakalamaz, masaüstü simgelerine tıklamalar geçer.
(() => {
  const root = document.createElement('div');
  root.id = 'mbg';
  root.hidden = true;
  root.innerHTML = `<div class="mbg-cover"></div><iframe class="mbg-video" allow="autoplay; encrypted-media" tabindex="-1"></iframe>
    <div class="mbg-shade"></div><div class="mbg-lyrics"><div class="mbg-lines"></div></div>
    <div class="mbg-meta"><b></b><span></span><small></small></div>`;
  document.body.prepend(root);
  const frame = $('.mbg-video', root), lines = $('.mbg-lines', root), cover = $('.mbg-cover', root);

  let opts = { enabled: false, lyrics: true, video: true };
  let trackKey = '', data = null, videoIdx = -1, synced = false, playerTime = null, playerAt = 0, lyricIdx = -2, loadToken = 0;
  let isCovered = false;

  const post = (func, args = []) => { try { frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch {} };
  const status = (text) => { $('.mbg-meta small', root).textContent = text || ''; };

  function stopVideo() {
    if (frame.getAttribute('src') !== 'about:blank') frame.src = 'about:blank';
    frame.classList.remove('on');
    videoIdx = -1; playerTime = null;
  }

  // Sıradaki aday video; gömülmesi yasaklıysa (hata 101/150) bir sonrakine geçilir
  function nextVideo() {
    const list = data?.videos || [];
    videoIdx++;
    if (!opts.video || videoIdx >= list.length) { stopVideo(); status(opts.video && data ? 'Video bulunamadı, kapak gösteriliyor' : ''); return; }
    const v = list[videoIdx];
    // video süresi şarkıyla aynıysa sese göre senkronlanır, değilse sessizce döner
    synced = !!v.own || (Media.state.duration > 0 && Math.abs(v.duration - Media.state.duration) <= 4);
    const q = new URLSearchParams({ autoplay: '1', mute: '1', controls: '0', disablekb: '1', rel: '0', iv_load_policy: '3', playsinline: '1', enablejsapi: '1', modestbranding: '1', fs: '0' });
    if (!synced) { q.set('loop', '1'); q.set('playlist', v.id); }
    frame.classList.remove('on');
    frame.src = `https://www.youtube-nocookie.com/embed/${v.id}?${q}`;
    status('');
  }

  // Oynatıcıdan gelen olaylar
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow) return;
    let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.event === 'onError') return nextVideo();
    if (m.event === 'onReady') { post('mute'); frame.classList.add('on'); sync(true); }
    const info = m.info;
    if (m.event === 'infoDelivery' && info && typeof info === 'object') {
      if (typeof info.currentTime === 'number') { playerTime = info.currentTime; playerAt = Date.now(); }
      if (info.playerState === 1) frame.classList.add('on');
    }
  });
  // oynatıcı olay göndermeye "listening" mesajıyla başlar
  frame.addEventListener('load', () => {
    if (frame.getAttribute('src') === 'about:blank') return;
    let n = 0;
    const hello = setInterval(() => {
      try { frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
      if (++n > 8) clearInterval(hello);
    }, 250);
  });

  // Video, müziğin oynat/duraklat durumunu ve (senkronsa) konumunu izler
  function sync(force) {
    if (videoIdx < 0) return;
    const playing = Media.state.status === 'Playing' && !isCovered;
    post(playing ? 'playVideo' : 'pauseVideo');
    if (!synced || !playing) return;
    const want = Media.position();
    const have = playerTime == null ? null : playerTime + (Date.now() - playerAt) / 1000;
    if (force || have == null || Math.abs(have - want) > 1.5) post('seekTo', [want, true]);
  }

  // ---------- Sözler ----------
  function renderLyrics() {
    if (!opts.lyrics || !data?.lyrics) { lines.innerHTML = ''; lyricIdx = -2; return; }
    const L = data.lyrics;
    if (L.synced?.length) {
      const pos = Media.position() + 0.35;
      let i = -1;
      while (i + 1 < L.synced.length && L.synced[i + 1].t <= pos) i++;
      if (i === lyricIdx) return;
      lyricIdx = i;
      const out = [];
      for (let k = i - 2; k <= i + 3; k++) {
        const ln = L.synced[k];
        const cls = k === i ? 'cur' : k < i ? 'past' : 'next';
        out.push(`<p class="${cls}">${ln ? esc(ln.text) || '♪' : '&nbsp;'}</p>`);
      }
      lines.innerHTML = out.join('');
    } else if (L.plain) {
      // senkron söz yoksa düz metin şarkının ilerleyişine göre kayar
      if (lyricIdx !== -3) { lyricIdx = -3; lines.innerHTML = `<div class="plain">${L.plain.split('\n').map((t) => `<p>${esc(t) || '&nbsp;'}</p>`).join('')}</div>`; }
      const p = Media.state.duration ? Media.position() / Media.state.duration : 0;
      const box = $('.plain', lines);
      if (box) box.style.transform = `translateY(${-Math.max(0, p * box.scrollHeight - 120)}px)`;
    } else lines.innerHTML = '';
  }

  // ---------- Şarkı değişimi ----------
  async function load() {
    const s = Media.state;
    const key = s.hasSession && s.title ? `${s.title}|${s.artist || ''}` : '';
    if (key === trackKey) return;
    trackKey = key; data = null; lyricIdx = -2; lines.innerHTML = ''; stopVideo();
    $('.mbg-meta b', root).textContent = s.title || '';
    $('.mbg-meta span', root).textContent = s.artist || '';
    if (!key) return;
    status('Video ve sözler aranıyor…');
    const token = ++loadToken;
    const found = await aura.invoke('musicbg:find', { title: s.title, artist: s.artist, duration: s.duration || 0 }).catch(() => null);
    if (token !== loadToken || !opts.enabled) return;
    data = found || { videos: [], lyrics: null };
    if (!data.lyrics) status(data.videos.length ? '' : 'Video ve söz bulunamadı');
    nextVideo();
    renderLyrics();
  }

  function apply() {
    const on = opts.enabled && !!(Media.state.hasSession && Media.state.title);
    root.hidden = !on;
    document.body.classList.toggle('mbg-on', on);
    if (!opts.enabled) { trackKey = ''; loadToken++; stopVideo(); lines.innerHTML = ''; return; }
    if (on) load();
  }

  // ayarlar desktop.js'in "settings" olayıyla gelir
  aura.on('settings', (s) => {
    const prev = opts;
    opts = { enabled: false, lyrics: true, video: true, ...(s.musicBg || {}) };
    if (prev.video !== opts.video && opts.enabled) { trackKey = ''; }
    if (prev.lyrics !== opts.lyrics) lyricIdx = -2;
    apply();
  });
  aura.invoke('settings:get').then((s) => { opts = { ...opts, ...(s.musicBg || {}) }; apply(); });
  aura.on('desktop:covered', (v) => { if (v !== isCovered) { isCovered = v; sync(); } });

  let lastStatus = '';
  Media.on((s, thumb) => {
    cover.style.backgroundImage = thumb ? `url("${thumb}")` : '';
    apply();
    if (s.status !== lastStatus) { lastStatus = s.status; sync(true); }
  });
  setInterval(() => { if (!root.hidden && !isCovered) renderLyrics(); }, 250);
  setInterval(() => { if (!root.hidden && !isCovered) sync(); }, 2000);
})();
