# 초기화 직전에 한 번: 앱을 끝낸 뒤 바뀐 것만 다시 복사하고 F: 에 사본을 만든다.
# 원본은 건드리지 않고, 지우는 일도 없다.
param(
    [switch]$NoWait     # 앱이 끝나기를 기다리지 않고 복사한다
)
. (Join-Path $PSScriptRoot 'common.ps1')

Write-Host ''
Write-Host '  초기화 직전 마지막 복사' -ForegroundColor Cyan
Write-Host ''

if (-not $NoWait -and (Get-Process Hanishiki -ErrorAction SilentlyContinue)) {
    Write-Host '  한이시키가 켜져 있습니다. 시계 옆 아이콘을 오른쪽 클릭해 [끝내기] 를 눌러 주세요.' -ForegroundColor Yellow
    Write-Host '  (끝나면 알아서 넘어갑니다. 안 꺼지면 Enter 를 누르세요. 그대로 복사합니다.)' -ForegroundColor DarkGray
    while (Get-Process Hanishiki -ErrorAction SilentlyContinue) {
        if ([Console]::KeyAvailable) {
            if ([Console]::ReadKey($true).Key -eq 'Enter') { break }
        }
        Start-Sleep -Milliseconds 500
    }
}

$failed = 0

# ── 1. C: → D: ──
foreach ($j in $Jobs) {
    if (-not (Test-Path -LiteralPath $j[1])) { continue }
    $s = Invoke-Copy $j[1] (Join-Path $BackupRoot $j[2]) ($CopyArgs + $j[3]) (Join-Path $LogDir ($j[0] + '.log'))
    $failed += $s.Failed
    if ($s.Bad -and -not $s.Failed) { $failed++ }
    Write-CopyLine $j[0] '새로 복사' $s
}

# ── 2. 파일이 아닌 것 ──
$secret = Join-Path $BackupRoot '비밀포함_깃헙금지'
foreach ($pair in @(@("$u\.npmrc", 'dot-npmrc'), @("$u\.claude.json", 'dot-claude.json'))) {
    if (Test-Path -LiteralPath $pair[0]) { Copy-Item -LiteralPath $pair[0] -Destination (Join-Path $secret $pair[1]) -Force }
}

# 유니티 게임 다수가 저장을 레지스트리에 둔다. 토큰이 섞일 수 있어 비밀 쪽에 둔다.
# 통째로 가져오면 안 된다. 진행이 사라진 게임이 있으면 그 게임 키만 꺼내 쓴다.
& reg export 'HKCU\Software' (Join-Path $secret 'HKCU_Software.reg') /y | Out-Null
if ($LASTEXITCODE) {
    Write-Host '  ! 레지스트리 내보내기 실패' -ForegroundColor Yellow
    $failed++
} else {
    Write-Host '  레지스트리(게임 기록)  내보냄'
}

$uninstall = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
Get-ItemProperty -Path $uninstall -ErrorAction SilentlyContinue | Where-Object DisplayName |
    Sort-Object DisplayName -Unique | ForEach-Object { '{0}  |  {1}' -f $_.DisplayName, $_.InstallLocation } |
    Out-File -LiteralPath (Join-Path $BackupRoot '설치프로그램_목록.txt') -Encoding utf8
Write-Host '  설치 프로그램 목록    저장함'

$zt = 'C:\ProgramData\ZeroTier\One\networks.d'
if (Test-Path -LiteralPath $zt) {
    Get-ChildItem -LiteralPath $zt -Filter '*.conf' -ErrorAction SilentlyContinue | ForEach-Object { $_.BaseName } |
        Out-File -LiteralPath (Join-Path $secret 'ZeroTier_네트워크ID.txt') -Encoding utf8
}

# ── 3. F: 에 사본 ──
# D: 는 디스크 3개를 이어 붙인 볼륨이라 하나만 망가져도 전부 못 읽고, 초기화 뒤 바로 안 보일 수 있다.
# F: 는 앱의 임시 폴더이기도 해서 꽉 채우면 안 된다. 묶음이 128KB 인 exFAT 라 작은 파일이 많으면 크기보다 훨씬 많이 찬다.
# 18GB 파일은 이미 뒤쪽 0 을 잘라낸 사본이 F: 에 있으니 다시 복사하지 않는다.
$minFree = 8GB
$second = 'F:\초기화백업_20261030'
$secondArgs = @('/E', '/XJ', '/R:1', '/W:1', '/MT:16', '/COPY:DAT', '/DCOPY:T', '/FFT', '/NP', '/NFL', '/NDL')
Write-Host ''
if (-not (Test-Path -LiteralPath 'F:\')) {
    Write-Host '  ! F: 가 없어 사본을 못 만들었습니다. USB SSD 를 꽂고 다시 실행하세요.' -ForegroundColor Yellow
    $failed++
} elseif ((Split-Path -Qualifier $BackupRoot) -eq 'F:') {
    Write-Host '  이미 F: 에서 실행 중이라 사본을 건너뜁니다.' -ForegroundColor DarkGray
} else {
    $copies = @(
        @('F사본_백업',      $BackupRoot,                   $second,                       @('/XD', $LogDir, (Join-Path $BackupRoot '사용자폴더\StartAllBack_Orbs'),
            # Cities: Skylines II 의 모드 캐시(36GB)는 F: 에 들어가지 않는다. D: 사본에만 둔다(다시 받을 수 있다). 저장은 F: 에도 둔다.
            # ModsData 는 600MB 지만 작은 파일 3만 8천 개라 F:(묶음 128KB)에서는 4.7GB 를 차지한다. 이것도 D: 에만 둔다.
            (Join-Path $BackupRoot '게임자료\LocalLow\Colossal Order\Cities Skylines II\.cache'),
            (Join-Path $BackupRoot '게임자료\LocalLow\Colossal Order\Cities Skylines II\ModsData'))),
        @('F사본_봇데이터',  'D:\새 폴더 (2)\봇데이터',     "$second\봇데이터_사본",       @()),
        @('F사본_봇백업',    'D:\초기화전_봇백업',          "$second\초기화전_봇백업",     @()),
        @('F사본_123',       'D:\123',                      "$second\D드라이브_123",       @()),
        @('F사본_Volumes',   'D:\Volumes',                  "$second\D드라이브_Volumes",   @()),
        @('F사본_youtube',   'D:\youtube',                  "$second\D드라이브_youtube",   @())
    )
    foreach ($c in $copies) {
        if (-not (Test-Path -LiteralPath $c[1])) { continue }
        if ((New-Object IO.DriveInfo 'F').AvailableFreeSpace -lt $minFree) {
            Write-Host "  ! F: 남은 공간이 8GB 아래라 $($c[0]) 부터 건너뜁니다. D: 복사는 끝났습니다." -ForegroundColor Yellow
            $failed++
            break
        }
        $s = Invoke-Copy $c[1] $c[2] ($secondArgs + $c[3]) (Join-Path $LogDir ($c[0] + '.log'))
        $failed += $s.Failed
        if ($s.Bad -and -not $s.Failed) { $failed++ }
        Write-CopyLine $c[0] '새로 복사' $s
    }
}

Write-Host ''
if ($failed) {
    Write-Host "  못 복사한 것이 $failed 건 있습니다. 쓰고 있는 프로그램을 끄고 다시 실행하면 줄어듭니다." -ForegroundColor Yellow
    Write-Host "  자세한 기록: $LogDir" -ForegroundColor DarkGray
} else {
    Write-Host '  다 복사했습니다.' -ForegroundColor Green
}
Write-Host '  D: 와 F: 는 지우지 마세요. USB SSD(F:)는 초기화 전에 뽑아 두세요. 자세한 것은 복구안내.md 에 있습니다.' -ForegroundColor Cyan
