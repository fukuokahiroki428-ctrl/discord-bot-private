@echo off
title Bot Install
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bot-control.ps1" -Action install
echo.
pause
