// Ekran renk filtreleri (Windows Büyüteç API'si): tüm ekrana uygulanır, her ekran kartında çalışır,
// oyunların içine müdahale etmez. Cyaturn Desk kapanınca Windows etkiyi kendiliğinden kaldırır.
const koffi = require('koffi');

const DEFAULTS = { saturation: 100, brightness: 0, contrast: 100, warmth: 0 };
const PRESETS = {
  normal: DEFAULTS,
  vivid: { saturation: 140, brightness: 0, contrast: 108, warmth: 0 },
  warm: { saturation: 105, brightness: 0, contrast: 100, warmth: 18 },
  cool: { saturation: 105, brightness: 0, contrast: 100, warmth: -15 },
  night: { saturation: 90, brightness: -8, contrast: 95, warmth: 35 },
  mono: { saturation: 0, brightness: 0, contrast: 105, warmth: 0 },
};
const clamp = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);

// 5x5 renk matrisi: [r g b a 1] x M
function matrix(c) {
  const s = clamp(c.saturation, 0, 200, 100) / 100;
  const k = clamp(c.contrast, 60, 140, 100) / 100;
  const b = clamp(c.brightness, -25, 25, 0) / 100;
  const w = clamp(c.warmth, -50, 50, 0) / 200;
  const luma = [0.299, 0.587, 0.114];
  const gain = [k * (1 + w), k, k * (1 - w)];
  const m = new Array(25).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 5 + j] = ((1 - s) * luma[i] + (i === j ? s : 0)) * gain[j];
  m[18] = 1; m[24] = 1;
  for (let j = 0; j < 3; j++) m[20 + j] = (1 - k) / 2 + b;
  return m;
}

let api = null, active = false;
function native() {
  if (api) return api;
  const mag = koffi.load('Magnification.dll');
  api = {
    init: mag.func('bool __stdcall MagInitialize()'),
    set: mag.func('bool __stdcall MagSetFullscreenColorEffect(const float *effect)'),
  };
  if (!api.init()) { api = null; throw new Error('Büyüteç API başlatılamadı'); }
  return api;
}

function apply(settings) {
  const identity = Object.entries(DEFAULTS).every(([k, v]) => +settings[k] === v);
  if (identity && !active) return true;
  try {
    const ok = native().set(Float32Array.from(matrix(identity ? DEFAULTS : settings)));
    active = ok && !identity;
    return ok;
  } catch (e) { console.error('renk filtresi:', e.message); return false; }
}
const reset = () => apply(DEFAULTS);

module.exports = { apply, reset, PRESETS, matrix };
