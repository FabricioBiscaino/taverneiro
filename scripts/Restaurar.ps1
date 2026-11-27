$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'Pare o bot e feche o painel antes de restaurar.'
$backupChosen = Read-Host 'Caminho completo do arquivo .sqlite de backup'
$restoreConfirm = Read-Host 'Restaurar este backup? A versao atual sera preservada. S/N'
if ($restoreConfirm -match '^[sS]$') { & node scripts/banco.js --restaurar $backupChosen }
