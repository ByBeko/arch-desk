// Müzik arka planı: çalan şarkının videosunu (YouTube) ve sözlerini (lrclib.net) bulur.
// Masaüstü sayfası file:// olduğu için istekler ana süreçte yapılır. Sonuçlar şarkı başına önbelleğe alınır.
const { net } = require('electron');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const cache = new Map(); // anahtar -> Promise<sonuç>

async function get(url, json) {
  const r = await net.fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return json ? r.json() : r.text();
}

const toSec = (t) => (t || '').split(':').reduce((a, b) => a * 60 + Number(b), 0);

// YouTube arama sayfasından video kimlikleri ve süreleri
async function searchVideos(query) {
  const html = await get('https://www.youtube.com/results?search_query=' + encodeURIComponent(query), false);
  const out = [];
  const add = (id, len) => {
    // canlı yayınlar ve oynatma listeleri (süresi olmayanlar) atlanır
    if (id && len && /^[\w-]{11}$/.test(id) && !out.some((v) => v.id === id) && out.length < 6) out.push({ id, duration: toSec(len) });
  };
  // eski sayfa düzeni
  for (const chunk of html.split('"videoRenderer":{"videoId":"').slice(1)) {
    add(chunk.slice(0, 11), /"lengthText":\{[^]*?"simpleText":"([\d:]+)"/.exec(chunk.slice(0, 4000))?.[1]);
  }
  // yeni sayfa düzeni: süre rozeti ve video kimliği aynı "lockupViewModel" içinde
  if (!out.length) {
    for (const chunk of html.split('"lockupViewModel":{').slice(1)) {
      const id = /"contentId":"([\w-]{11})","contentType":"LOCKUP_CONTENT_TYPE_VIDEO"/.exec(chunk)?.[1];
      add(id, /"thumbnailBadgeViewModel":\{[^{}]*?(?:\{[^]*?\}\]\},)?"text":"(\d{1,2}:\d\d(?::\d\d)?)"/.exec(chunk)?.[1]);
    }
  }
  return out;
}

// "[01:23.45] söz" satırları -> [{ t, text }]
function parseLrc(lrc) {
  const lines = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) lines.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
  }
  return lines.sort((a, b) => a.t - b.t);
}

async function lyrics(title, artist, duration) {
  const q = new URLSearchParams({ track_name: title });
  if (artist) q.set('artist_name', artist);
  let list = await get('https://lrclib.net/api/search?' + q, true).catch(() => []);
  if (!Array.isArray(list) || !list.length) list = await get('https://lrclib.net/api/search?q=' + encodeURIComponent(`${artist || ''} ${title}`.trim()), true).catch(() => []);
  if (!Array.isArray(list) || !list.length) return null;
  // süresi en yakın, senkron sözü olan kayıt tercih edilir
  const score = (x) => (x.syncedLyrics ? 0 : 1000) + (duration ? Math.abs((x.duration || 0) - duration) : 0);
  const best = list.filter((x) => !x.instrumental).sort((a, b) => score(a) - score(b))[0];
  if (!best) return { instrumental: true, synced: [], plain: '' };
  return { synced: parseLrc(best.syncedLyrics), plain: best.plainLyrics || '' };
}

// Başlıktaki "(Official Video)", "[Lyrics]" gibi ekler aramayı bozar
const clean = (s) => String(s || '').replace(/\s*[([](official|lyric|audio|video|hd|4k|mv|visualizer)[^)\]]*[)\]]/gi, '').trim();

function find({ title, artist, duration, ytId } = {}) {
  title = clean(title).slice(0, 200);
  artist = String(artist || '').replace(/ - Topic$/, '').slice(0, 200);
  if (!title) return Promise.resolve(null);
  const key = `${artist}|${title}`.toLowerCase();
  if (!cache.has(key)) {
    const job = (async () => {
      const [videos, lyr] = await Promise.all([
        searchVideos(`${artist} ${title} official music video`).catch(() => []),
        lyrics(title, artist, duration).catch(() => null),
      ]);
      // YouTube Music'in kendi kaydı her zaman sese tam uyar; videolar ondan sonra denenir
      if (ytId && /^[\w-]{11}$/.test(ytId) && !videos.some((v) => v.id === ytId)) videos.push({ id: ytId, duration: duration || 0, own: true });
      return { title, artist, videos, lyrics: lyr };
    })();
    cache.set(key, job);
    // bulunamayan sonuç önbellekte kalmaz, bir dahaki seferde yeniden aranır
    job.then((r) => { if (!r.videos.length || !r.lyrics) setTimeout(() => cache.get(key) === job && cache.delete(key), 60000); }, () => cache.delete(key));
    if (cache.size > 40) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}

module.exports = { find };
