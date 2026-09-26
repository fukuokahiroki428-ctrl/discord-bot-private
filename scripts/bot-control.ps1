param([string]$Action = 'menu')

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptDir  = $PSScriptRoot
$ScriptPath = Join-Path $PSScriptRoot 'bot-control.ps1'
$Root      = Split-Path -Parent $PSScriptRoot
$BotDir    = Join-Path $Root 'discord-bot'
$NodeExe   = Join-Path $Root 'tools\nodejs\node.exe'
$FfmpegBin = Join-Path $Root 'tools\ffmpeg\bin'
# 봇이 기억하는 것(토큰·키·관리자·서버 기록·로그·백업)은 모두 봇데이터 폴더 하나에 둔다.
# discord-bot\src\paths.js 와 같은 자리여야 한다. 한쪽을 바꾸면 다른 쪽도 바꿀 것.
$DataDir   = Join-Path $Root '봇데이터'
$ConfigDir = Join-Path $DataDir '설정'
$DbDir     = Join-Path $DataDir '기록'
$LogDir    = Join-Path $DataDir '로그'
$BackupDir = Join-Path $DataDir '백업'
$EnvFile   = Join-Path $ConfigDir '.env'
$AiFile    = Join-Path $ConfigDir 'ai-providers.json'
$AdminFile = Join-Path $ConfigDir 'bot-admins.json'
$BotLog    = Join-Path $LogDir 'bot.log'
$BotErrLog = Join-Path $LogDir 'bot-error.log'
# Ollama 는 경로에 한글이 있으면 CUDA 를 못 불러와 GPU 를 안 쓴다. 그래서 작업 폴더가 아니라
# 영문 경로에 둔다. D 드라이브가 없는 PC 에서는 시스템 드라이브에 둔다.
$OllamaDir = if (Test-Path 'D:\') { 'D:\ollama' } else { Join-Path $env:SystemDrive 'ollama' }
$OllamaExe = Join-Path $OllamaDir 'ollama.exe'

# 예전 자리(discord-bot 폴더 여기저기)에 있던 것을 봇데이터로 옮긴다.
# 새 자리에 이미 있으면 건드리지 않는다. 서버 기록은 봇이 쓰는 중이면 옮기지 않는다.
function Move-LegacyData {
    if (Get-BotProcess) { return }
    $moves = @(
        @((Join-Path $BotDir '.env'), $EnvFile),
        @((Join-Path $BotDir 'ai-providers.json'), $AiFile),
        @((Join-Path $BotDir 'bot-admins.json'), $AdminFile),
        @((Join-Path $BotDir 'data\command-access.json'), (Join-Path $ConfigDir 'command-access.json'))
    )
    $dbNew = Join-Path $DbDir 'bot.db'
    if (-not (Test-Path $dbNew)) {
        foreach ($ext in @('', '-wal', '-shm')) {
            $moves += ,@((Join-Path $BotDir "data\bot.db$ext"), (Join-Path $DbDir "bot.db$ext"))
        }
    }
    $oldLogs = Join-Path $BotDir 'logs'
    if (Test-Path $oldLogs) {
        Get-ChildItem $oldLogs -Force -ErrorAction SilentlyContinue | ForEach-Object {
            $moves += ,@($_.FullName, (Join-Path $LogDir $_.Name))
        }
    }
    $moved = @()
    foreach ($m in $moves) {
        if ((Test-Path -LiteralPath $m[0]) -and -not (Test-Path -LiteralPath $m[1])) {
            New-Item -ItemType Directory -Force (Split-Path $m[1]) | Out-Null
            try {
                Move-Item -LiteralPath $m[0] -Destination $m[1] -ErrorAction Stop
                $moved += (Split-Path $m[0] -Leaf)
            } catch {
                Write-Host "  ! $($m[0]) 을(를) 옮기지 못했습니다: $($_.Exception.Message)" -ForegroundColor Yellow
            }
        }
    }
    foreach ($d in @((Join-Path $BotDir 'data'), $oldLogs)) {
        if ((Test-Path $d) -and -not (Get-ChildItem $d -Force -ErrorAction SilentlyContinue)) { Remove-Item $d -Force -ErrorAction SilentlyContinue }
    }
    foreach ($d in @($ConfigDir, $DbDir, $LogDir, $BackupDir)) { New-Item -ItemType Directory -Force $d | Out-Null }
    if ($moved) { Write-Host "  · 흩어져 있던 파일을 봇데이터 폴더로 옮겼습니다: $($moved -join ', ')" -ForegroundColor Green }
}

function Open-DataFolder {
    Move-LegacyData
    New-Item -ItemType Directory -Force $DataDir | Out-Null
    Start-Process explorer.exe $DataDir
    Write-Host "  · 열었습니다: $DataDir" -ForegroundColor Green
    Write-Host '    설정\  토큰·AI 키·관리자·명령어 공개 범위' -ForegroundColor DarkGray
    Write-Host '    기록\  서버 기록 (bot.db)   로그\  실행 기록   백업\  기록 자동 백업' -ForegroundColor DarkGray
    Write-Host '    표를 들여다보거나 지우는 것은 제어판(P번) → 데이터 탭에서 합니다.' -ForegroundColor DarkGray
}

function Write-Title($text) {
    Write-Host ''
    Write-Host ('═' * 46) -ForegroundColor DarkCyan
    Write-Host "  $text" -ForegroundColor Cyan
    Write-Host ('═' * 46) -ForegroundColor DarkCyan
}

function Get-BotProcess {
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like '*src\index.js*' }
}

function Get-OllamaProcess {
    Get-Process ollama -ErrorAction SilentlyContinue
}

function Test-OllamaApi {
    try {
        $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 5
        return $true
    } catch { return $false }
}

function Start-Ollama {
    if (Get-OllamaProcess) { Write-Host '  · Ollama: 이미 켜져 있습니다' -ForegroundColor DarkGray; return }
    if (-not (Test-Path $OllamaExe)) { Write-Host '  ! Ollama를 찾을 수 없습니다 (AI 대화만 안 됩니다)' -ForegroundColor Yellow; return }

    New-Item -ItemType Directory -Force (Join-Path $OllamaDir 'logs') | Out-Null
    $env:OLLAMA_MODELS = Join-Path $OllamaDir 'models'
    Start-Process -FilePath $OllamaExe -ArgumentList 'serve' -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $OllamaDir 'logs\out.log') `
        -RedirectStandardError  (Join-Path $OllamaDir 'logs\err.log')

    for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 1
        if (Test-OllamaApi) { Write-Host '  · Ollama 켜짐 (AI 대화 가능)' -ForegroundColor Green; return }
    }
    Write-Host '  ! Ollama 응답이 늦습니다 (AI 대화가 잠시 안 될 수 있습니다)' -ForegroundColor Yellow
}

# 자동 시작의 "로그온 시" 와 "5분마다 확인" 이 같은 순간에 돌면, 둘 다 봇이 꺼져 있다고 보고
# 봇을 두 개 켤 수 있다. 그러면 뒤에 켜진 쪽이 데이터 파일을 못 열고
# 'database is locked' 로 죽는다. 켜는 일은 한 번에 하나만 하게 한다.
function Start-Bot {
    $mutex = New-Object System.Threading.Mutex($false, 'Local\DiscordBot-Start')
    $mine = $false
    try {
        try { $mine = $mutex.WaitOne(0) }
        catch [System.Threading.AbandonedMutexException] { $mine = $true } # 앞서 켜던 창이 강제로 닫힌 경우
        if (-not $mine) {
            Write-Host '  · 다른 곳에서 봇을 켜는 중이라 건너뜁니다' -ForegroundColor DarkGray
            return
        }
        Start-BotCore
    } finally {
        if ($mine) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

function Start-BotCore {
    Write-Title '봇 켜기'

    $running = Get-BotProcess
    if ($running) {
        Write-Host "  · 봇이 이미 켜져 있습니다 (PID $($running.ProcessId -join ', '))" -ForegroundColor Yellow
        Write-Host '    다시 켜려면 [봇 끄기]를 먼저 하거나 [재시작]을 쓰세요.'
        return
    }

    if (-not (Test-Path $NodeExe)) { Write-Host "  ! Node.js가 없습니다: $NodeExe" -ForegroundColor Red; return }
    Move-LegacyData
    if (-not (Test-Path $EnvFile)) { Write-Host "  ! .env 파일이 없습니다: $EnvFile" -ForegroundColor Red; return }

    Start-Ollama

    New-Item -ItemType Directory -Force $LogDir | Out-Null
    $env:Path = "$(Split-Path $NodeExe);$FfmpegBin;$env:Path"

    # Start-Process 는 리다이렉트할 때 파일을 덮어쓴다. 그대로 두면 봇이 죽어서
    # 자동으로 다시 켜졌을 때 죽은 이유가 지워져버리므로, 켜기 직전에 옮겨둔다.
    foreach ($f in @($BotLog, $BotErrLog)) {
        if ((Test-Path $f) -and ((Get-Item $f).Length -gt 0)) {
            Move-Item $f "$f.1" -Force -ErrorAction SilentlyContinue
        }
    }

    $proc = Start-Process -FilePath $NodeExe -ArgumentList 'src\index.js' `
        -WorkingDirectory $BotDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $BotLog -RedirectStandardError $BotErrLog

    Write-Host '  · 봇을 켜는 중...' -NoNewline
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        Write-Host '.' -NoNewline
        if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) {
            Write-Host ''
            Write-Host '  ! 봇이 곧바로 꺼졌습니다. 오류 내용:' -ForegroundColor Red
            Get-Content $BotErrLog -Encoding UTF8 -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "    $_" -ForegroundColor Red }
            Get-Content $BotLog -Encoding UTF8 -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "    $_" -ForegroundColor Red }
            return
        }
        if ((Get-Content $BotLog -Raw -Encoding UTF8 -ErrorAction SilentlyContinue) -match '로그인 완료') { break }
    }
    Write-Host ''

    if (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue) {
        Write-Host "  · 봇이 켜졌습니다 (PID $($proc.Id))" -ForegroundColor Green
        Get-Content $BotLog -Encoding UTF8 -ErrorAction SilentlyContinue |
            Select-String '로그인 완료|명령어 \d+개|AI:' |
            ForEach-Object { Write-Host "    $($_.Line.Trim())" -ForegroundColor DarkGray }
        Write-Host ''
        Write-Host '  이 창을 닫아도 봇은 계속 켜져 있습니다.' -ForegroundColor DarkGray
    }
}

# $Interactive 는 사람이 메뉴에서 고른 경우에만 붙인다.
# 이게 없으면 아래 Read-Host 가 자동 실행(작업 스케줄러, 다른 스크립트에서 호출)에서
# 아무도 답해주지 않는 물음을 기다리며 영원히 멈춘다 — 봇이 꺼진 채로.
function Stop-Bot {
    param([switch]$Interactive)

    Write-Title '봇 끄기'

    $running = Get-BotProcess
    if (-not $running) {
        Write-Host '  · 봇이 이미 꺼져 있습니다' -ForegroundColor DarkGray
    } else {
        foreach ($p in $running) {
            Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
            Write-Host "  · 봇을 껐습니다 (PID $($p.ProcessId))" -ForegroundColor Green
        }
    }

    $ollama = Get-OllamaProcess
    if ($ollama) {
        if (-not $Interactive) {
            Write-Host '  · Ollama는 켜둡니다 (끄려면 [봇 관리] 메뉴에서 끄기를 고르세요)' -ForegroundColor DarkGray
            return
        }
        Write-Host ''
        Write-Host '  Ollama(AI)도 끌까요? 다른 데서 쓰고 있다면 켜두세요.'
        $answer = Read-Host '  끄려면 Y, 그냥 두려면 Enter'
        if ($answer -match '^[Yy]') {
            $ollama | Stop-Process -Force -ErrorAction SilentlyContinue
            Write-Host '  · Ollama도 껐습니다' -ForegroundColor Green
        } else {
            Write-Host '  · Ollama는 켜둡니다' -ForegroundColor DarkGray
        }
    }
}

function Show-Status {
    Write-Title '상태 확인'

    $bot = Get-BotProcess
    if ($bot) {
        foreach ($p in $bot) {
            # CreationDate 는 CIM 이 바로 주므로 Get-Process 보다 안정적이다
            $detail = "PID $($p.ProcessId)"
            if ($p.CreationDate) {
                # 한글이 변수명에 붙어 읽히지 않게 $() 로 감싼다 ("$minutes분째" 는 $minutes분째 로 해석된다)
                $minutes = [int]((Get-Date) - $p.CreationDate).TotalMinutes
                $detail += if ($minutes -ge 60) {
                    ", $([int]($minutes / 60))시간 $($minutes % 60)분째"
                } else {
                    ", $($minutes)분째"
                }
            }
            Write-Host "  봇      : 켜짐  ($detail)" -ForegroundColor Green
        }
    } else {
        Write-Host '  봇      : 꺼짐' -ForegroundColor Red
    }

    if (Get-OllamaProcess) {
        if (Test-OllamaApi) { Write-Host '  AI      : 켜짐  (대화 가능)' -ForegroundColor Green }
        else { Write-Host '  AI      : 켜지는 중...' -ForegroundColor Yellow }
    } else {
        Write-Host '  AI      : 꺼짐  (AI 대화만 안 됩니다)' -ForegroundColor Yellow
    }

    if (Test-Path $BotLog) {
        # node 가 UTF-8 로 쓰므로 인코딩을 명시하지 않으면 한글이 깨져 검색이 안 된다
        $line = Get-Content $BotLog -Encoding UTF8 -ErrorAction SilentlyContinue |
            Select-String '명령어 \d+개' | Select-Object -Last 1
        if ($line) { Write-Host "  명령어  : $($line.Line.Trim())" -ForegroundColor DarkGray }
    }

    $errors = Get-Content $BotErrLog -Encoding UTF8 -Tail 5 -ErrorAction SilentlyContinue
    if ($errors) {
        Write-Host ''
        Write-Host '  최근 오류:' -ForegroundColor Yellow
        $errors | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkYellow }
    }
}

# 파일을 바이트 위치로 따라 읽는다.
# Get-Content -Wait 를 쓰지 않는 이유:
#   1) 한 번에 한 파일만 볼 수 있는데, 봇의 오류는 bot-error.log 로 따로 나간다
#   2) 봇을 다시 켜면 파일이 새로 만들어지는데 그때 따라가지 못할 수 있다
$script:TailPos  = @{}
$script:TailRest = @{}

function Read-NewLines {
    param([string]$Path, [string]$Key)

    if (-not (Test-Path $Path)) { return @() }
    if (-not $script:TailPos.ContainsKey($Key))  { $script:TailPos[$Key]  = 0 }
    if (-not $script:TailRest.ContainsKey($Key)) { $script:TailRest[$Key] = '' }

    # 봇이 쓰는 중인 파일이므로 ReadWrite 로 열어야 봇을 막지 않는다
    try {
        $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open,
              [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    } catch { return @() }

    try {
        # 파일이 줄었다 = 봇을 다시 켜서 새로 만들어졌다. 처음부터 다시 붙는다.
        if ($fs.Length -lt $script:TailPos[$Key]) {
            $script:TailPos[$Key]  = 0
            $script:TailRest[$Key] = ''
        }
        if ($fs.Length -eq $script:TailPos[$Key]) { return @() }

        $null = $fs.Seek($script:TailPos[$Key], [System.IO.SeekOrigin]::Begin)
        $buf  = New-Object byte[] ($fs.Length - $script:TailPos[$Key])
        $read = $fs.Read($buf, 0, $buf.Length)
        $script:TailPos[$Key] += $read

        $text  = $script:TailRest[$Key] + [System.Text.Encoding]::UTF8.GetString($buf, 0, $read)
        $parts = $text -split "`n"
        # 마지막 조각은 아직 줄이 안 끝났을 수 있으니 다음번에 이어 붙인다
        $script:TailRest[$Key] = $parts[-1]
        if ($parts.Count -le 1) { return @() }
        return $parts[0..($parts.Count - 2)] | ForEach-Object { $_.TrimEnd("`r") }
    } finally { $fs.Dispose() }
}

function Show-Log {
    Write-Title '실시간 로그'
    if (-not (Test-Path $BotLog)) {
        Write-Host '  로그가 아직 없습니다. 봇을 먼저 켜세요.' -ForegroundColor Yellow
        return
    }

    Write-Host '  ── 최근 기록 ──' -ForegroundColor DarkGray
    Get-Content $BotLog -Encoding UTF8 -Tail 25 -ErrorAction SilentlyContinue |
        ForEach-Object { Write-Host "  $_" }

    $recentErr = Get-Content $BotErrLog -Encoding UTF8 -Tail 10 -ErrorAction SilentlyContinue
    if ($recentErr) {
        Write-Host '  ── 최근 오류 ──' -ForegroundColor DarkGray
        $recentErr | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    }

    # 여기까지는 이미 보여줬으니, 이후에 새로 붙는 것만 따라간다
    $script:TailPos  = @{}
    $script:TailRest = @{}
    $null = Read-NewLines $BotLog    'out'
    $null = Read-NewLines $BotErrLog 'err'

    Write-Host ''
    Write-Host '  ── 여기서부터 실시간 (멈추려면 Ctrl+C) ──' -ForegroundColor DarkCyan
    Write-Host '     오류는 빨간색으로 같이 나옵니다' -ForegroundColor DarkGray

    while ($true) {
        foreach ($line in (Read-NewLines $BotLog 'out'))    { Write-Host "  $line" }
        foreach ($line in (Read-NewLines $BotErrLog 'err')) { Write-Host "  $line" -ForegroundColor Red }
        Start-Sleep -Milliseconds 300
    }
}

function Set-AiMode {
    Write-Title 'AI 모드 전환'

    $current = 'auto'
    try {
        $cfg = Get-Content $AiFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cfg.mode) { $current = $cfg.mode }
    } catch { }

    $label = @{ auto = '자동 (로컬 먼저, 실패하면 클라우드)'; local = '로컬만 (Ollama)'; cloud = '클라우드만' }
    Write-Host "  지금 모드: $($label[$current])" -ForegroundColor Cyan
    Write-Host ''
    Write-Host '  1. 자동   — 로컬 먼저, 안 되면 클라우드로 넘어감'
    Write-Host '  2. 로컬만 — 이 PC 안에서만. 인터넷에 안 나감'
    Write-Host '  3. 클라우드만 — 빠르지만 API 키가 필요함'
    Write-Host '  0. 그냥 두기'
    Write-Host ''

    $pick = Read-Host '  번호 입력'
    $mode = switch ($pick) { '1' { 'auto' } '2' { 'local' } '3' { 'cloud' } default { $null } }
    if (-not $mode) { Write-Host '  · 바꾸지 않았습니다' -ForegroundColor DarkGray; return }

    $env:Path = "$(Split-Path $NodeExe);$env:Path"
    Push-Location $BotDir
    & $NodeExe -e "require('./src/features/ai-pool').setMode('$mode')"
    Pop-Location

    if ($LASTEXITCODE -eq 0) {
        Write-Host "  · $($label[$mode]) 로 바꿨습니다" -ForegroundColor Green
        Write-Host '    봇을 껐다 켤 필요 없이 바로 반영됩니다.' -ForegroundColor DarkGray
    } else {
        Write-Host '  ! 바꾸지 못했습니다' -ForegroundColor Red
    }
}

function Start-Watchdog {
    Write-Title '지킴이 모드'
    Write-Host '  봇이 꺼지면 자동으로 다시 켭니다.'
    Write-Host '  멈추려면 Ctrl+C 를 누르거나 이 창을 닫으세요.' -ForegroundColor DarkGray
    Write-Host '  (이 창을 닫으면 지킴이만 멈추고, 봇은 계속 켜져 있습니다)' -ForegroundColor DarkGray
    Write-Host ''

    $restarts = 0
    while ($true) {
        if (-not (Get-BotProcess)) {
            $restarts++
            Write-Host "  [$(Get-Date -Format 'MM-dd HH:mm:ss')] 봇이 꺼져 있어 다시 켭니다 (누적 $restarts회)" -ForegroundColor Yellow
            Start-Bot
        }
        Start-Sleep -Seconds 15
    }
}
function Set-AutoStart {
    Write-Title '자동 시작 설정'

    $taskName = 'DiscordBot-AutoStart'
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue

    if ($task) {
        Write-Host "  지금: 켜짐  (상태 $($task.State))" -ForegroundColor Green
        Write-Host '    · 로그온하면 30초 뒤 봇이 자동으로 켜집니다'
        Write-Host '    · 5분마다 확인해서 꺼져 있으면 다시 켭니다'
        $info = Get-ScheduledTaskInfo -TaskName $taskName -ErrorAction SilentlyContinue
        if ($info.LastRunTime) { Write-Host "    · 마지막 실행: $($info.LastRunTime)" -ForegroundColor DarkGray }
    } else {
        Write-Host '  지금: 꺼짐  (재부팅하면 봇이 자동으로 켜지지 않습니다)' -ForegroundColor Yellow
    }

    Write-Host ''
    Write-Host '  1. 자동 시작 켜기'
    Write-Host '  2. 자동 시작 끄기 (작업 삭제)'
    Write-Host '  0. 그냥 두기'
    Write-Host ''
    $pick = Read-Host '  번호 입력'

    if ($pick -eq '2') {
        if (-not $task) { Write-Host '  · 등록된 작업이 없습니다' -ForegroundColor DarkGray; return }
        try {
            Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction Stop
            Write-Host '  · 자동 시작을 껐습니다. 봇 자체는 계속 켜져 있습니다.' -ForegroundColor Green
        } catch { Write-Host "  ! 삭제 실패: $($_.Exception.Message)" -ForegroundColor Red }
        return
    }

    if ($pick -ne '1') { Write-Host '  · 바꾸지 않았습니다' -ForegroundColor DarkGray; return }

    Register-AutoStart
}

function Register-AutoStart {
    $taskName = 'DiscordBot-AutoStart'
    try {
        # powershell.exe 를 바로 부르면 -WindowStyle Hidden 을 줘도 검은 창이 잠깐 번쩍인다.
        # 콘솔이 만들어진 다음에 그 설정이 적용되기 때문이다. 몇 분마다 도는 작업이라
        # 그 번쩍임이 계속 눈에 띈다. wscript 는 창을 아예 만들지 않으므로 그쪽으로 돌린다.
        $quiet = Join-Path $ScriptDir 'bot-quiet.vbs'
        $action = if (Test-Path $quiet) {
            New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "//nologo `"$quiet`""
        } else {
            New-ScheduledTaskAction -Execute 'powershell.exe' `
                -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptPath`" -Action start"
        }
        $tLogon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
        $tLogon.Delay = 'PT30S'
        $tWatch = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) `
            -RepetitionInterval (New-TimeSpan -Minutes 5)
        $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" `
            -LogonType Interactive -RunLevel Limited
        $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
        # 작업 스케줄러 목록에서도 숨긴다 (창 번쩍임과는 별개)
        $settings.Hidden = $true

        Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($tLogon, $tWatch) `
            -Principal $principal -Settings $settings `
            -Description '디스코드 봇을 로그온 시 자동으로 켜고, 5분마다 꺼져 있으면 다시 켠다.' `
            -Force -ErrorAction Stop | Out-Null
        Write-Host '  · 자동 시작을 켰습니다' -ForegroundColor Green
    } catch {
        Write-Host "  ! 등록 실패: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# 봇 관리자 목록. 봇 전체에 걸린 설정(표시 문구, AI 모드)을 건드릴 수 있는 사람들이다.
# 디스코드 안에서 서로 임명하게 두면 한 서버 관리자가 다른 서버까지 흔들 수 있어
# 이 PC 에서만 정하게 한다.
function Get-AdminFile { $AdminFile }

function Read-Admins {
    $file = Get-AdminFile
    if (-not (Test-Path $file)) { return @() }
    try {
        $data = Get-Content $file -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($null -eq $data.admins) { return @() }
        return @($data.admins)
    } catch {
        Write-Host '  ! bot-admins.json 을 읽지 못했습니다. 형식을 확인하세요.' -ForegroundColor Red
        return @()
    }
}

function Write-Admins {
    param($Admins)
    $payload = [ordered]@{ admins = @($Admins) }
    # -Depth 를 안 주면 배열 안의 개체가 문자열로 뭉개진다
    $json = $payload | ConvertTo-Json -Depth 5
    # Set-Content -Encoding UTF8 은 맨 앞에 BOM 을 붙이는데, 봇 쪽 JSON 읽기가 이걸 싫어한다.
    # BOM 없이 저장한다. (봇도 혹시 모를 BOM 은 걷어내지만, 애초에 안 붙이는 게 낫다)
    [System.IO.File]::WriteAllText((Get-AdminFile), $json, (New-Object System.Text.UTF8Encoding($false)))
}

function Set-BotAdmins {
    while ($true) {
        Write-Title '봇 관리자'
        Write-Host '  봇 전체 설정(표시 문구, AI 모드)을 바꿀 수 있는 사람입니다.'
        Write-Host '  서버 관리자와는 다릅니다. 여기 없는 사람은 못 바꿉니다.' -ForegroundColor DarkGray
        Write-Host ''

        $admins = Read-Admins
        if ($admins.Count -eq 0) {
            Write-Host '  등록된 관리자가 없습니다.' -ForegroundColor Yellow
            Write-Host '  (봇을 만든 계정은 목록에 없어도 언제나 바꿀 수 있습니다)' -ForegroundColor DarkGray
        } else {
            $i = 1
            foreach ($a in $admins) {
                $note = if ($a.note) { " — $($a.note)" } else { '' }
                Write-Host "  $i. $($a.id)$note"
                $i++
            }
        }

        Write-Host ''
        Write-Host '  1. 추가   2. 삭제   0. 돌아가기'
        $pick = Read-Host '  번호 입력'

        if ($pick -eq '1') {
            Write-Host ''
            Write-Host '  디스코드에서 사용자 ID 를 복사해 오세요.' -ForegroundColor DarkGray
            Write-Host '  (설정 -> 고급 -> 개발자 모드를 켠 뒤, 사람 우클릭 -> 사용자 ID 복사)' -ForegroundColor DarkGray
            $id = (Read-Host '  사용자 ID').Trim()
            if ($id -notmatch '^\d{15,25}$') {
                Write-Host '  ! 숫자로만 된 ID 여야 합니다.' -ForegroundColor Red
            } elseif ($admins | Where-Object { "$($_.id)" -eq $id }) {
                Write-Host '  ! 이미 등록되어 있습니다.' -ForegroundColor Yellow
            } else {
                $note = (Read-Host '  메모 (누구인지, 안 적어도 됨)').Trim()
                Write-Admins (@($admins) + [pscustomobject]@{ id = $id; note = $note })
                Write-Host '  · 추가했습니다. 봇을 다시 켤 필요는 없습니다.' -ForegroundColor Green
            }
            Read-Host '  Enter'
        } elseif ($pick -eq '2') {
            if ($admins.Count -eq 0) { continue }
            $n = Read-Host '  지울 번호'
            $idx = 0
            if ([int]::TryParse($n, [ref]$idx) -and $idx -ge 1 -and $idx -le $admins.Count) {
                $gone = $admins[$idx - 1]
                Write-Admins @($admins | Where-Object { $_ -ne $gone })
                Write-Host "  · $($gone.id) 를 지웠습니다." -ForegroundColor Green
            } else {
                Write-Host '  ! 그런 번호가 없습니다.' -ForegroundColor Red
            }
            Read-Host '  Enter'
        } else {
            return
        }
    }
}

# AI 키. 값은 절대 화면에 찍지 않는다 — 들어 있는지만 센다.
function Show-AiKeys {
    Write-Title 'AI 토큰'
    $file = $AiFile
    Write-Host "  설정 파일: $file"
    Write-Host ''

    if (-not (Test-Path $file)) {
        Write-Host '  ! 파일이 없습니다. 봇을 한 번 켜면 만들어집니다.' -ForegroundColor Yellow
        Read-Host '  Enter'
        return
    }

    try {
        $cfg = Get-Content $file -Raw -Encoding UTF8 | ConvertFrom-Json
    } catch {
        Write-Host '  ! 파일 형식이 깨졌습니다. 메모장으로 열어 확인하세요.' -ForegroundColor Red
        Read-Host '  Enter'
        return
    }

    $mode = if ($cfg.mode) { $cfg.mode } else { 'auto' }
    Write-Host "  모드: $mode"
    Write-Host ''
    foreach ($p in $cfg.providers) {
        $keys = @($p.keys | Where-Object { $_ -and "$_".Trim() -ne '' })
        $state = if (-not $p.enabled) { '꺼짐' }
                 elseif ($p.type -eq 'ollama') { '켜짐 (키 필요 없음)' }
                 elseif ($keys.Count -gt 0) { "켜짐 · 키 $($keys.Count)개" }
                 else { '켜짐인데 키가 없음' }
        $color = if ($state -like '*없음*') { 'Yellow' } elseif ($p.enabled) { 'Green' } else { 'DarkGray' }
        Write-Host ("  {0,-16} {1}" -f $p.name, $state) -ForegroundColor $color
    }

    Write-Host ''
    Write-Host '  키 값은 여기에 찍지 않습니다. 넣거나 바꾸려면 파일을 직접 여세요.' -ForegroundColor DarkGray
    Write-Host '  1. 메모장으로 열기   0. 돌아가기'
    if ((Read-Host '  번호 입력') -eq '1') { Start-Process notepad.exe $file }
}

# 제어판(브라우저 GUI). 봇이 켜질 때 주소를 파일로 남겨두므로 그걸 열어준다.
# 주소에 붙은 열쇠말은 panel-url.txt 에서 이어 쓰므로 봇을 다시 켜도 같다.
function Open-Panel {
    Write-Title '제어판 열기'

    if (-not (Get-BotProcess)) {
        Write-Host '  ! 봇이 꺼져 있습니다. 먼저 1번으로 켜주세요.' -ForegroundColor Yellow
        Write-Host '    제어판은 봇 안에서 도는 것이라, 봇이 꺼지면 같이 꺼집니다.' -ForegroundColor DarkGray
        return
    }

    $file = Join-Path $LogDir 'panel-url.txt'

    # 봇이 막 켜졌으면 주소를 아직 안 적었을 수 있다.
    # 예전 봇(열쇠말을 켤 때마다 바꾸던 판)이 남긴 파일이면 주소가 낡았을 수도 있다.
    # 그냥 열면 "열쇠말이 맞지 않습니다" 만 뜨므로, 실제로 열리는지 보고 나서 연다.
    $url = $null
    for ($i = 0; $i -lt 15; $i++) {
        if (Test-Path $file) {
            $candidate = (Get-Content $file -Raw).Trim()
            try {
                $null = Invoke-WebRequest $candidate -UseBasicParsing -TimeoutSec 3
                $url = $candidate
                break
            } catch {
                # 아직 안 떴거나 주소가 낡았다. 조금 더 기다린다.
            }
        }
        if ($i -eq 0) { Write-Host '  · 제어판을 기다리는 중' -NoNewline }
        Write-Host '.' -NoNewline
        Start-Sleep -Seconds 1
    }
    Write-Host ''

    if (-not $url) {
        Write-Host '  ! 제어판이 열리지 않았습니다.' -ForegroundColor Red
        Write-Host '    4번(로그 보기)에서 "제어판" 줄을 찾아보세요.' -ForegroundColor DarkGray
        Write-Host '    포트 5123 을 다른 프로그램이 쓰고 있으면 안 열립니다.' -ForegroundColor DarkGray
        return
    }

    Write-Host "  $url" -ForegroundColor DarkGray
    Write-Host ''
    Write-Host '  이 PC 에서만 열립니다. 다른 기기에서는 닿지 않습니다.' -ForegroundColor DarkGray
    Write-Host '  이 주소는 봇을 다시 켜도 그대로입니다. 즐겨찾기에 넣어도 됩니다.' -ForegroundColor DarkGray
    Start-Process $url
    Write-Host '  · 브라우저를 열었습니다' -ForegroundColor Green
}

# 저장해둔 표시를 돌아가는 봇에 밀어넣는다.
# 봇 안에 떠 있는 제어판에 알려주는 방식이라 재시작이 필요 없다.
# 제어판이 안 떠 있거나 주소가 낡았으면 그냥 false 를 돌려준다 (재시작하면 적용된다).
function Push-Presence {
    $file = Join-Path $LogDir 'panel-url.txt'
    if (-not (Test-Path $file)) { return $false }

    $url = (Get-Content $file -Raw).Trim()
    if (-not ($url -match '\?(k=.+)$')) { return $false }
    $key = $Matches[1]

    try {
        # 값은 이미 저장돼 있으므로, 지금 저장된 것을 그대로 다시 적용시키기만 하면 된다
        Push-Location $BotDir
        $json = & $NodeExe -e "const p=require('./src/features/presence');const c=p.get();console.log(JSON.stringify({text:c.text,type:c.type,status:c.status,url:c.url||''}))" 2>$null
        Pop-Location
        if (-not $json) { return $false }

        $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
        $null = Invoke-WebRequest "http://127.0.0.1:5123/api/presence`?$key" -Method POST `
            -Body $bytes -ContentType 'application/json; charset=utf-8' `
            -UseBasicParsing -TimeoutSec 5
        return $true
    } catch {
        return $false
    }
}

# 봇 목록에 뜨는 "게임 중 ..." 표시를 터미널에서 바꾼다.
# 봇이 꺼져 있어도 바꿔둘 수 있다 (다음에 켜질 때 그대로 뜬다).
function Set-Presence {
    $node = $NodeExe
    $types = [ordered]@{
        '1' = @('playing',   '게임 중')
        '2' = @('streaming', '방송 중')
        '3' = @('listening', '듣는 중')
        '4' = @('watching',  '시청 중')
        '5' = @('competing', '경쟁 중')
    }
    $statuses = [ordered]@{
        '1' = @('online',    '온라인')
        '2' = @('idle',      '자리 비움')
        '3' = @('dnd',       '다른 용무 중')
        '4' = @('invisible', '오프라인으로 보이기')
    }

    while ($true) {
        Write-Title '봇 표시 바꾸기'

        # 지금 값을 봇 코드에서 그대로 읽어온다 (두 곳에 따로 적어두지 않는다)
        # require('./src/...') 가 풀리려면 봇 폴더에서 돌아야 한다
        Push-Location $BotDir
        $now = & $node -e "const p=require('./src/features/presence');const c=p.get();console.log(JSON.stringify({d:p.describe(c),t:c.type,s:c.status,x:c.text,u:c.url||''}))" 2>$null
        Pop-Location
        $cur = $null
        try { $cur = $now | ConvertFrom-Json } catch { }

        if ($cur) {
            Write-Host "  지금: $($cur.d)"
            if ($cur.u) { Write-Host "  방송 주소: $($cur.u)" -ForegroundColor DarkGray }
        } else {
            Write-Host '  ! 지금 설정을 읽지 못했습니다.' -ForegroundColor Red
        }

        Write-Host ''
        Write-Host '  1. 문구 바꾸기'
        Write-Host '  2. 종류 바꾸기 (게임 중 / 방송 중 / 듣는 중 ...)'
        Write-Host '  3. 접속 상태 바꾸기'
        Write-Host '  4. 방송 주소 (안 넣어도 됩니다)'
        Write-Host '  5. 표시 지우기'
        Write-Host '  0. 돌아가기'
        $pick = Read-Host '  번호 입력'

        $patch = $null
        switch ($pick) {
            '1' {
                $text = Read-Host '  띄울 문구'
                $patch = @{ text = $text }
            }
            '2' {
                Write-Host ''
                foreach ($k in $types.Keys) { Write-Host "  $k. $($types[$k][1])" }
                $t = Read-Host '  번호'
                if ($types.Contains($t)) { $patch = @{ type = $types[$t][0] } }
                else { Write-Host '  ! 그런 번호가 없습니다.' -ForegroundColor Red }
            }
            '3' {
                Write-Host ''
                foreach ($k in $statuses.Keys) { Write-Host "  $k. $($statuses[$k][1])" }
                $s = Read-Host '  번호'
                if ($statuses.Contains($s)) { $patch = @{ status = $statuses[$s][0] } }
                else { Write-Host '  ! 그런 번호가 없습니다.' -ForegroundColor Red }
            }
            '4' {
                Write-Host '  트위치·유튜브 주소만 눌러서 갈 수 있게 됩니다. 비우면 지웁니다.' -ForegroundColor DarkGray
                $u = Read-Host '  방송 주소'
                $patch = @{ url = $u }
            }
            '5' { $patch = @{ text = '' } }
            default { return }
        }

        if ($patch) {
            # 값은 파일로 넘긴다. 명령줄에 그대로 붙이면 따옴표나 특수문자에서 깨진다.
            $tmp = [System.IO.Path]::GetTempFileName()
            [System.IO.File]::WriteAllText($tmp, ($patch | ConvertTo-Json -Compress),
                (New-Object System.Text.UTF8Encoding($false)))

            Push-Location $BotDir
            $out = & $node -e "const fs=require('fs');const p=require('./src/features/presence');const patch=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));p.save(patch);console.log(p.describe());" $tmp 2>&1
            Pop-Location
            Remove-Item $tmp -Force -ErrorAction SilentlyContinue

            Write-Host ''
            Write-Host "  · 바꿨습니다 — $out" -ForegroundColor Green

            # 저장만 하면 돌아가는 봇은 옛 표시를 그대로 달고 있다.
            # 봇이 켜져 있으면 제어판에 알려서 바로 반영시킨다 (재시작할 필요 없이).
            if (Get-BotProcess) {
                if (Push-Presence) {
                    Write-Host '  · 봇에 바로 반영했습니다.' -ForegroundColor Green
                } else {
                    Write-Host '  · 봇에 바로 반영하지 못했습니다. 재시작하면 적용됩니다.' -ForegroundColor Yellow
                }
            } else {
                Write-Host '  · 봇이 꺼져 있습니다. 다음에 켜질 때 이 표시로 뜹니다.' -ForegroundColor DarkGray
            }
            Read-Host '  Enter'
        }
    }
}

# GitHub 에 올라온 최신 코드를 받아 반영한다.
# 코드는 클라우드(Claude Code)에서 고쳐 GitHub 에 올리고, 이 PC 는 받기만 한다.
# 이 PC 에서 파일을 직접 고친 게 있으면 덮어쓰지 않고 멈춘다.
$UpdateBranch = 'main'

function Find-Git {
    $cmd = Get-Command git.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($p in @(
        (Join-Path $Root 'tools\git\cmd\git.exe'),
        (Join-Path $env:ProgramFiles 'Git\cmd\git.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd\git.exe')
    )) {
        if ($p -and (Test-Path $p)) { return $p }
    }
    return $null
}

function Find-Npm {
    foreach ($p in @(
        (Join-Path $Root 'tools\nodejs\npm.cmd'),
        (Join-Path $Root 'tools\npm-global\npm.cmd')
    )) {
        if (Test-Path $p) { return $p }
    }
    $cmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

# 받은 뒤 공통으로 할 일: 패키지 설치, 명령어 등록, 원래 켜져 있었으면 다시 켜기
function Complete-Update {
    param([bool]$NeedNpm, [bool]$NeedDeploy, [bool]$WasRunning)

    $env:Path = "$(Split-Path $NodeExe);$FfmpegBin;$env:Path"

    if ($NeedNpm) {
        $npm = Find-Npm
        if ($npm) {
            Write-Host '  · 패키지 목록이 바뀌어 다시 설치합니다...'
            Push-Location $BotDir
            & $npm install --no-audit --no-fund
            $npmOk = ($LASTEXITCODE -eq 0)
            Pop-Location
            if (-not $npmOk) { Write-Host '  ! 패키지 설치에 실패했습니다. 위 메시지를 Claude 에게 보여주세요.' -ForegroundColor Red }
        } else {
            Write-Host '  ! npm 을 찾지 못해 패키지를 설치하지 못했습니다.' -ForegroundColor Red
        }
    }

    if ($NeedDeploy) {
        Write-Host '  · 명령어를 디스코드에 다시 등록합니다...'
        Push-Location $BotDir; & $NodeExe 'deploy-commands.js'; Pop-Location
    }

    if ($WasRunning) {
        Start-Bot
    } else {
        Write-Host '  · 봇은 꺼져 있던 그대로 둡니다. 켜려면 1번.' -ForegroundColor DarkGray
    }
}

# git 없이 GitHub 웹에서 받은 ZIP 으로 업데이트한다.
# 저장소가 비공개라 스크립트가 직접 받을 수는 없다. 브라우저(로그인된 상태)에서
# Code → Download ZIP 으로 받아두면, 다운로드 폴더에서 가장 최근 것을 찾아 반영한다.
# ZIP 에는 git 에 안 올라가는 것(.env, 키, 서버 기록, 음원, node_modules)이 들어 있지 않으므로
# 위에 덮어써도 그것들은 그대로 남는다.
$RepoUrl = 'https://github.com/fukuokahiroki428-ctrl/discord-bot-private'

function Update-FromZip {
    $places = @((Join-Path $env:USERPROFILE 'Downloads'), $Root) | Where-Object { Test-Path $_ }
    $zip = Get-ChildItem -Path $places -Filter 'discord-bot-private*.zip' -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1

    if (-not $zip) {
        Write-Host '  받아둔 ZIP 이 없습니다. 이렇게 받아주세요:' -ForegroundColor Yellow
        Write-Host ''
        Write-Host "    1. 브라우저로 $RepoUrl 열기 (GitHub 로그인 필요)"
        Write-Host '    2. 초록색 [Code] 버튼 → [Download ZIP]'
        Write-Host '    3. 다운로드 폴더에 저장된 그대로 두고, 이 업데이트를 다시 실행'
        return
    }

    Write-Host "  · 찾은 파일: $($zip.Name)  ($($zip.LastWriteTime.ToString('MM-dd HH:mm')) 에 받음)"
    if (((Get-Date) - $zip.LastWriteTime).TotalHours -gt 24) {
        Write-Host '  ! 받은 지 하루가 넘었습니다. 최신이 아닐 수 있습니다.' -ForegroundColor Yellow
        if ((Read-Host '  그래도 이걸로 할까요? Y / 그만두려면 Enter') -notmatch '^[Yy]') { return }
    }

    $temp = Join-Path $env:TEMP "bot-update-$(Get-Random)"
    try {
        Expand-Archive -LiteralPath $zip.FullName -DestinationPath $temp -Force -ErrorAction Stop
    } catch {
        Write-Host "  ! 압축을 풀지 못했습니다: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host '    받다가 끊겼을 수 있습니다. ZIP 을 지우고 다시 받아주세요.'
        return
    }

    try {
        # GitHub ZIP 은 안에 "저장소이름-브랜치" 폴더가 하나 있다
        $src = Get-ChildItem $temp -Directory | Select-Object -First 1
        if (-not $src -or -not (Test-Path (Join-Path $src.FullName 'discord-bot\src\index.js'))) {
            Write-Host '  ! 이 ZIP 은 봇 코드가 아닌 것 같습니다. 저장소 페이지에서 다시 받아주세요.' -ForegroundColor Red
            return
        }

        $lockNew = Join-Path $src.FullName 'discord-bot\package-lock.json'
        $lockOld = Join-Path $BotDir 'package-lock.json'
        $needNpm = (-not (Test-Path (Join-Path $BotDir 'node_modules'))) -or
                   (-not (Test-Path $lockOld)) -or
                   ((Get-FileHash $lockNew).Hash -ne (Get-FileHash $lockOld).Hash)

        # 켜진 채로 파일을 바꾸면 옛 코드와 새 코드가 섞여 돈다
        $wasRunning = [bool](Get-BotProcess)
        if ($wasRunning) { Stop-Bot }

        Write-Host '  · 새 코드로 덮어쓰는 중...'
        $null = robocopy $src.FullName $Root /E /R:2 /W:1 /NFL /NDL /NJH /NJS /NP
        if ($LASTEXITCODE -ge 8) {
            Write-Host "  ! 파일 복사에 실패했습니다 (robocopy $LASTEXITCODE). 파일이 열려 있으면 닫고 다시 해보세요." -ForegroundColor Red
            if ($wasRunning) { Start-Bot }
            return
        }
        Write-Host '  · 코드 받기 완료' -ForegroundColor Green

        # 같은 ZIP 을 다음에 또 반영하지 않게 표시해둔다
        Rename-Item -LiteralPath $zip.FullName -NewName "적용됨_$($zip.Name)" -ErrorAction SilentlyContinue

        # 명령어가 바뀌었는지 가려내려면 파일을 일일이 비교해야 한다. 등록은 몇 초면 끝나므로 그냥 한다.
        Complete-Update -NeedNpm $needNpm -NeedDeploy $true -WasRunning $wasRunning
    } finally {
        Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Update-Bot {
    Write-Title '업데이트 (GitHub 에서 최신 코드 받기)'

    # git 으로 연결된 폴더면 git 으로, 아니면 브라우저로 받은 ZIP 으로 한다
    $git = Find-Git
    if (-not $git -or -not (Test-Path (Join-Path $Root '.git'))) {
        Update-FromZip
        return
    }

    $branch = (& $git -C $Root rev-parse --abbrev-ref HEAD 2>$null)
    if ($branch -ne $UpdateBranch) {
        Write-Host "  ! 지금 '$branch' 브랜치에 있습니다. '$UpdateBranch' 에서만 업데이트합니다." -ForegroundColor Red
        Write-Host "      git -C `"$Root`" checkout $UpdateBranch"
        return
    }

    Write-Host '  · GitHub 확인 중...'
    & $git -C $Root fetch origin $UpdateBranch 2>&1 | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
    if ($LASTEXITCODE -ne 0) {
        Write-Host '  ! GitHub 에서 받지 못했습니다. 인터넷 연결이나 GitHub 로그인을 확인하세요.' -ForegroundColor Red
        return
    }

    $incoming = @(& $git -C $Root log --oneline "HEAD..origin/$UpdateBranch")
    if ($incoming.Count -eq 0) {
        Write-Host '  · 이미 최신입니다.' -ForegroundColor Green
        return
    }

    # 고친 파일이 있으면 먼저 가려낸다.
    # ZIP 을 손으로 덮어쓴 경우처럼 내용이 이미 새 코드와 같은 파일은 "고친 것" 이 아니다.
    # 한글 파일 이름이 \353... 처럼 깨지지 않게 quotePath 를 끈다.
    $dirty = @(& $git -c core.quotePath=false -C $Root status --porcelain --untracked-files=no)
    if ($dirty.Count -gt 0) {
        $real = @()
        foreach ($line in $dirty) {
            $file = $line.Substring(3).Trim('"')
            $mine = & $git -C $Root hash-object -- $file 2>$null
            $theirs = & $git -C $Root rev-parse "origin/${UpdateBranch}:$file" 2>$null
            if (-not $mine -or $mine -ne $theirs) { $real += $file }
        }

        if ($real.Count -gt 0) {
            Write-Host '  ! 이 PC 에서 고친 파일이 있습니다 (새 코드와 내용이 다릅니다):' -ForegroundColor Yellow
            $real | ForEach-Object { Write-Host "      $_" -ForegroundColor Yellow }
            Write-Host ''
            Write-Host '  Y 를 누르면 이 파일들을 따로 복사해 둔 뒤 새 코드로 맞춥니다.'
            if ((Read-Host '  새 코드로 맞출까요? Y / 그만두려면 Enter') -notmatch '^[Yy]') {
                Write-Host '  · 그만뒀습니다. 아무것도 바꾸지 않았습니다.' -ForegroundColor DarkGray
                return
            }
            $keep = Join-Path $LogDir "업데이트전_$(Get-Date -Format 'yyyyMMdd-HHmm')"
            foreach ($file in $real) {
                $from = Join-Path $Root $file
                if (-not (Test-Path $from)) { continue }
                $to = Join-Path $keep $file
                New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
                Copy-Item $from $to -Force
            }
            Write-Host "  · 원래 파일은 여기 복사해 뒀습니다: $keep" -ForegroundColor DarkGray
        } else {
            Write-Host '  · 파일 내용은 이미 새 코드와 같습니다 (ZIP 으로 덮어쓴 것). git 기록만 맞춥니다.' -ForegroundColor DarkGray
        }

        # 무엇이 바뀌었는지 기록으로 가려낼 수 없으므로 부품 설치와 명령어 등록을 다 한다
        $wasRunning = [bool](Get-BotProcess)
        if ($wasRunning) { Stop-Bot }
        # --hard 는 git 이 아는 파일만 되돌린다. .env·키·서버 기록·음원은 git 밖이라 그대로다.
        & $git -C $Root reset --hard --quiet "origin/$UpdateBranch"
        if ($LASTEXITCODE -ne 0) {
            Write-Host '  ! 새 코드로 맞추지 못했습니다. 위 메시지를 Claude 에게 보여주세요.' -ForegroundColor Red
            if ($wasRunning) { Start-Bot }
            return
        }
        Write-Host '  · 코드 받기 완료' -ForegroundColor Green
        Complete-Update -NeedNpm $true -NeedDeploy $true -WasRunning $wasRunning
        return
    }

    Write-Host ''
    Write-Host "  새로 받을 변경 $($incoming.Count)개:" -ForegroundColor Cyan
    $incoming | ForEach-Object { Write-Host "    $_" }
    Write-Host ''

    $changed    = @(& $git -C $Root diff --name-only HEAD "origin/$UpdateBranch")
    $needNpm    = [bool]($changed | Where-Object { $_ -match '^discord-bot/package(-lock)?\.json$' })
    $needDeploy = [bool]($changed | Where-Object { $_ -match '^discord-bot/(src/(commands|context)/|deploy-commands\.js$)' })

    # 켜진 채로 파일을 바꾸면 옛 코드와 새 코드가 섞여 돈다.
    # npm 도 봇이 쥐고 있는 파일은 바꾸지 못하므로 먼저 끈다.
    $wasRunning = [bool](Get-BotProcess)
    if ($wasRunning) { Stop-Bot }

    & $git -C $Root merge --ff-only "origin/$UpdateBranch" 2>&1 | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
    if ($LASTEXITCODE -ne 0) {
        Write-Host '  ! 자동으로 합치지 못했습니다. 이 PC 에서 따로 커밋한 것이 있는 것 같습니다.' -ForegroundColor Red
        Write-Host '    위 메시지를 Claude 에게 보여주세요. 봇은 원래 코드 그대로입니다.'
        if ($wasRunning) { Start-Bot }
        return
    }
    Write-Host '  · 코드 받기 완료' -ForegroundColor Green

    Complete-Update -NeedNpm $needNpm -NeedDeploy $needDeploy -WasRunning $wasRunning
}

# ── 처음 설치 ───────────────────────────────────────────────
# GitHub 에는 코드만 있다. 프로그램 본체(Node, ffmpeg, Ollama, AI 모델)는 크기 때문에
# 올릴 수 없어서, 여기서 공식 배포처에서 받아 제자리에 놓고 설정까지 한다.
# 이미 있는 것은 건너뛰므로 몇 번을 다시 돌려도 된다 (중간에 끊겼을 때도 그냥 다시 실행).
$DownloadDir = Join-Path $Root 'downloads'
$DefaultModel = 'exaone3.5:2.4b'

function Save-Download {
    param([string]$Url, [string]$Name)
    New-Item -ItemType Directory -Force $DownloadDir | Out-Null
    $dest = Join-Path $DownloadDir $Name
    Write-Host "  · 받는 중: $Url"
    # 진행 막대를 그리면 PowerShell 5 에서는 받기가 몇 배 느려진다
    $old = $ProgressPreference
    $ProgressPreference = 'SilentlyContinue'
    try {
        Invoke-WebRequest -Uri $Url -OutFile $dest -UseBasicParsing -ErrorAction Stop
    } finally { $ProgressPreference = $old }
    return $dest
}

function Get-RemoteText {
    param([string]$Url)
    try {
        $content = (Invoke-WebRequest -Uri $Url -UseBasicParsing -ErrorAction Stop).Content
        # GitHub 릴리스 파일처럼 octet-stream 으로 오면 글자가 아니라 바이트 배열이 온다
        if ($content -is [byte[]]) { $content = [System.Text.Encoding]::UTF8.GetString($content) }
        return $content
    } catch { return $null }
}

# 받은 파일이 배포처가 공개한 해시와 같은지 본다. 다르면 받다가 깨졌거나 바꿔치기된 것이다.
function Test-Hash {
    param([string]$File, [string]$Expected)
    if (-not $Expected) {
        Write-Host '  ! 배포처 해시를 구하지 못해 검증을 건너뜁니다 (공식 주소에서 받았습니다)' -ForegroundColor Yellow
        return $true
    }
    $actual = (Get-FileHash $File -Algorithm SHA256).Hash
    if ($actual -ieq $Expected.Trim()) {
        Write-Host '  · 해시 확인 완료' -ForegroundColor DarkGray
        return $true
    }
    Write-Host "  ! 해시가 다릅니다. 파일을 지웁니다. 다시 실행해주세요." -ForegroundColor Red
    Write-Host "    기대: $Expected" -ForegroundColor DarkGray
    Write-Host "    실제: $actual" -ForegroundColor DarkGray
    Remove-Item $File -Force -ErrorAction SilentlyContinue
    return $false
}

# ZIP 을 풀어 그 안의 최상위 폴더 하나를 $Target 으로 옮긴다
function Expand-Into {
    param([string]$Zip, [string]$Target)
    $temp = Join-Path $env:TEMP "bot-install-$(Get-Random)"
    try {
        Expand-Archive -LiteralPath $Zip -DestinationPath $temp -Force -ErrorAction Stop
        $inner = @(Get-ChildItem $temp)
        $from = if ($inner.Count -eq 1 -and $inner[0].PSIsContainer) { $inner[0].FullName } else { $temp }
        New-Item -ItemType Directory -Force $Target | Out-Null
        Get-ChildItem $from -Force | Move-Item -Destination $Target -Force -ErrorAction Stop
    } finally {
        Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Install-Node {
    if (Test-Path $NodeExe) { Write-Host "  · Node.js: 이미 있음 ($(& $NodeExe --version))" -ForegroundColor DarkGray; return $true }

    # 봇은 node:sqlite 를 쓰므로 22 이상이어야 한다. 24 LTS 의 최신판을 받는다.
    $base = 'https://nodejs.org/dist/latest-v24.x'
    $sums = Get-RemoteText "$base/SHASUMS256.txt"
    if (-not $sums) { Write-Host '  ! nodejs.org 에 연결하지 못했습니다' -ForegroundColor Red; return $false }
    $line = ($sums -split "`n") | Where-Object { $_ -match '\s(node-v[\d.]+-win-x64\.zip)\s*$' } | Select-Object -First 1
    if (-not $line) { Write-Host '  ! Node.js 윈도우판을 찾지 못했습니다' -ForegroundColor Red; return $false }
    $hash, $name = ($line.Trim() -split '\s+')

    $zip = Save-Download "$base/$name" $name
    if (-not (Test-Hash $zip $hash)) { return $false }
    Expand-Into $zip (Split-Path $NodeExe)
    Write-Host "  · Node.js 설치 완료 ($(& $NodeExe --version))" -ForegroundColor Green
    return $true
}

function Install-Ffmpeg {
    $exe = Join-Path $FfmpegBin 'ffmpeg.exe'
    if (Test-Path $exe) { Write-Host '  · ffmpeg: 이미 있음' -ForegroundColor DarkGray; return $true }

    # gyan.dev 는 ffmpeg 공식 사이트가 윈도우용으로 안내하는 배포처다
    $url = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
    $hash = Get-RemoteText "$url.sha256"
    $zip = Save-Download $url 'ffmpeg.zip'
    if (-not (Test-Hash $zip (($hash -split '\s+')[0]))) { return $false }
    Expand-Into $zip (Split-Path $FfmpegBin)
    if (-not (Test-Path $exe)) { Write-Host '  ! 풀었는데 ffmpeg.exe 가 없습니다' -ForegroundColor Red; return $false }
    Write-Host '  · ffmpeg 설치 완료' -ForegroundColor Green
    return $true
}

function Install-Ollama {
    if (Test-Path $OllamaExe) { Write-Host "  · Ollama: 이미 있음 ($OllamaDir)" -ForegroundColor DarkGray; return $true }

    # 설치판(OllamaSetup.exe)은 C 드라이브 사용자 폴더에 깔리고 트레이 앱까지 띄운다.
    # 봇은 필요할 때 직접 켜므로, 설치 없이 풀기만 하면 되는 압축판을 영문 경로에 둔다.
    $base = 'https://github.com/ollama/ollama/releases/latest/download'
    $name = 'ollama-windows-amd64.zip'
    $sums = Get-RemoteText "$base/sha256sum.txt"
    $hash = $null
    if ($sums) {
        $line = ($sums -split "`n") | Where-Object { $_ -match [regex]::Escape($name) + '\s*$' } | Select-Object -First 1
        if ($line) { $hash = ($line.Trim() -split '\s+')[0] }
    }
    Write-Host '  · Ollama 는 1GB 넘게 받습니다. 몇 분 걸립니다.'
    $zip = Save-Download "$base/$name" $name
    if (-not (Test-Hash $zip $hash)) { return $false }
    Expand-Archive -LiteralPath $zip -DestinationPath $OllamaDir -Force
    if (-not (Test-Path $OllamaExe)) { Write-Host '  ! 풀었는데 ollama.exe 가 없습니다' -ForegroundColor Red; return $false }
    Write-Host "  · Ollama 설치 완료 ($OllamaDir)" -ForegroundColor Green
    return $true
}

function Get-EnvValue {
    param([string]$Key)
    $file = $EnvFile
    if (-not (Test-Path $file)) { return $null }
    $line = Get-Content $file -Encoding UTF8 | Where-Object { $_ -match "^\s*$Key\s*=" } | Select-Object -Last 1
    if (-not $line) { return $null }
    return ($line -split '=', 2)[1].Trim().Trim('"')
}

function Install-Model {
    if (-not (Test-Path $OllamaExe)) { return }
    $model = Get-EnvValue 'OLLAMA_MODEL'
    if (-not $model) { $model = $DefaultModel }

    Start-Ollama
    $env:OLLAMA_MODELS = Join-Path $OllamaDir 'models'
    $have = & $OllamaExe list 2>$null | Select-String -SimpleMatch $model
    if ($have) { Write-Host "  · AI 모델: 이미 있음 ($model)" -ForegroundColor DarkGray; return }

    Write-Host "  · AI 모델 받는 중: $model (1~2GB)"
    & $OllamaExe pull $model
    if ($LASTEXITCODE -eq 0) { Write-Host '  · AI 모델 설치 완료' -ForegroundColor Green }
    else { Write-Host '  ! AI 모델을 받지 못했습니다. 나중에 처음 설치.bat 을 다시 실행하세요.' -ForegroundColor Red }
}

function Install-Packages {
    $npm = Find-Npm
    if (-not $npm) { Write-Host '  ! npm 을 찾지 못했습니다 (Node.js 설치가 안 된 것 같습니다)' -ForegroundColor Red; return $false }
    $env:Path = "$(Split-Path $NodeExe);$FfmpegBin;$env:Path"
    Write-Host '  · 봇 부품 설치 중 (npm install)...'
    Push-Location $BotDir
    # 화면으로만 보낸다. 안 그러면 npm 이 찍은 글이 이 함수의 돌려주는 값에 섞여
    # 실패해도 참으로 읽힌다.
    & $npm install --no-audit --no-fund | Out-Host
    $ok = ($LASTEXITCODE -eq 0)
    Pop-Location
    if ($ok) { Write-Host '  · 봇 부품 설치 완료' -ForegroundColor Green }
    else { Write-Host '  ! 봇 부품 설치에 실패했습니다. 위 메시지를 Claude 에게 보여주세요.' -ForegroundColor Red }
    return $ok
}

# 백업(K번)으로 만든 ZIP 을 찾아 토큰·키·서버 기록을 되살린다
function Find-Backup {
    $places = @(
        (Join-Path $env:USERPROFILE 'Downloads'),
        [Environment]::GetFolderPath('MyDocuments'),
        (Join-Path ([Environment]::GetFolderPath('MyDocuments')) '봇백업'),
        $Root,
        (Split-Path -Parent $Root)
    ) | Where-Object { $_ -and (Test-Path $_) }
    Get-ChildItem -Path $places -Filter '봇백업_*.zip' -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
}

function Restore-Backup {
    $zip = Find-Backup
    if (-not $zip) { return $false }
    Write-Host ''
    Write-Host "  백업을 찾았습니다: $($zip.FullName)" -ForegroundColor Cyan
    Write-Host "  ($($zip.LastWriteTime.ToString('yyyy-MM-dd HH:mm')) 에 만든 것 — 토큰, AI 키, 관리자, 서버 기록)"
    if ((Read-Host '  이걸로 되살릴까요? Y / 건너뛰려면 Enter') -notmatch '^[Yy]') { return $false }
    Expand-Archive -LiteralPath $zip.FullName -DestinationPath $Root -Force
    # 예전 백업은 discord-bot\.env 처럼 옛 자리로 풀린다. 봇데이터로 옮겨 둔다.
    Move-LegacyData
    Write-Host '  · 되살리기 완료' -ForegroundColor Green
    return $true
}

function Install-All {
    Write-Title '처음 설치'
    Write-Host "  설치 위치: $Root"
    Write-Host "  AI(Ollama): $OllamaDir"
    Write-Host '  이미 있는 것은 건너뜁니다. 중간에 끊기면 다시 실행하면 이어서 합니다.' -ForegroundColor DarkGray
    Write-Host ''

    if (-not [Environment]::Is64BitOperatingSystem) {
        Write-Host '  ! 64비트 윈도우가 필요합니다.' -ForegroundColor Red
        return
    }
    # 오래된 윈도우의 PowerShell 5 는 기본이 TLS 1.0 이라 nodejs.org·GitHub 가 연결을 거부한다
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    Write-Host '[1/7] Node.js' -ForegroundColor Cyan
    if (-not (Install-Node)) { Write-Host '  봇을 돌리려면 Node.js 가 꼭 필요합니다. 여기서 멈춥니다.' -ForegroundColor Red; return }

    Write-Host '[2/7] ffmpeg (음악)' -ForegroundColor Cyan
    $null = Install-Ffmpeg

    Write-Host '[3/7] 봇 부품' -ForegroundColor Cyan
    if (-not (Install-Packages)) { return }

    Write-Host '[4/7] 설정 파일' -ForegroundColor Cyan
    Move-LegacyData
    $envFile = $EnvFile
    if (-not (Test-Path $envFile)) { $null = Restore-Backup }
    if (-not (Test-Path $envFile)) {
        Copy-Item (Join-Path $BotDir '.env.example') $envFile
        Write-Host '  · 메모장이 열립니다. DISCORD_TOKEN 과 CLIENT_ID 를 채우고 저장한 뒤 메모장을 닫아주세요.' -ForegroundColor Yellow
        Write-Host '    (어디서 구하는지는 README.md 의 "1. 토큰 넣기")' -ForegroundColor DarkGray
        Start-Process notepad.exe $envFile -Wait
        # 윈도우 11 메모장은 열자마자 -Wait 가 풀리기도 한다
        Read-Host '  저장하고 닫았으면 Enter'
    } else {
        Write-Host '  · .env: 이미 있음' -ForegroundColor DarkGray
    }
    $aiFile = $AiFile
    if (-not (Test-Path $aiFile)) {
        Copy-Item (Join-Path $BotDir 'ai-providers.example.json') $aiFile
        Write-Host '  · ai-providers.json 을 만들었습니다 (로컬 AI 먼저, Groq·Gemini 는 키를 넣으면 켜짐)' -ForegroundColor DarkGray
    }

    Write-Host '[5/7] AI (Ollama + 모델)' -ForegroundColor Cyan
    if (Install-Ollama) { Install-Model }

    $token = Get-EnvValue 'DISCORD_TOKEN'
    if (-not $token) {
        Write-Host ''
        Write-Host '  ! .env 에 DISCORD_TOKEN 이 비어 있습니다. 채운 뒤 처음 설치.bat 을 다시 실행하세요.' -ForegroundColor Red
        Write-Host '    프로그램은 다 깔렸으니 금방 끝납니다.'
        return
    }

    Write-Host '[6/7] 명령어 등록' -ForegroundColor Cyan
    Push-Location $BotDir; & $NodeExe 'deploy-commands.js'; Pop-Location

    Write-Host '[7/7] 자동 시작' -ForegroundColor Cyan
    if (Get-ScheduledTask -TaskName 'DiscordBot-AutoStart' -ErrorAction SilentlyContinue) {
        Write-Host '  · 이미 켜져 있음' -ForegroundColor DarkGray
    } elseif ((Read-Host '  재부팅해도 봇이 켜지게 할까요? Y / 아니면 Enter') -match '^[Yy]') {
        Register-AutoStart
    }

    Start-Bot
    Write-Host ''
    Write-Host '  설치가 끝났습니다. 앞으로는 봇 켜기.bat / 봇 관리.bat 을 쓰면 됩니다.' -ForegroundColor Green
    Write-Host '  설치 파일(downloads 폴더)은 지워도 됩니다.' -ForegroundColor DarkGray
}

# ── 백업 ────────────────────────────────────────────────────
# GitHub 에 올라가지 않는 것(토큰, AI 키, 관리자 목록, 서버 기록)을 ZIP 하나로 묶는다.
# 새 PC 에서 처음 설치.bat 을 돌리면 이 ZIP 을 찾아 되살린다.
# 토큰이 들어 있으므로 GitHub 이나 남에게 올리면 안 된다.
function Backup-Bot {
    Write-Title '백업 (토큰 · AI 키 · 관리자 · 서버 기록)'

    $default = Join-Path ([Environment]::GetFolderPath('MyDocuments')) '봇백업'
    Write-Host "  저장할 곳 (Enter = $default)"
    Write-Host '  USB 나 다른 드라이브에 두면 PC 가 고장 나도 안전합니다.' -ForegroundColor DarkGray
    $dir = (Read-Host '  폴더').Trim().Trim('"')
    if (-not $dir) { $dir = $default }
    New-Item -ItemType Directory -Force $dir -ErrorAction SilentlyContinue | Out-Null
    if (-not (Test-Path $dir)) { Write-Host "  ! 폴더를 만들 수 없습니다: $dir" -ForegroundColor Red; return }

    Move-LegacyData
    # 로그와 자동 백업은 빼고, 설정과 서버 기록만 담는다
    $items = @('봇데이터\설정', '봇데이터\기록') |
        Where-Object { Test-Path (Join-Path $Root $_) }
    if (-not $items) { Write-Host '  ! 백업할 것이 없습니다.' -ForegroundColor Red; return }

    # 서버 기록(SQLite)은 봇이 쓰는 도중에 복사하면 깨질 수 있어 잠깐 끈다
    $wasRunning = [bool](Get-BotProcess)
    if ($wasRunning) { Write-Host '  · 기록이 깨지지 않게 봇을 잠깐 끕니다'; Stop-Bot }

    $stage = Join-Path $env:TEMP "bot-backup-$(Get-Random)"
    try {
        foreach ($item in $items) {
            $to = Join-Path $stage $item
            New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
            Copy-Item (Join-Path $Root $item) $to -Recurse -Force
        }
    } finally {
        if ($wasRunning) { Start-Bot }
    }

    $zip = Join-Path $dir "봇백업_$(Get-Date -Format 'yyyyMMdd-HHmm').zip"
    try {
        Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force -ErrorAction Stop
        Write-Host ''
        Write-Host "  · 백업 완료: $zip" -ForegroundColor Green
        $items | ForEach-Object { Write-Host "      $_" -ForegroundColor DarkGray }
        Write-Host ''
        Write-Host '  ! 이 파일에는 봇 토큰이 들어 있습니다. GitHub 이나 남에게 올리지 마세요.' -ForegroundColor Yellow
    } catch {
        Write-Host "  ! 백업 실패: $($_.Exception.Message)" -ForegroundColor Red
    } finally {
        Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Show-Menu {
    while ($true) {
        Clear-Host
        Write-Title '디스코드 봇 관리'
        Show-Status
        Write-Host ''
        Write-Host '  1. 봇 켜기'
        Write-Host '  2. 봇 끄기'
        Write-Host '  3. 재시작'
        Write-Host '  4. 로그 보기 (실시간)'
        Write-Host '  5. 점검하기'
        Write-Host '  6. 명령어 다시 등록 (명령어를 고쳤을 때)'
        Write-Host '  7. 도구 갱신 (yt-dlp 최신화)'
        Write-Host '  8. AI 모드 전환 (로컬 / 클라우드)'
        Write-Host '  9. 지킴이 모드 (꺼지면 자동으로 다시 켜기)'
        Write-Host '  A. 자동 시작 설정 (재부팅해도 켜지게)'
        Write-Host '  B. 봇 관리자 (봇 전체 설정을 바꿀 사람)'
        Write-Host '  C. AI 토큰 확인'
        Write-Host '  P. 제어판 열기 (브라우저 GUI)'
        Write-Host '  T. 봇 표시 바꾸기 (게임 중 / 방송 중 ...)'
        Write-Host '  U. 업데이트 (GitHub 에서 최신 코드 받고 재시작)'
        Write-Host '  K. 백업 (토큰 · AI 키 · 서버 기록을 ZIP 으로)'
        Write-Host '  D. 데이터 폴더 열기 (봇데이터 — 설정·기록·로그·백업이 한곳에)'
        Write-Host '  0. 닫기'
        Write-Host ''
        $choice = Read-Host '  번호 입력'

        switch ($choice) {
            '1' { Start-Bot; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            '2' { Stop-Bot -Interactive;  Read-Host "`n  Enter를 누르면 돌아갑니다" }
            '3' { Stop-Bot; Start-Sleep -Seconds 2; Start-Bot; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            '4' { Show-Log }
            '5' {
                $env:Path = "$(Split-Path $NodeExe);$FfmpegBin;$env:Path"
                Push-Location $BotDir; & $NodeExe 'check.js'; Pop-Location
                Read-Host "`n  Enter를 누르면 돌아갑니다"
            }
            '6' {
                $env:Path = "$(Split-Path $NodeExe);$env:Path"
                Push-Location $BotDir; & $NodeExe 'deploy-commands.js'; Pop-Location
                Read-Host "`n  Enter를 누르면 돌아갑니다"
            }
            '7' {
                $env:Path = "$(Split-Path $NodeExe);$FfmpegBin;$env:Path"
                Push-Location $BotDir; & $NodeExe 'update-tools.js'; Pop-Location
                Read-Host "`n  Enter를 누르면 돌아갑니다"
            }
            '8' { Set-AiMode; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            '9' { Start-Watchdog }
            { $_ -eq 'A' -or $_ -eq 'a' } { Set-AutoStart; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            { $_ -eq 'B' -or $_ -eq 'b' } { Set-BotAdmins }
            { $_ -eq 'C' -or $_ -eq 'c' } { Show-AiKeys }
            { $_ -eq 'P' -or $_ -eq 'p' } { Open-Panel; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            { $_ -eq 'T' -or $_ -eq 't' } { Set-Presence }
            { $_ -eq 'U' -or $_ -eq 'u' } { Update-Bot; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            { $_ -eq 'K' -or $_ -eq 'k' } { Backup-Bot; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            { $_ -eq 'D' -or $_ -eq 'd' } { Open-DataFolder; Read-Host "`n  Enter를 누르면 돌아갑니다" }
            '0' { return }
            default { }
        }
    }
}

# 새 판으로 처음 열었을 때 옛 자리의 파일을 옮긴다 (봇이 꺼져 있을 때만)
Move-LegacyData

switch ($Action.ToLower()) {
    'start'   { Start-Bot }
    'stop'    { Stop-Bot }
    'restart' { Stop-Bot; Start-Sleep -Seconds 2; Start-Bot }
    'status'  { Show-Status }
    'log'     { Show-Log }
    'update'  { Update-Bot }
    'install' { Install-All }
    'backup'  { Backup-Bot }
    default   { Show-Menu }
}
