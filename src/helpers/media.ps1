# Cyaturn Desk medya yardimcisi
# stdout: JSON satirlari ({type:'state'} / {type:'thumb'} / {type:'mixer'})
# stdin : komutlar (toggle, next, prev, seek <sn>, vol <0-100>, vol+, vol-, mute,
#         mixer on|off, appvol <0-100> <surec>, appmute <surec>, output <aygitId>)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)

Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -Path (Join-Path $PSScriptRoot 'audio.cs')

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($op, [Type]$t) {
  $task = $asTaskGeneric.MakeGenericMethod($t).Invoke($null, @($op))
  [void]$task.Wait(5000)
  return $task.Result
}

[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$MgrT = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$PropsT = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$StreamT = [Windows.Storage.Streams.IRandomAccessStreamWithContentType]
$mgr = Await ($MgrT::RequestAsync()) $MgrT

function Write-Msg($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
}

function Get-Session {
  # Cyaturn Desk icindeki YouTube Music onceliklidir; duraklatilmisken baska bir sey caliyorsa o gosterilir
  $own = @($mgr.GetSessions()) | Where-Object { $_.SourceAppUserModelId -match '^(com\.(cyaturn|arch|aura)\.desk|electron\.exe)$' } | Select-Object -First 1
  if ($own -and "$($own.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing') { return $own }
  $cur = $mgr.GetCurrentSession()
  if ($cur -and "$($cur.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing') { return $cur }
  foreach ($s in @($mgr.GetSessions())) {
    if ("$($s.GetPlaybackInfo().PlaybackStatus)" -eq 'Playing') { return $s }
  }
  if ($own) { return $own }
  if ($cur) { return $cur }
  $all = @($mgr.GetSessions())
  if ($all.Count -gt 0) { return $all[0] }
  return $null
}

[void][Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asStreamForRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))

function Read-Thumb($ref) {
  $st = Await ($ref.OpenReadAsync()) $StreamT
  $ct = $st.ContentType
  if (-not $ct) { $ct = 'image/png' }
  # PowerShell COM nesnesini dogrudan eslestiremez; yansima ile cagir
  $net = $asStreamForRead.Invoke($null, @($st))
  $ms = New-Object System.IO.MemoryStream
  $net.CopyTo($ms)
  $net.Dispose()
  if ($ms.Length -eq 0) { return $null }
  return "data:$ct;base64," + [Convert]::ToBase64String($ms.ToArray())
}

function Invoke-Cmd([string]$line) {
  $parts = $line.Split(' ', 2)
  $cmd = $parts[0]
  $arg = if ($parts.Count -gt 1) { $parts[1] } else { '' }
  switch ($cmd) {
    'vol'  { [AuraAudio]::Volume = [float]([double]$arg / 100); return }
    'vol+' { [AuraAudio]::Volume = [AuraAudio]::Volume + 0.02; [AuraAudio]::Mute = $false; return }
    'vol-' { [AuraAudio]::Volume = [AuraAudio]::Volume - 0.02; return }
    'mute' { [AuraAudio]::Mute = -not [AuraAudio]::Mute; return }
    'mic'  { [AuraAudio]::MicMute = -not [AuraAudio]::MicMute; return }
    'mixer'   { $script:mixerOn = $arg -eq 'on'; $script:devicesAt = [DateTime]::MinValue; return }
    'appvol'  { $p = $arg.Split(' ', 2); [AuraAudio]::SetAppVolume($p[1], [int]$p[0]); return }
    'appmute' { [AuraAudio]::ToggleAppMute($arg); return }
    'output'  { [AuraAudio]::SetDefault($arg); $script:devicesAt = [DateTime]::MinValue; return }
  }
  $s = Get-Session
  if (-not $s) { return }
  switch ($cmd) {
    'toggle' { [void](Await ($s.TryTogglePlayPauseAsync()) ([bool])) }
    'next'   { [void](Await ($s.TrySkipNextAsync()) ([bool])) }
    'prev'   { [void](Await ($s.TrySkipPreviousAsync()) ([bool])) }
    'seek'   { [void](Await ($s.TryChangePlaybackPositionAsync([long]([double]$arg * 10000000))) ([bool])) }
  }
}

# Console.In.ReadLineAsync senkron calisir; gercek asenkron okuma icin StreamReader kullan
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding($false)))
$pending = $stdin.ReadLineAsync()
$lastKey = ''
$lastEmit = [DateTime]::MinValue
$thumbKey = ''
$thumbData = $null
$thumbAt = [DateTime]::MinValue
$thumbSince = [DateTime]::MinValue
$mixerOn = $false
$devices = @()
$devicesAt = [DateTime]::MinValue
$mediaAt = [DateTime]::MinValue

while ($true) {
  while ($pending.IsCompleted) {
    $line = $pending.Result
    if ($null -eq $line) { exit 0 }
    try { Invoke-Cmd $line.Trim() } catch {}
    $lastKey = ''
    $mediaAt = [DateTime]::MinValue
    $pending = $stdin.ReadLineAsync()
  }

  # Karistirici acikken ses seviyeleri sik, medya bilgisi seyrek okunur
  if ($mixerOn) {
    try {
      if (([DateTime]::UtcNow - $devicesAt).TotalSeconds -ge 2) { $devices = @([AuraAudio]::Devices()); $devicesAt = [DateTime]::UtcNow }
      Write-Msg ([ordered]@{ type = 'mixer'; master = [AuraAudio]::MasterPeak; devices = $devices; apps = @([AuraAudio]::Apps()) })
    } catch { [Console]::Error.WriteLine($_.Exception.Message) }
    if (([DateTime]::UtcNow - $mediaAt).TotalMilliseconds -lt 300) { Start-Sleep -Milliseconds 100; continue }
  }
  $mediaAt = [DateTime]::UtcNow

  try {
    $vol = 0; $muted = $false
    try { $vol = [math]::Round([AuraAudio]::Volume * 100); $muted = [AuraAudio]::Mute } catch {}
    $mic = $null
    try { $mic = [AuraAudio]::MicMute } catch {}
    $state = [ordered]@{ type = 'state'; hasSession = $false; volume = $vol; muted = $muted; micMuted = $mic }

    $s = Get-Session
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) $PropsT
      $pb = $s.GetPlaybackInfo()
      $tl = $s.GetTimelineProperties()
      $state.hasSession = $true
      $state.app = $s.SourceAppUserModelId
      $state.title = $p.Title
      $state.artist = $p.Artist
      $state.album = $p.AlbumTitle
      $state.status = "$($pb.PlaybackStatus)"
      $state.duration = [math]::Round(($tl.EndTime - $tl.StartTime).TotalSeconds, 1)
      $state.position = [math]::Round($tl.Position.TotalSeconds, 1)
      $state.updatedAt = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
      $tk = "$($state.app)|$($p.Title)|$($p.Artist)"
      $state.trackKey = $tk

      # Tarayicilar once kendi logosunu ya da onceki kapagi verip gercek kapagi sonradan yukler:
      # kapagi duzenli araliklarla yeniden oku, degistiyse bildir
      if ($tk -ne $thumbKey) { $thumbKey = $tk; $thumbData = $null; $thumbAt = [DateTime]::MinValue; $thumbSince = [DateTime]::UtcNow; Write-Msg @{ type = 'thumb'; key = $tk; data = $null } }
      $every = if (([DateTime]::UtcNow - $thumbSince).TotalSeconds -lt 10) { 0.6 } else { 3 }
      if ($p.Thumbnail -and ([DateTime]::UtcNow - $thumbAt).TotalSeconds -ge $every) {
        $thumbAt = [DateTime]::UtcNow
        $data = $null
        try { $data = Read-Thumb $p.Thumbnail } catch {}
        if ($data -and $data -cne $thumbData) { $thumbData = $data; Write-Msg @{ type = 'thumb'; key = $tk; data = $data } }
      }
    }

    $key = ($state | ConvertTo-Json -Compress) -replace '"position":[^,]*,', '' -replace '"updatedAt":[^,}]*', ''
    $now = [DateTime]::UtcNow
    if ($key -ne $lastKey -or ($now - $lastEmit).TotalSeconds -ge 4) {
      $lastKey = $key
      $lastEmit = $now
      Write-Msg $state
    }
  } catch {}

  Start-Sleep -Milliseconds $(if ($mixerOn) { 100 } else { 500 })
}
