param([ValidateSet('Proteger','Desproteger')][string]$Modo)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Security
    $encoded = [Console]::In.ReadToEnd().Trim()
    $inputBytes = [Convert]::FromBase64String($encoded)
    $entropy = [Text.Encoding]::UTF8.GetBytes('GuardiaoDaTaverna:cofre:v1')
    if ($Modo -eq 'Proteger') { $outputBytes = [Security.Cryptography.ProtectedData]::Protect($inputBytes, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser) }
    else { $outputBytes = [Security.Cryptography.ProtectedData]::Unprotect($inputBytes, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser) }
    [Console]::Out.Write([Convert]::ToBase64String($outputBytes))
    [Array]::Clear($inputBytes, 0, $inputBytes.Length)
    [Array]::Clear($outputBytes, 0, $outputBytes.Length)
} catch { [Console]::Error.WriteLine('Nao foi possivel acessar o cofre para este usuario do Windows.'); exit 1 }
