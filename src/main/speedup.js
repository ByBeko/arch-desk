// Hızlandırma: açılışta başlayan programlar (Görev Yöneticisi ile aynı anahtarlar) ve DNS önbelleği
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const run = (file, args) => new Promise((resolve) => execFile(file, args, { windowsHide: true, encoding: 'utf8', timeout: 20000 },
  (err, out) => resolve({ ok: !err, out: out || '' })));

const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const APPROVED = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\';

// PowerShell, Türkçe karakterli adları reg.exe'den daha güvenilir verir
async function startupList() {
  const script = `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$out = @()
$run = Get-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue
if ($run) { foreach ($n in $run.GetValueNames()) { if ($n) { $out += [pscustomobject]@{ name = $n; kind = 'Run'; command = [string]$run.GetValue($n) } } } }
$dir = [Environment]::GetFolderPath('Startup')
Get-ChildItem -LiteralPath $dir -File -ErrorAction SilentlyContinue | Where-Object Name -ne 'desktop.ini' | ForEach-Object { $out += [pscustomobject]@{ name = $_.Name; kind = 'StartupFolder'; command = $_.FullName } }
foreach ($i in $out) {
  $k = Get-Item ('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\' + $i.kind) -ErrorAction SilentlyContinue
  $v = if ($k) { $k.GetValue($i.name) }
  $i | Add-Member enabled ([bool](-not $v -or ($v[0] -band 1) -eq 0))
}
ConvertTo-Json -Compress -InputObject @($out)`;
  const r = await run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script]);
  try { return [].concat(JSON.parse(r.out.replace(/^[^[{]*/, ''))); } catch { return []; }
}

// Girdi silinmez, yalnızca açık/kapalı işareti değişir
async function setStartup(name, kind, enabled) {
  const item = (await startupList()).find((i) => i.name === name && i.kind === kind);
  if (!item) return false;
  const data = (enabled ? '02' : '03') + '0'.repeat(22);
  return (await run('reg', ['add', APPROVED + item.kind, '/v', item.name, '/t', 'REG_BINARY', '/d', data, '/f'])).ok;
}

const flushDns = async () => (await run('ipconfig', ['/flushdns'])).ok;

module.exports = { startupList, setStartup, flushDns };
