@echo off
cd /d "%~dp0..\.."
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0..\..\scripts\windows-background.ps1" -Acao Instalar
if errorlevel 1 goto falha
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0..\..\scripts\windows-background.ps1" -Acao Iniciar
if errorlevel 1 goto falha
exit /b 0
:falha
echo Nao foi possivel ativar. Confira a mensagem acima.
pause
exit /b 1
