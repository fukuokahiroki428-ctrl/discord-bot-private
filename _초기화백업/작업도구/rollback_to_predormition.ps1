# ハンイシキ → 옛 Predormition(build_local) 로 되돌린다(새 판에 문제가 있을 때).
#   %APPDATA%\Hanishiki 를 Predormition 으로 되돌리고, 옛 앱이 읽는 miyo_config.json 을 새 설정에서 다시 만든다.
$ErrorActionPreference = 'Stop'
$oldExe = 'D:\Predormition-src\windows\build_local\Predormition.exe'
$h = Get-Process Hanishiki -ErrorAction SilentlyContinue
if ($h) { $h | Stop-Process -Force; Start-Sleep -Seconds 2; "새 앱 끔" }
$dst = Join-Path $env:APPDATA 'Hanishiki'
$src = Join-Path $env:APPDATA 'Predormition'
if (Test-Path $src) {
  if ((Get-ChildItem $src -Force | Measure-Object).Count -gt 0) { throw "Predormition 폴더가 이미 차 있다 — 손으로 확인할 것: $src" }
  Remove-Item $src -Force
}
if (Test-Path $dst) { Rename-Item $dst 'Predormition'; "데이터 폴더 되돌림: Hanishiki → Predormition" }
foreach ($pair in @(@('hanishiki_config.json','miyo_config.json'), @('hanishiki_config.backup.json','miyo_config.backup.json'))) {
  $a = Join-Path $src $pair[0]; $b = Join-Path $src $pair[1]
  if ((Test-Path $a)) { Copy-Item $a $b -Force; "설정 복사: $($pair[0]) → $($pair[1])" }
}
Start-Process -FilePath $oldExe -WorkingDirectory (Split-Path $oldExe)
"옛 앱 켬: $oldExe"
