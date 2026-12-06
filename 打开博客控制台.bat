@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\blog-helper.ps1" -Action open
if errorlevel 1 pause
