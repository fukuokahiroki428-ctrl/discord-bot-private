# 초기화 직전에 한 번: 앱을 끝낸 뒤 바뀐 것만 다시 복사한다. 원본은 건드리지 않고, 지우는 일도 없다.
. (Join-Path $PSScriptRoot 'common.ps1')

Write-Host ''
Write-Host '  초기화 직전 마지막 복사' -ForegroundColor Cyan
Write-Host ''

if (Get-Process Hanishiki -ErrorAction SilentlyContinue) {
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
foreach ($j in $Jobs) {
    if (-not (Test-Path -LiteralPath $j[1])) { continue }
    $lf = Join-Path $LogDir ($j[0] + '.log')
    $a = @($j[1], (Join-Path $BackupRoot $j[2])) + $CopyArgs + $j[3] + @("/UNILOG:$lf")
    & robocopy @a | Out-Null
    $s = Get-RobocopyFileLine $lf
    if ($s) {
        $failed += $s.Failed
        $color = if ($s.Failed) { 'Yellow' } else { 'Gray' }
        Write-Host ("  {0,-14} 새로 복사 {1,6}  실패 {2,4}" -f $j[0], $s.Copied, $s.Failed) -ForegroundColor $color
    } else {
        Write-Host ("  {0,-14} 끝" -f $j[0])
    }
}

Write-Host ''
if ($failed) {
    Write-Host "  다른 프로그램이 쓰고 있어 못 읽은 파일이 $failed 개 있습니다. 해당 프로그램을 끄고 다시 실행하면 더 줄어듭니다." -ForegroundColor Yellow
} else {
    Write-Host '  다 복사했습니다.' -ForegroundColor Green
}
Write-Host '  초기화할 때 D: 와 F: 를 지우는 선택은 하지 마세요. 자세한 것은 복구안내.md 에 있습니다.' -ForegroundColor Cyan
