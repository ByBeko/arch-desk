// Oyunların kendi ayar dosyalarındaki grafik seçeneklerini hazır düzeylere getirir.
// Dosyanın ilk hâli yedeklenir ve geri alınabilir. Yalnızca desteklenen oyunlarda çalışır.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const iniSet = (text, section, values) => {
  let current = '';
  return text.split(/\r?\n/).map((line) => {
    const head = /^\[(.+)\]\s*$/.exec(line);
    if (head) current = head[1];
    const kv = /^([A-Za-z0-9_]+)=/.exec(line);
    return current === section && kv && kv[1] in values ? `${kv[1]}=${values[kv[1]]}` : line;
  }).join('\r\n');
};
const xmlSet = (text, values) => Object.entries(values).reduce(
  (t, [name, v]) => t.replace(new RegExp(`(<(?:int|token) name="${name}">)[^<]*(<)`), `$1${v}$2`), text);

const lol = (d) => ({ ShadowQuality: d[0], EnvironmentQuality: d[1], EffectsQuality: d[2], CharacterQuality: d[3], EnableFXAA: d[4], EnableHUDAnimations: d[5] });

const GAMES = {
  'riot:lol': {
    name: 'League of Legends', process: 'League of Legends',
    file: (game) => path.join(game.dir, 'Config', 'game.cfg'),
    write: (text, level) => iniSet(text, 'Performance', lol({ performance: [0, 1, 1, 2, 0, 0], balanced: [2, 2, 2, 3, 1, 0], quality: [4, 4, 4, 4, 1, 1] }[level])),
  },
  roblox: {
    name: 'Roblox', process: 'Roblox',
    file: () => path.join(process.env.LOCALAPPDATA, 'Roblox', 'GlobalBasicSettings_13.xml'),
    write: (text, level) => {
      const [saved, internal] = { performance: [2, 3], balanced: [5, 11], quality: [10, 21] }[level];
      return xmlSet(text, { SavedQualityLevel: saved, GraphicsQualityLevel: internal });
    },
  },
};

const backupFile = (id) => path.join(app.getPath('userData'), 'gameopt-backup', id.replace(/[^a-z0-9]/gi, '_') + '.bak');

function list(games) {
  return games.filter((g) => GAMES[g.id]).map((g) => ({
    id: g.id, name: g.name, found: fs.existsSync(GAMES[g.id].file(g)), changed: fs.existsSync(backupFile(g.id)),
  }));
}

function apply(game, level) {
  const spec = GAMES[game?.id];
  if (!spec || !['performance', 'balanced', 'quality'].includes(level)) return { ok: false, error: 'Desteklenmiyor.' };
  const file = spec.file(game);
  try {
    const text = fs.readFileSync(file, 'utf8');
    const next = spec.write(text, level);
    if (next.replace(/\r/g, '') === text.replace(/\r/g, '')) return { ok: true, same: true };
    const backup = backupFile(game.id);
    if (!fs.existsSync(backup)) { fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.writeFileSync(backup, text); }
    fs.writeFileSync(file, next);
    return { ok: true };
  } catch (e) { return { ok: false, error: e.code === 'EPERM' || e.code === 'EACCES' ? 'Ayar dosyası salt okunur ya da kilitli.' : e.message }; }
}

function restore(game) {
  const spec = GAMES[game?.id];
  const backup = game && backupFile(game.id);
  if (!spec || !fs.existsSync(backup)) return { ok: false, error: 'Yedek yok.' };
  try { fs.copyFileSync(backup, spec.file(game)); fs.unlinkSync(backup); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}

const processName = (id) => GAMES[id]?.process;

module.exports = { list, apply, restore, processName };
