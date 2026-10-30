# 알림 영역 시험 2 — 떠 있는 개발 앱으로: 화면의 닫기 단추(winClose) → 숨김, 다시 띄우고 Ctrl+Q → 끝.
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W2 {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
}
'@
$exe = 'D:\Predormition-src\windows\build_dev\HanishikiDev.exe'
$title = 'HanishikiDev — 上野'
function state([string]$what) {
  $h = [W2]::FindWindowW([NullString]::Value, $title)
  $p = Get-Process HanishikiDev -ErrorAction SilentlyContinue
  "{0,-30} 프로세스={1} 보임={2}" -f $what, [bool]$p, $(if ($h -ne [IntPtr]::Zero) { [W2]::IsWindowVisible($h) } else { '-' })
}
$py = 'D:\새 폴더 (2)\Predormition\python_env\python.exe'
$ev = 'C:\Users\Admin\AppData\Local\Temp\claude\D--------2-\f8ffc228-19d9-4b79-92c2-30d7753a5e49\scratchpad\win_eval.py'
$env:PYTHONIOENCODING = 'utf-8'
state '0) 지금'
$r = & $py $ev "backend.winClose(); 'closed'" 2>&1 | Select-Object -Last 1
"   winClose 호출: $r"; Start-Sleep -Seconds 2
state '1) 화면 닫기 단추(winClose)'
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe); Start-Sleep -Seconds 4
state '2) exe 다시 실행'
$p = Get-Process HanishikiDev
Add-Type -AssemblyName Microsoft.VisualBasic, System.Windows.Forms
[Microsoft.VisualBasic.Interaction]::AppActivate($p.Id); Start-Sleep -Milliseconds 800
[System.Windows.Forms.SendKeys]::SendWait('^q'); Start-Sleep -Seconds 5
state '3) Ctrl+Q(끝내기)'
