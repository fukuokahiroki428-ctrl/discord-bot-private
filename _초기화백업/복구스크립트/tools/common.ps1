# 초기화 전후에 함께 쓰는 복사 목록: (이름, 지금 자리, 백업 안 자리, robocopy 추가 옵션)
$BackupRoot = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $BackupRoot '_복사기록'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$u = $env:USERPROFILE
$r = $env:APPDATA
$l = $env:LOCALAPPDATA

$CopyArgs = @('/E', '/XJ', '/R:0', '/W:0', '/MT:16', '/COPY:DAT', '/DCOPY:T', '/NP', '/NFL', '/NDL')
$NoIni = @('/XF', 'desktop.ini')
# AppData\Local 은 캐시가 대부분이라 게임 저장이 아닌 큰 것을 뺀다
$LocalSkip = @('/XD', 'StartAllBack', 'NVIDIA', 'NVIDIA Corporation', 'Temp', 'Packages', 'Programs',
    'Discord', 'DiscordPTB', 'DiscordCanary', 'DiscordDevelopment', 'Mozilla', 'AnthropicClaude', 'Claude',
    'Microsoft', 'SquirrelTemp', 'CrashDumps', 'Wand', 'Package Cache', 'curseforge-updater', 'EBWebView',
    'pip', 'PC Manager Store', 'Steam', 'ubisoft', 'Ubisoft Game Launcher', 'OpenBoxLab', 'D3DSCache', 'Comms',
    'ConnectedDevicesPlatform', 'PeerDistRepub', 'Publishers', 'VirtualStore', 'Hanishiki', 'HanishikiDev')

$Jobs = @(
    @('Desktop',       "$u\Desktop",                                '사용자폴더\Desktop',              $NoIni),
    @('Documents',     "$u\Documents",                              '사용자폴더\Documents',            $NoIni),
    @('Downloads',     "$u\Downloads",                              '사용자폴더\Downloads',            $NoIni),
    @('Pictures',      "$u\Pictures",                               '사용자폴더\Pictures',             $NoIni),
    @('Videos',        "$u\Videos",                                 '사용자폴더\Videos',               $NoIni),
    @('Music',         "$u\Music",                                  '사용자폴더\Music',                $NoIni),
    @('Favorites',     "$u\Favorites",                              '사용자폴더\Favorites',            $NoIni),
    @('SavedGames',    "$u\Saved Games",                            '사용자폴더\Saved Games',          $NoIni),
    @('Hanishiki',     "$r\Hanishiki",                              '비밀포함_깃헙금지\Hanishiki',     @()),
    @('Miyo',          "$r\Miyo",                                   '비밀포함_깃헙금지\Miyo',          @()),
    @('Firefox',       "$r\Mozilla\Firefox",                        '비밀포함_깃헙금지\Firefox',       @('/XD', 'cache2', 'startupCache')),
    @('claude',        "$u\.claude",                                '비밀포함_깃헙금지\dot-claude',    @('/XF', '.credentials.json')),
    @('PrismLauncher', "$r\PrismLauncher",                          '게임자료\PrismLauncher',          @('/XD', 'cache', 'logs')),
    @('curseforge',    "$u\curseforge",                             '게임자료\curseforge',             @()),
    @('LocalLow',      "$u\AppData\LocalLow",                       '게임자료\LocalLow',               @('/XD', 'NVIDIA')),
    @('LocalAppData',  $l,                                          '게임자료\AppData_Local',          $LocalSkip),
    @('SteamUserdata', 'C:\Program Files (x86)\Steam\userdata',     '게임자료\Steam_userdata',         @())
)
# Steam 은 깔기 전에 그 자리를 만들 수 없다. 클라우드로 대부분 돌아오고, 안 오면 손으로 옮긴다.
$NoRestore = @('SteamUserdata')

function Get-RobocopyFileLine([string]$LogFile) {
    # 언어에 상관없이 요약표의 파일 줄(숫자 6개)을 찾는다: 전체 복사 건너뜀 불일치 실패 추가
    $hit = Select-String -LiteralPath $LogFile -Pattern '^\s*\S+\s*:\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s*$' -ErrorAction SilentlyContinue | Select-Object -Skip 1 -First 1
    if (-not $hit) { return $null }
    $n = [regex]::Matches($hit.Line, '\d+') | ForEach-Object { [int64]$_.Value }
    return [pscustomobject]@{ Total = $n[0]; Copied = $n[1]; Skipped = $n[2]; Failed = $n[4] }
}
