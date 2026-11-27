@echo off
cd /d "%~dp0..\.."
title Taverneiro
if exist data\windows-background.json (
  powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0..\..\scripts\windows-background.ps1" -Acao Iniciar
  if errorlevel 1 pause
  exit /b
)
if not exist node_modules (
  echo Execute atalhos/instalacao/Instalar.cmd primeiro.
  pause
  exit /b 1
)
node src/index.js
pause
