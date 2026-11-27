$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'Instalando as dependencias do Taverneiro...'
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCommand) { throw 'Instale Node.js 24 LTS ou superior e reabra o instalador.' }
# --version evita o problema de aspas em argumentos nativos do Windows PowerShell 5.1.
$nodeVersionOutput = (& $nodeCommand.Source --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $nodeVersionOutput -notmatch '^v(?<major>\d+)\.(?<minor>\d+)\.\d+') { throw 'Nao foi possivel verificar a versao do Node.js.' }
$nodeMajor = [int]$Matches.major
$nodeMinor = [int]$Matches.minor
if ($nodeMajor -lt 24) { throw 'Esta versao com SQLite requer Node.js 24 LTS ou superior.' }
Write-Host ('Node.js ' + $nodeVersionOutput + ' compativel.') -ForegroundColor Green
& npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel instalar as dependencias de Node.js.' }
& node node_modules/ffmpeg-static/install.js
if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel instalar o FFmpeg.' }
if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) { & python -m venv .venv }
if ($LASTEXITCODE -ne 0) { throw 'Instale Python 3.10 ou superior para tocar musicas do YouTube.' }
& '.\.venv\Scripts\python.exe' -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel instalar o yt-dlp.' }
& node scripts/diagnostico.js
if ($LASTEXITCODE -ne 0) { throw 'O diagnostico encontrou um problema. Confira as mensagens acima.' }
Write-Host 'Instalacao concluida. Use atalhos/instalacao/Configurar.cmd e depois atalhos/execucao/Iniciar.cmd.' -ForegroundColor Green
