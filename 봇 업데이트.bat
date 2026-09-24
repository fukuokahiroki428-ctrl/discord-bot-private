@echo off
title Bot Update
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bot-control.ps1" -Action update
echo.
pause
