@echo off
cd /d "%~dp0..\.."
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0..\..\scripts\windows-background.ps1" -Acao Iniciar
if errorlevel 1 pause
