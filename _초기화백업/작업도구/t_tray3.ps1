# 알림 영역 시험 3 — 화면 닫기 단추(winClose) → 숨김 · 다시 띄움 · 맨 앞 확인 뒤 Ctrl+Q → 끝
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W3 {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
'@
$exe = 'D:\Predormition-src\windows\build_dev\HanishikiDev.exe'
$title = 'HanishikiDev — 上野'
function hwnd { [W3]::FindWindowW([NullString]::Value, $title) }
function state([string]$what) {
  $h = hwnd; $p = Get-Process HanishikiDev -ErrorAction SilentlyContinue
  "{0,-30} 프로세스={1} 보임={2}" -f $what, [bool]$p, $(if ($h -ne [IntPtr]::Zero) { [W3]::IsWindowVisible($h) } else { '-' })
}
$py = 'D:\새 폴더 (2)\Predormition\python_env\python.exe'
$ev = 'C:\Users\Admin\AppData\Local\Temp\claude\D--------2-\f8ffc228-19d9-4b79-92c2-30d7753a5e49\scratchpad\win_eval.py'
$env:PYTHONIOENCODING = 'utf-8'
state '0) 지금'
$r = & $py $ev "backend.winClose(); 'closed'" 2>&1 | Select-Object -Last 1
"   winClose: $r"; Start-Sleep -Seconds 2
state '1) 화면 닫기 단추(winClose)'
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe); Start-Sleep -Seconds 4
state '2) exe 다시 실행'
# 맨 앞으로 — Alt 를 한 번 눌렀다 떼면 SetForegroundWindow 가 허락된다
[W3]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W3]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
for ($i = 0; $i -lt 8 -and [W3]::GetForegroundWindow() -ne (hwnd); $i++) { [W3]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W3]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); [W3]::SetForegroundWindow((hwnd)) | Out-Null; Start-Sleep -Milliseconds 500 }
"   맨 앞이 앱 창인가: " + ([W3]::GetForegroundWindow() -eq (hwnd))
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('^q'); Start-Sleep -Seconds 5
state '3) Ctrl+Q(끝내기)'
