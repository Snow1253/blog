@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\blog-helper.ps1" open
if errorlevel 1 pause
