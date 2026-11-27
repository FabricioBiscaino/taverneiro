param([ValidateSet('Instalar', 'Iniciar', 'Parar', 'Status', 'Remover', 'Diagnostico')][string]$Acao = 'Status')
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskName = 'GuardiaoDaTaverna'
$dataPath = Join-Path $projectRoot 'data'
$runtimePath = Join-Path $projectRoot 'runtime.json'
if (Test-Path -LiteralPath $runtimePath) {
    $runtimeConfig = Get-Content -LiteralPath $runtimePath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($runtimeConfig.dataDir) {
        $runtimeDataLocation = if ([IO.Path]::IsPathRooted($runtimeConfig.dataDir)) { $runtimeConfig.dataDir } else { Join-Path $projectRoot $runtimeConfig.dataDir }
        $dataPath = [IO.Path]::GetFullPath($runtimeDataLocation)
    }
}
$statusPath = Join-Path $dataPath 'background-status.json'
$stopPath = Join-Path $dataPath 'background-stop'
$markerPath = Join-Path $dataPath 'windows-background.json'
$launcher = Join-Path $PSScriptRoot 'segundo-plano.vbs'
$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name

function Get-BackgroundStatus {
    if (-not (Test-Path -LiteralPath $statusPath)) { return $null }
    try { return Get-Content -LiteralPath $statusPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { return $null }
}
function Test-Supervisor($state) {
    if (-not $state -or -not $state.supervisorPid) { return $false }
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$($state.supervisorPid)"
    $expectedScript = Join-Path $PSScriptRoot 'segundo-plano.js'
    return $processInfo -and $processInfo.Name -eq 'node.exe' -and $processInfo.CommandLine.Contains($expectedScript)
}
function Get-OwnTask {
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($task -and -not ($task.Actions.Arguments.Contains($launcher))) {
        throw 'Ja existe uma tarefa com esse nome ligada a outra pasta. Remova a instalacao antiga antes de migrar.'
    }
    return $task
}
function Show-BackgroundDiagnostic {
    Write-Output '=== DIAGNOSTICO DO SEGUNDO PLANO ==='
    Write-Output ('Pasta: ' + $projectRoot)
    Write-Output ('Node.js: ' + (& $nodePath --version))
    Write-Output ('PowerShell: ' + $PSVersionTable.PSVersion.ToString())
    $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    Write-Output ('Diagnostico executado como administrador: ' + $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))
    Write-Output ('Banco SQLite presente: ' + (Test-Path -LiteralPath (Join-Path $dataPath 'taverna.sqlite')) + ' (credenciais nao exibidas)')
    Write-Output ('Dependencias do Discord presentes: ' + (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\discord.js')))
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($task) {
        $taskInfo = Get-ScheduledTaskInfo -TaskName $taskName
        $result = [long]$taskInfo.LastTaskResult
        Write-Output ('Tarefa: ' + $task.State.ToString())
        Write-Output ('Conta da tarefa: ' + $task.Principal.UserId)
        Write-Output ('Nivel da tarefa: ' + $task.Principal.RunLevel.ToString())
        Write-Output ('Tarefa aponta para esta pasta: ' + $task.Actions.Arguments.Contains($launcher))
        Write-Output ('Ultima tentativa: ' + $taskInfo.LastRunTime.ToString('o'))
        Write-Output ('Resultado do Agendador: ' + $result + ' (0x' + $result.ToString('X8') + ')')
        switch ($result) {
            0 { Write-Output 'O Agendador terminou sem erro informado. Isso sozinho nao confirma conexao do bot.' }
            267009 { Write-Output 'O Agendador informa que a tarefa esta em execucao.' }
            267011 { Write-Output 'A tarefa ainda nao foi executada.' }
            2147942402 { Write-Output 'O Agendador nao encontrou um arquivo necessario.' }
            2147942405 { Write-Output 'O Agendador encontrou acesso negado.' }
            2147942667 { Write-Output 'O diretorio de trabalho da tarefa e invalido.' }
        }
    } else { Write-Output 'A tarefa de inicio automatico nao foi encontrada.' }
    $state = Get-BackgroundStatus
    if ($state) {
        Write-Output ('Supervisor desta instalacao ativo: ' + [bool](Test-Supervisor $state))
        Write-Output ('Estado informado: ' + $state.mensagem)
        Write-Output ('Ultima atualizacao: ' + $state.atualizadoEm)
    } else { Write-Output 'O supervisor ainda nao gravou um estado valido.' }
    foreach ($name in @('background.pid', 'bot.pid')) {
        $pidPath = Join-Path $dataPath $name
        if (Test-Path -LiteralPath $pidPath) {
            $lockValue = (Get-Content -LiteralPath $pidPath -Raw -Encoding UTF8).Trim()
            if ($lockValue -match '^\d+$') {
                $lockProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$lockValue"
                $belongsToProject = $lockProcess -and $lockProcess.Name -eq 'node.exe' -and $lockProcess.CommandLine -and $lockProcess.CommandLine.Contains($projectRoot)
                Write-Output ($name + ': processo existe=' + [bool]$lockProcess + '; pertence a esta pasta=' + [bool]$belongsToProject)
            } else { Write-Output ($name + ': arquivo de controle invalido.') }
        }
    }
    $probePath = Join-Path $dataPath ('.diagnostico-' + [guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::WriteAllText($probePath, 'teste de gravacao')
        Remove-Item -LiteralPath $probePath
        Write-Output 'Gravacao na pasta data pelo usuario deste diagnostico: OK'
    } catch { Write-Output 'Gravacao na pasta data pelo usuario deste diagnostico: FALHOU (permissoes ou pasta ausente).' }
    $vbsProbe = Join-Path $PSScriptRoot 'diagnostico-vbs.vbs'
    Write-Output '--- Teste do Windows Script Host / VBScript ---'
    if (Test-Path -LiteralPath $vbsProbe) {
        $savedErrorPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $hostResult = & (Join-Path $env:WINDIR 'System32\cscript.exe') //Nologo $vbsProbe 2>&1
            $hostExitCode = $LASTEXITCODE
        } finally { $ErrorActionPreference = $savedErrorPreference }
        Write-Output ('Resultado do teste: ' + $hostExitCode)
        $hostResult | ForEach-Object { Write-Output $_.ToString() }
    } else { Write-Output 'Arquivo de teste ausente; extraia o pacote de correcao completo.' }
    $logPath = Join-Path $dataPath 'background.log'
    Write-Output '--- Ultimas mensagens do bot (sem ler o .env) ---'
    if (Test-Path -LiteralPath $logPath) {
        Get-Content -LiteralPath $logPath -Tail 20 -Encoding UTF8 | ForEach-Object {
            $safeLine = $_ -replace '(?i)(DISCORD_TOKEN\s*[=:]\s*|Authorization\s*[=:]\s*(?:Bot\s+)?)[^\s]+', '$1[token oculto]'
            $safeLine = $safeLine -replace '[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{20,}', '[token oculto]'
            Write-Output $safeLine
        }
    } else { Write-Output 'O arquivo background.log nao existe. A falha pode ter ocorrido antes de o bot iniciar.' }
    Write-Output '=== FIM DO DIAGNOSTICO ==='
}
function Stop-Background {
    $state = Get-BackgroundStatus
    if (Test-Supervisor $state) {
        [IO.File]::WriteAllText($stopPath, 'parar')
        $deadline = (Get-Date).AddSeconds(16)
        do { Start-Sleep -Milliseconds 300; $state = Get-BackgroundStatus } while ((Test-Supervisor $state) -and (Get-Date) -lt $deadline)
        if (Test-Supervisor $state) { throw 'O bot ainda esta encerrando. Confira o log antes de iniciar outra instancia.' }
    }
    $task = Get-OwnTask
    if ($task -and $task.State -eq 'Running') { Stop-ScheduledTask -TaskName $taskName }
    Write-Output 'Taverneiro parado. O inicio automatico continua configurado para o proximo login.'
}
switch ($Acao) {
    'Instalar' {
        if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\discord.js'))) { throw 'Execute atalhos/instalacao/Instalar.cmd primeiro.' }
        if (-not (Test-Path -LiteralPath (Join-Path $dataPath 'taverna.sqlite'))) { throw 'Execute atalhos/instalacao/Configurar.cmd para preparar o banco e o cofre primeiro.' }
        $null = Get-OwnTask
        $taskArgs = '//B //Nologo "' + $launcher + '" "' + $nodePath + '" "' + $projectRoot + '"'
        $action = New-ScheduledTaskAction -Execute (Join-Path $env:WINDIR 'System32\wscript.exe') -Argument $taskArgs -WorkingDirectory $projectRoot
        $trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity
        $principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
        $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
        Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Taverneiro: bot do Discord em segundo plano. Inicia ao entrar no Windows; sem painel e sem janela.' -Force | Out-Null
        New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
        @{ tarefa = $taskName; pasta = $projectRoot; instaladoEm = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $markerPath -Encoding UTF8
        Write-Output 'Inicio automatico instalado para este usuario, sem senha e sem privilegios de administrador.'
    }
    'Iniciar' {
        $task = Get-OwnTask
        if (-not $task) { throw 'Execute atalhos/execucao/Ativar segundo plano.cmd primeiro.' }
        $state = Get-BackgroundStatus
        if (Test-Supervisor $state) { Write-Output $state.mensagem; break }
        $botPidFile = Join-Path $dataPath 'bot.pid'
        if (Test-Path -LiteralPath $botPidFile) {
            $currentBotPid = (Get-Content -LiteralPath $botPidFile -Raw).Trim()
            if ($currentBotPid -match '^\d+$' -and (Get-Process -Id $currentBotPid -ErrorAction SilentlyContinue)) { throw 'O bot ainda esta ativo no painel ou terminal. Pare essa instancia antes de iniciar em segundo plano.' }
        }
        Enable-ScheduledTask -TaskName $taskName | Out-Null
        Start-ScheduledTask -TaskName $taskName
        Write-Output 'Aguardando a confirmacao do bot em segundo plano...'
        $startDeadline = (Get-Date).AddSeconds(12)
        do {
            Start-Sleep -Milliseconds 500
            $state = Get-BackgroundStatus
            if ((Test-Supervisor $state) -and $state.online) { break }
        } while ((Get-Date) -lt $startDeadline)
        if ((Test-Supervisor $state) -and $state.online) { Write-Output 'Taverneiro online em segundo plano. Pode fechar esta janela.' }
        elseif (Test-Supervisor $state) { Write-Output ('Supervisor ativo: ' + $state.mensagem); Write-Output 'A conexao ainda nao foi confirmada. Execute atalhos/diagnostico/Diagnosticar segundo plano.cmd para conferir o motivo.' }
        else { Show-BackgroundDiagnostic; throw 'O processo do bot nao iniciou. O diagnostico acima mostra o resultado do Windows.' }
    }
    'Parar' { Stop-Background }
    'Remover' {
        Stop-Background
        $task = Get-OwnTask
        if ($task) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false }
        if (Test-Path -LiteralPath $markerPath) { Remove-Item -LiteralPath $markerPath }
        Write-Output 'Inicio automatico removido. Arquivos, token e configuracoes foram preservados.'
    }
    'Status' {
        $task = Get-OwnTask
        $state = Get-BackgroundStatus
        if ((Test-Supervisor $state) -and $state.botPid -and (Get-Process -Id $state.botPid -ErrorAction SilentlyContinue)) {
            Write-Output $state.mensagem
            Write-Output ('Reinicios nesta sessao: ' + $state.reinicios)
        } else { Write-Output 'Taverneiro parado.' }
        Write-Output ('Inicio automatico no login: ' + $(if ($task -and $task.State -ne 'Disabled') { 'ativado' } else { 'desativado' }))
        Write-Output ('Log: ' + (Join-Path $dataPath 'background.log'))
        if (-not (Test-Supervisor $state)) { Write-Output 'Para descobrir o motivo, execute atalhos/diagnostico/Diagnosticar segundo plano.cmd.' }
    }
    'Diagnostico' { Show-BackgroundDiagnostic }
}
