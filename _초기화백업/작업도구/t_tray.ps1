# 알림 영역 시험 — 개발 앱(HanishikiDev, 데이터 사본)으로: 닫기 → 숨김, 두 번째 실행 → 다시 보임, WM_CLOSE → 숨김, 끝내기(Ctrl+Q) → 끝.
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public class W {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
'@
$exe = 'D:\Predormition-src\windows\build_dev\HanishikiDev.exe'
$title = 'HanishikiDev — 上野'
function state([string]$what) {
  $h = [W]::FindWindowW([NullString]::Value, $title)
  $p = Get-Process HanishikiDev -ErrorAction SilentlyContinue
  "{0,-34} 프로세스={1} 창찾음={2} 보임={3}" -f $what, [bool]$p, ($h -ne [IntPtr]::Zero), $(if ($h -ne [IntPtr]::Zero) { [W]::IsWindowVisible($h) } else { '-' })
}
$env:QTWEBENGINE_REMOTE_DEBUGGING = '9334'
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe); Start-Sleep -Seconds 18
state '1) 켬'
$py = 'D:\새 폴더 (2)\Predormition\python_env\python.exe'; $ev = 'C:\Users\Admin\AppData\Local\Temp\claude\D--------2-\f8ffc228-19d9-4b79-92c2-30d7753a5e49\scratchpad\win_eval.py'
$env:PYTHONIOENCODING = 'utf-8'
& $py $ev "backend.winClose(); 'closed'" | Out-Null; Start-Sleep -Seconds 2
state '2) 창 닫기 단추(winClose)'
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe); Start-Sleep -Seconds 4
state '3) exe 다시 실행'
$h = [W]::FindWindowW([NullString]::Value, $title); [W]::PostMessageW($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; Start-Sleep -Seconds 2
state '4) WM_CLOSE(작업 표시줄 닫기)'
# 끝내기 — Ctrl+Q 는 창이 보여야 받으니 다시 띄우고 보낸다(감시는 사본에서 꺼져 있어 묻지 않는다)
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe); Start-Sleep -Seconds 4
$h = [W]::FindWindowW([NullString]::Value, $title); [W]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 600
Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^q'); Start-Sleep -Seconds 4
state '5) Ctrl+Q(끝내기)'
Remove-Item Env:QTWEBENGINE_REMOTE_DEBUGGING -ErrorAction SilentlyContinue
