// Ekolayzer: Windows'un tüm sesine değil, Cyaturn Desk içinde çalan müziğe (YouTube Music, SoundCloud) uygulanır.
// Sistem geneli ekolayzer ses sürücüsü gerektirir. Sayfadaki oynatıcı 5 bantlı Web Audio süzgecinden geçirilir.
const BANDS = [60, 230, 910, 3600, 14000];
const PRESETS = {
  flat: [0, 0, 0, 0, 0], bass: [7, 4, 0, 0, 0], vocal: [-2, 0, 4, 3, 0], treble: [0, 0, 0, 4, 7],
  pop: [-1, 2, 4, 2, -1], rock: [5, 2, -2, 2, 5], electronic: [6, 3, 0, 2, 5],
};

const clamp = (v) => Math.max(-12, Math.min(12, Number(v) || 0));

// Sayfaya enjekte edilen kod: süzgeçleri bir kez kurar, yeni gelen video/ses öğelerini bağlar, kazançları ayarlar
const script = (gains) => `(() => {
  const g = ${JSON.stringify(gains.map(clamp))};
  if (!window.__auraEq) {
    if (g.every((v) => v === 0)) return false; // düzken hiç dokunulmaz
    const ctx = new AudioContext();
    const f = ${JSON.stringify(BANDS)}.map((hz, i) => { const b = ctx.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === 4 ? 'highshelf' : 'peaking'; b.frequency.value = hz; b.Q.value = 1; return b; });
    f.reduce((a, b) => (a.connect(b), b)).connect(ctx.destination);
    window.__auraEq = { ctx, f, hooked: new WeakSet() };
  }
  const E = window.__auraEq;
  document.querySelectorAll('video, audio').forEach((m) => { if (!E.hooked.has(m)) { try { E.ctx.createMediaElementSource(m).connect(E.f[0]); E.hooked.add(m); } catch {} } });
  if (E.ctx.state === 'suspended') E.ctx.resume();
  E.f.forEach((b, i) => (b.gain.value = g[i]));
  return true;
})()`;

function apply(webContents, gains) {
  if (!webContents || webContents.isDestroyed() || !Array.isArray(gains) || gains.length !== 5) return Promise.resolve(false);
  // kullanıcı hareketi sayılır: ses bağlamı askıda kalmasın
  return webContents.executeJavaScript(script(gains), true).catch(() => false);
}

module.exports = { BANDS, PRESETS, apply };
