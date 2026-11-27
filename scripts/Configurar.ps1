param([switch]$RepararPermissoes)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'TAVERNEIRO - COFRE PRIVADO E SQLITE' -ForegroundColor Yellow
Write-Host 'O token sera criptografado para este usuario do Windows. Nao o envie pelo chat.'
$privateNode = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $privateNode) { throw 'Instale Node.js 24 LTS ou superior e reabra esta janela.' }
$privateCheckArguments = @('scripts/verificar-dependencias.js')
if ($RepararPermissoes) { $privateCheckArguments += '--cofre' }
& $privateNode.Source @privateCheckArguments
$privateDependencyResult = $LASTEXITCODE
if ($privateDependencyResult -eq 1) {
    Write-Host 'Preparando a instalacao antes de configurar o cofre...' -ForegroundColor Yellow
    & (Join-Path $PSScriptRoot 'Instalar.ps1')
    & $privateNode.Source @privateCheckArguments
    if ($LASTEXITCODE -ne 0) { throw 'A instalacao ainda esta incompleta. Execute atalhos/instalacao/Instalar.cmd e confira a mensagem de erro antes de configurar.' }
} elseif ($privateDependencyResult -ne 0) { throw 'A verificacao inicial nao foi concluida. Confira a orientacao acima antes de continuar.' }
& node scripts/configurar-seguro.js --migrar
if ($LASTEXITCODE -ne 0) { throw 'A preparacao dos dados nao foi concluida. Confira a mensagem acima; os dados existentes devem ser preservados.' }
$privateStatus = (& node scripts/configurar-seguro.js --status | Out-String).Trim() | ConvertFrom-Json
$privateDataPath = [IO.Path]::GetFullPath($privateStatus.dataDir)
# Aplica somente uma DACL nova: nao copia secoes de auditoria/SACL do Windows.
$privateSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$privateAcl = [Security.AccessControl.DirectorySecurity]::new()
$privateAcl.SetAccessRuleProtection($true, $false)
$privateAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($privateSid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
[IO.Directory]::SetAccessControl($privateDataPath, $privateAcl)
if ($RepararPermissoes) { Write-Host 'Permissoes da pasta de dados corrigidas. Credenciais preservadas.' -ForegroundColor Green; return }
Write-Host 'Pressione Enter nos campos secretos para manter valores ja cadastrados.'
$privateBot = Read-Host 'Token do BOT (oculto)' -AsSecureString
$privateOauth = Read-Host 'Client Secret do OAuth2 (oculto; necessario para aplicativos confidenciais)' -AsSecureString
$privateMembers = Read-Host 'Server Members Intent esta habilitado no portal? S/N (Enter mantem a opcao atual)'
if ($privateMembers -and $privateMembers -notmatch '^[sSnN]$') { throw 'Responda S, N ou Enter para manter.' }
$privateBotPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($privateBot)
$privateOauthPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($privateOauth)
try {
    $privateConfig = @{
        token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($privateBotPtr)
        oauthSecret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($privateOauthPtr)
        members = $(if ($privateMembers) { $privateMembers -match '^[sS]' } else { [bool]$privateStatus.membersIntent })
    }
    $privateConfig | ConvertTo-Json -Compress | & node scripts/configurar-seguro.js
    if ($LASTEXITCODE -ne 0) { throw 'A configuracao nao foi concluida. Confira a mensagem anterior sem compartilhar credenciais.' }
    Write-Host 'Cofre configurado. No Portal do Discord, OAuth2 > Redirects, cadastre:' -ForegroundColor Green
    Write-Host 'http://127.0.0.1:8765/oauth/callback'
    Write-Host 'Abra atalhos/painel/Painel.cmd e entre com uma conta Administrador da Taverna.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($privateBotPtr)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($privateOauthPtr)
    $privateConfig = $null
    $privateBot.Dispose(); $privateOauth.Dispose()
}
