# 초기화 뒤에 한 번: D: 백업에서 없는 파일만 되돌리고 경로 · 자동 시작을 다시 건다.
# 있는 파일은 절대 덮어쓰지 않으므로 여러 번 돌려도 된다.
param(
    [string[]]$Only,        # 시험용: 이 이름의 항목만 되돌린다
    [switch]$NoRegistry     # 시험용: 환경변수 · 자동 시작 · git 설정을 바꾸지 않고 알리기만 한다
)
. (Join-Path $PSScriptRoot 'common.ps1')

Write-Host ''
Write-Host '  초기화 뒤 되돌리기' -ForegroundColor Cyan
Write-Host ''

if (-not $NoRegistry -and (Get-Process Hanishiki -ErrorAction SilentlyContinue)) {
    Write-Host '  한이시키가 켜져 있습니다. 시계 옆 아이콘 오른쪽 클릭 → [끝내기] 뒤 다시 실행해 주세요.' -ForegroundColor Yellow
    exit 1
}

# 경로 · 자동 시작 · 앱 설정이 전부 D: 를 가리킨다. 글자가 다르면 아무것도 건드리지 않고 멈춘다.
if (-not (Test-Path -LiteralPath 'D:\새 폴더 (2)')) {
    Write-Host '  D: 가 아직 안 보입니다. 아무것도 바꾸지 않았습니다.' -ForegroundColor Red
    Write-Host '  복구안내.md 의 "D: 살리기" 를 먼저 하세요: 디스크 관리 → 외부 디스크 가져오기 → 글자를 D: 로.' -ForegroundColor Yellow
    Write-Host '  초기화 · 포맷 · 기본 디스크로 변환은 절대 누르지 마세요.' -ForegroundColor Yellow
    exit 1
}

$RestoreArgs = $CopyArgs + @('/XC', '/XN', '/XO')

# ── 1. 파일: 없는 것만 ──
foreach ($j in $Jobs) {
    if ($j[0] -in $NoRestore) { continue }
    if ($Only -and $j[0] -notin $Only) { continue }
    $src = Join-Path $BackupRoot $j[2]
    if (-not (Test-Path -LiteralPath $src)) { continue }
    # 앱이 먼저 켜져 새 설정을 만들었으면 옛 설정과 섞으면 안 된다
    if ($j[0] -eq 'Hanishiki' -and (Test-Path -LiteralPath (Join-Path $j[1] 'hanishiki_config.json'))) {
        Write-Host '  Hanishiki          이미 새 설정이 있어 건너뜁니다. 옛 설정을 쓰려면 앱을 끝내고' -ForegroundColor Yellow
        Write-Host "                     $($j[1]) 폴더 이름을 바꾼 뒤 다시 실행하세요." -ForegroundColor Yellow
        continue
    }
    $s = Invoke-Copy $src $j[1] $RestoreArgs (Join-Path $LogDir ('되돌림_' + $j[0] + '.log'))
    Write-CopyLine $j[0] '되돌림' $s
}

if (-not $Only -or 'RoamingSaves' -in $Only) {
    $copied = 0
    foreach ($name in $RoamingRestore) {
        $src = Join-Path $BackupRoot "게임자료\AppData_Roaming\$name"
        if (-not (Test-Path -LiteralPath $src)) { continue }
        $s = Invoke-Copy $src (Join-Path $r $name) $RestoreArgs (Join-Path $LogDir ('되돌림_Roaming_' + ($name -replace '[^\w]', '_') + '.log'))
        $copied += $s.Copied
    }
    Write-Host ("  {0,-18} 되돌림 {1,6}" -f 'Roaming 게임 저장', $copied)
}

$npmrc = Join-Path $u '.npmrc'
$npmrcBak = Join-Path $BackupRoot '비밀포함_깃헙금지\dot-npmrc'
if (-not (Test-Path -LiteralPath $npmrc) -and (Test-Path -LiteralPath $npmrcBak)) { Copy-Item -LiteralPath $npmrcBak -Destination $npmrc }

# ── 2. 환경변수 · 자동 시작 ──
$vars = [ordered]@{
    NPM_CONFIG_CACHE  = 'D:\새 폴더 (2)\tools\npm-cache'
    NPM_CONFIG_PREFIX = 'D:\새 폴더 (2)\tools\npm-global'
    OLLAMA_MODELS     = 'D:\ollama\models'
}
$pathWant = @('D:\새 폴더 (2)\tools\nodejs', 'D:\새 폴더 (2)\tools\npm-global', 'D:\새 폴더 (2)\tools\ffmpeg\bin', 'D:\ollama')
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$appExe = 'D:\Predormition-src\windows\build_hanishiki\Hanishiki.exe'
$repos = @('D:/새 폴더 (2)', 'D:/새 폴더 (2)/Predormition-src', 'D:/Predormition-src')

Write-Host ''
if ($NoRegistry) {
    Write-Host '  (시험) 환경변수:' ($vars.Keys -join ', ')
    Write-Host '  (시험) Path 에 더할 것:' ($pathWant -join ' ; ')
    Write-Host "  (시험) 자동 시작: `"$appExe`"  실행 파일 있음=$(Test-Path -LiteralPath $appExe)"
    foreach ($p in $pathWant) { Write-Host "  (시험) 있음=$(Test-Path -LiteralPath $p)  $p" }
} else {
    foreach ($k in $vars.Keys) { [Environment]::SetEnvironmentVariable($k, $vars[$k], 'User') }
    $parts = @(([Environment]::GetEnvironmentVariable('Path', 'User') -split ';') | Where-Object { $_ })
    foreach ($w in $pathWant) { if ($parts -notcontains $w) { $parts += $w } }
    [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
    Write-Host '  환경변수 · Path 를 되돌렸습니다.' -ForegroundColor Green

    if (Test-Path -LiteralPath $appExe) {
        Set-ItemProperty -Path $runKey -Name 'Hanishiki' -Value "`"$appExe`""
        Write-Host '  한이시키 자동 시작을 걸었습니다.' -ForegroundColor Green
    } else {
        Write-Host "  ! 실행 파일이 없어 자동 시작을 못 걸었습니다: $appExe" -ForegroundColor Red
    }

    # 계정이 새로 만들어지면 git 이 D: 저장소를 남의 것으로 보고 거절한다
    if (Get-Command git -ErrorAction SilentlyContinue) {
        $have = @(& git config --global --get-all safe.directory)
        foreach ($repo in $repos) { if ($have -notcontains $repo) { & git config --global --add safe.directory $repo } }
        Write-Host '  git 이 D: 저장소를 쓰도록 허락했습니다.' -ForegroundColor Green
    } else {
        Write-Host '  ! Git 이 아직 없습니다. 복구안내.md 대로 설치한 뒤 이 파일을 한 번 더 실행하세요.' -ForegroundColor Yellow
    }
}

$runtimeMissing = @('vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll', 'msvcp140_2.dll') |
    Where-Object { -not (Test-Path -LiteralPath "$env:SystemRoot\System32\$_") }
if ($runtimeMissing) {
    Write-Host '  ! VC++ 런타임이 없습니다. 앱을 켜기 전에 아래 파일을 더블클릭해 설치하세요:' -ForegroundColor Yellow
    Write-Host '    D:\Predormition-src\windows\build_hanishiki\vc_redist.x64.exe' -ForegroundColor Yellow
}

Write-Host ''
Write-Host '  직접 하실 것:' -ForegroundColor Cyan
Write-Host '    · 봇 자동 시작: D:\새 폴더 (2)\봇 관리.bat → A → 1'
Write-Host '    · 그 밖의 것은 복구안내.md 를 보세요.'
