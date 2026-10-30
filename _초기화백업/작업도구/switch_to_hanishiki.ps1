# Predormition(build_local) → ハンイシキ(build_hanishiki) 로 갈아탄다.
#   새 앱은 처음 켤 때 %APPDATA%\Predormition 을 %APPDATA%\Hanishiki 로 rename 하고
#   miyo_config.json → hanishiki_config.json 으로 옮긴다. 그 전에 설정 파일만 D: 에 백업한다.
#   받는 중(yt-dlp · ffmpeg · curl)이면 멈추지 않고 그냥 끝낸다.
param([switch]$Force)
$ErrorActionPreference = 'Stop'
$new = 'D:\Predormition-src\windows\build_hanishiki\Hanishiki.exe'
$old = Get-Process Predormition -ErrorAction SilentlyContinue
if (-not (Test-Path $new)) { throw "새 빌드가 없다: $new" }
if (Get-Process Hanishiki -ErrorAction SilentlyContinue) { "이미 Hanishiki 가 떠 있다"; return }
$busy = Get-Process | Where-Object { $_.ProcessName -match '^(yt-dlp|ffmpeg|curl)$' }
if ($busy -and -not $Force) { "받는 중이라 멈추지 않음: " + ($busy.ProcessName -join ', '); return }

$src = Join-Path $env:APPDATA 'Predormition'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$bak = "D:\PredormitionTest\config-backup\before-hanishiki-$stamp"
New-Item -ItemType Directory -Force -Path $bak | Out-Null
Get-ChildItem $src -File -Filter *.json | Copy-Item -Destination $bak
"설정 백업: $bak (" + ((Get-ChildItem $bak).Name -join ', ') + ")"

if ($old) { $old | Stop-Process -Force; Start-Sleep -Seconds 2; "옛 앱 끔 (pid $($old.Id))" }
Start-Process -FilePath $new -WorkingDirectory (Split-Path $new)
Start-Sleep -Seconds 15
$p = Get-Process Hanishiki -ErrorAction SilentlyContinue
"새 앱: " + $(if ($p) { "pid $($p.Id)" } else { '안 떴다' })
$dst = Join-Path $env:APPDATA 'Hanishiki'
"데이터 폴더: Predormition=" + (Test-Path $src) + " Hanishiki=" + (Test-Path $dst) +
  " hanishiki_config.json=" + (Test-Path (Join-Path $dst 'hanishiki_config.json'))
