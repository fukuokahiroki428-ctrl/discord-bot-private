@echo off
title Bot Stop
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bot-control.ps1" -Action stop
echo.
timeout /t 5
