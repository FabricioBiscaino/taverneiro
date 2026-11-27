@echo off
cd /d "%~dp0..\.."
title Painel do Taverneiro
start "" http://127.0.0.1:8765
node scripts/painel.js
pause
