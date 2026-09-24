@echo off
title Bot Start
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bot-control.ps1" -Action start
echo.
timeout /t 8
