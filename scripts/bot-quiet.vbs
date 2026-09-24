' Starts the bot without ever creating a console window.
'
' Why this file exists:
'   Task Scheduler runs the bot every few minutes to check it is alive.
'   Calling powershell.exe directly makes a console window flash on screen
'   each time, even with -WindowStyle Hidden, because the console is created
'   before that switch is applied. WScript.Shell.Run with mode 0 never
'   creates one at all.
'
' This file deliberately contains no non-ASCII text. The workspace path has
' Korean characters in it, and .vbs files are read with the system codepage,
' so a hardcoded path here would break. The path is derived at runtime instead.

Option Explicit

Dim fso, sh, scriptDir, target, cmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
target = scriptDir & "\bot-control.ps1"

If Not fso.FileExists(target) Then
    WScript.Quit 1
End If

cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File """ & target & """ -Action start"

' 0 = hide the window, False = do not wait for it to finish
sh.Run cmd, 0, False
