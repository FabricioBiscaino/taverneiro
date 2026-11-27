@echo off
cd /d "%~dp0..\.."
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0..\..\scripts\windows-background.ps1" -Acao Diagnostico
echo.
echo Copie o diagnostico acima. Nao envie o arquivo .env nem o token.
pause
