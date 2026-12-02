// FPS ölçümü: Intel PresentMon (native/bin, MIT lisansı) çıktısını okur.
// Windows izleme oturumu için kullanıcının "Performance Log Users" grubunda olması gerekir.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn, execFile } = require('child_process');

const EXE = path.join(__dirname, '..', '..', 'native', 'bin', 'PresentMon.exe');
const SESSION = 'AuraDeskFps';

let proc = null;
let denied = false;
const frames = new Map(); // pid -> [{ at, ms }]

function start() {
  if (proc || !fs.existsSync(EXE)) return;
  denied = false;
  proc = spawn(EXE, ['--output_stdout', '--no_console_stats', '--stop_existing_session', '--session_name', SESSION,
    '--v1_metrics', '--no_track_input', '--no_track_gpu'], { windowsHide: true });
  let pidCol = -1, msCol = -1;
  readline.createInterface({ input: proc.stdout }).on('line', (line) => {
    const cols = line.split(',');
    if (pidCol < 0) {
      const head = cols.map((c) => c.trim().toLowerCase());
      pidCol = head.indexOf('processid');
      msCol = head.indexOf('msbetweenpresents');
      return;
    }
    const pid = Number(cols[pidCol]), ms = Number(cols[msCol]);
    if (!pid || !(ms > 0)) return;
    let list = frames.get(pid);
    if (!list) frames.set(pid, (list = []));
    list.push({ at: Date.now(), ms });
  });
  proc.stderr.on('data', (d) => { if (/access denied/i.test(String(d))) denied = true; });
  proc.on('error', () => (proc = null));
  proc.on('exit', () => (proc = null));
}

function stop() {
  if (proc) { proc.kill(); proc = null; }
  frames.clear();
  // süreç öldürülünce izleme oturumu açık kalmasın
  if (!denied && fs.existsSync(EXE)) execFile(EXE, ['--terminate_existing_session', '--session_name', SESSION], { windowsHide: true }, () => {});
}

// Son bir saniyedeki karelerden, verilen süreçlerden ilk veri olanın FPS değeri
function read(pids) {
  const limit = Date.now() - 1500;
  for (const [pid, list] of frames) {
    while (list.length && list[0].at < limit) list.shift();
    if (!list.length) frames.delete(pid);
  }
  if (denied) return { denied: true };
  for (const pid of pids) {
    const list = frames.get(pid);
    if (list) {
      const total = list.reduce((n, f) => n + f.ms, 0);
      return { value: Math.round((1000 * list.length) / total) };
    }
  }
  return { value: null };
}

const run = (args) => new Promise((resolve) => execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', ...args],
  { windowsHide: true, encoding: 'utf8', timeout: 120000 }, (err, out) => resolve({ ok: !err, out: out || '' })));
const encoded = (script) => ['-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];

// granted: bu oturumda geçerli; pending: gruba eklendi ama oturumu kapatıp açmak gerekiyor
async function permission() {
  const r = await run(encoded(`$id = [Security.Principal.WindowsIdentity]::GetCurrent()
if ($id.Groups.Value -contains 'S-1-5-32-559') { 'granted'; exit }
$g = (New-Object Security.Principal.SecurityIdentifier 'S-1-5-32-559').Translate([Security.Principal.NTAccount]).Value.Split('\\')[-1]
$members = ([ADSI]"WinNT://$env:COMPUTERNAME/$g,group").psbase.Invoke('Members') | ForEach-Object { $_.GetType().InvokeMember('Name', 'GetProperty', $null, $_, $null) }
if ($members -contains $env:USERNAME) { 'pending' } else { 'none' }`));
  return /granted|pending|none/.exec(r.out)?.[0] || 'none';
}

// Kullanıcı düğmeye basınca: yönetici onayı (UAC) isteyip hesabı gruba ekler
async function requestPermission() {
  await run(encoded(`$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command',"Add-LocalGroupMember -SID 'S-1-5-32-559' -Member '$sid'"`));
  return permission();
}

module.exports = { start, stop, read, permission, requestPermission };
