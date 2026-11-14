# 초기화 전후에 함께 쓰는 복사 목록: (이름, 지금 자리, 백업 안 자리, robocopy 추가 옵션)
$BackupRoot = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $BackupRoot '_복사기록'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$u = $env:USERPROFILE
$r = $env:APPDATA
$l = $env:LOCALAPPDATA

# 바탕화면 · 문서 같은 폴더는 OneDrive 로 옮겨질 수 있으니 Windows 에게 지금 자리를 묻는다
function Get-KnownFolder([string]$Name, [string]$Fallback) {
    $p = [Environment]::GetFolderPath($Name)
    if ($p) { return $p }
    return $Fallback
}

# robocopy 의 /XD 는 이름만 주면 어느 깊이든 걸린다. 맨 위 폴더만 빼려고 전체 경로로 쓴다.
function Get-TopSkip([string]$Root, [string[]]$Names) {
    @('/XD') + ($Names | ForEach-Object { Join-Path $Root $_ })
}

$CopyArgs = @('/E', '/XJ', '/R:0', '/W:0', '/MT:16', '/COPY:DAT', '/DCOPY:T', '/NP', '/NFL', '/NDL')
$NoIni = @('/XF', 'desktop.ini')
# AppData\Local 은 캐시가 대부분이라 게임 저장이 아닌 큰 것을 뺀다. StartAllBack 의 Orbs 는 따로 복사한다.
$LocalSkip = Get-TopSkip $l @('StartAllBack', 'NVIDIA', 'NVIDIA Corporation', 'Temp', 'Packages', 'Programs',
    'Discord', 'DiscordPTB', 'DiscordCanary', 'DiscordDevelopment', 'Mozilla', 'AnthropicClaude', 'Claude',
    'Microsoft', 'SquirrelTemp', 'CrashDumps', 'Wand', 'Package Cache', 'curseforge-updater', 'EBWebView',
    'pip', 'PC Manager Store', 'Steam', 'ubisoft', 'Ubisoft Game Launcher', 'OpenBoxLab', 'D3DSCache', 'Comms',
    'ConnectedDevicesPlatform', 'PeerDistRepub', 'Publishers', 'VirtualStore', 'Hanishiki', 'HanishikiDev',
    'ElevatedDiagnostics')
# AppData\Roaming 은 따로 복사하는 것과 캐시만 뺀다
$RoamingSkip = Get-TopSkip $r @('Hanishiki', 'HanishikiDev', 'Miyo', 'Mozilla', 'PrismLauncher', 'Microsoft', 'Claude',
    'discord', 'discordptb', 'discordcanary', 'discorddevelopment', 'NVIDIA', 'Wand', 'EasyAntiCheat')
# 개발 앱은 설정과 로그인만 있으면 된다. 나머지는 앱이 다시 만든다.
$DevSkip = Get-TopSkip "$r\HanishikiDev" @('python_env', 'pypkgs', 'tools', 'temp')

$Jobs = @(
    @('Desktop',          (Get-KnownFolder 'Desktop' "$u\Desktop"),        '사용자폴더\Desktop',              $NoIni),
    @('Documents',        (Get-KnownFolder 'MyDocuments' "$u\Documents"),  '사용자폴더\Documents',            $NoIni),
    @('Downloads',        "$u\Downloads",                                  '사용자폴더\Downloads',            $NoIni),
    @('Pictures',         (Get-KnownFolder 'MyPictures' "$u\Pictures"),    '사용자폴더\Pictures',             $NoIni),
    @('Videos',           (Get-KnownFolder 'MyVideos' "$u\Videos"),        '사용자폴더\Videos',               $NoIni),
    @('Music',            (Get-KnownFolder 'MyMusic' "$u\Music"),          '사용자폴더\Music',                $NoIni),
    @('Favorites',        (Get-KnownFolder 'Favorites' "$u\Favorites"),    '사용자폴더\Favorites',            $NoIni),
    @('SavedGames',       "$u\Saved Games",                                '사용자폴더\Saved Games',          $NoIni),
    @('StartAllBackOrbs', "$l\StartAllBack\Orbs",                          '사용자폴더\StartAllBack_Orbs',    @()),
    @('Hanishiki',        "$r\Hanishiki",                                  '비밀포함_깃헙금지\Hanishiki',     @()),
    @('HanishikiDev',     "$r\HanishikiDev",                               '비밀포함_깃헙금지\HanishikiDev',  $DevSkip),
    @('Miyo',             "$r\Miyo",                                       '비밀포함_깃헙금지\Miyo',          @()),
    @('Firefox',          "$r\Mozilla\Firefox",                            '비밀포함_깃헙금지\Firefox',       @('/XD', 'cache2', 'startupCache')),
    @('claude',           "$u\.claude",                                    '비밀포함_깃헙금지\dot-claude',    @('/XF', '.credentials.json')),
    @('ClaudeDesktop',    "$r\Claude",                                  '비밀포함_깃헙금지\Claude_desktop', @('/XD', 'Cache', 'Code Cache', 'claude-code', 'GPUCache', 'DawnWebGPUCache', 'DawnGraphiteCache', 'GrShaderCache', 'ShaderCache', 'Crashpad', 'logs', 'blob_storage', 'Network', 'Partitions', 'claude-code-sessions')),
    @('ClaudeSessions',   "$r\Claude\claude-code-sessions",                '비밀포함_깃헙금지\Claude_sessions', @()),
    # Sunshine 인증서는 관리자만 읽을 수 있고, 없으면 Moonlight 를 다시 짝지으면 된다
    @('Sunshine',         'C:\Program Files\Sunshine\config',              '비밀포함_깃헙금지\Sunshine_config', @('/XD', 'credentials')),
    @('PrismLauncher',    "$r\PrismLauncher",                              '게임자료\PrismLauncher',          @('/XD', "$r\PrismLauncher\cache", "$r\PrismLauncher\logs")),
    @('curseforge',       "$u\curseforge",                                 '게임자료\curseforge',             @()),
    # VRChat 캐시의 __lock 은 쓰는 중이라 못 읽는다. 자물쇠 표시일 뿐이라 뺀다.
    @('LocalLow',         "$u\AppData\LocalLow",                           '게임자료\LocalLow',               ((Get-TopSkip "$u\AppData\LocalLow" @('NVIDIA')) + @('/XF', '__lock'))),
    @('LocalAppData',     $l,                                              '게임자료\AppData_Local',          $LocalSkip),
    @('Roaming',          $r,                                              '게임자료\AppData_Roaming',        $RoamingSkip),
    @('Ubisoft',          'C:\Program Files (x86)\Ubisoft\Ubisoft Game Launcher\savegames', '게임자료\Ubisoft_savegames', @()),
    @('SteamUserdata',    'C:\Program Files (x86)\Steam\userdata',         '게임자료\Steam_userdata',         @())
)
# 자동으로 되돌리지 않는 것: Program Files 안 자리는 프로그램을 깔기 전에 만들 수 없고,
# Roaming 전체를 부으면 깔지도 않은 앱의 옛 설정이 깔린다. 18GB 파일은 C: 에 돌려놓을 이유가 없다.
$NoRestore = @('SteamUserdata', 'Ubisoft', 'Sunshine', 'Roaming', 'StartAllBackOrbs', 'ClaudeDesktop')
# Roaming 안에서 게임 저장 · 작은 설정이라고 확인한 것만 자동으로 되돌린다
$RoamingRestore = @('3909', 'Boundless Dynamics, LLC', 'Elite Games Ltd, 2019', 'Kalypso Media', 'Timberline Studio',
    'GME', 'obs-studio', 'Mp3tag', 'SonoBus', 'Cakewalk', 'Virtual Desktop')

# 복사 한 건을 돌리고 결과를 돌려준다. robocopy 종료코드 8 이상은 실패가 있다는 뜻이다.
# 요약표 줄(숫자 6개)은 폴더 · 파일 순서이고 칸은 전체 복사 건너뜀 불일치 실패 추가 순서다.
function Invoke-Copy([string]$Source, [string]$Target, [string[]]$Options, [string]$LogFile) {
    $a = @($Source, $Target) + $Options + @("/UNILOG:$LogFile")
    & robocopy @a | Out-Null
    $code = $LASTEXITCODE
    $rows = @(Select-String -LiteralPath $LogFile -Pattern '^\s*\S+\s*:\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s*$' -ErrorAction SilentlyContinue)
    $result = [pscustomobject]@{ ExitCode = $code; Copied = 0; Failed = 0; Bad = ($code -ge 8) }
    if ($rows.Count -ge 2) {
        $d = @([regex]::Matches($rows[0].Line, '\d+') | ForEach-Object { [int64]$_.Value })
        $f = @([regex]::Matches($rows[1].Line, '\d+') | ForEach-Object { [int64]$_.Value })
        $result.Copied = $f[1]
        $result.Failed = $f[4] + $d[4]
    }
    return $result
}

function Write-CopyLine([string]$Name, [string]$Verb, $Result) {
    $color = if ($Result.Bad -or $Result.Failed) { 'Yellow' } else { 'Gray' }
    $note = if ($Result.Bad -and -not $Result.Failed) { "  (종료코드 $($Result.ExitCode))" } else { '' }
    Write-Host ("  {0,-18} {1} {2,6}  실패 {3,4}{4}" -f $Name, $Verb, $Result.Copied, $Result.Failed, $note) -ForegroundColor $color
}
