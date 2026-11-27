@echo off
cd /d "%~dp0..\.."
title Diagnostico do painel do Taverneiro
node scripts/diagnostico-painel.js
pause
