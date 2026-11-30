# Activa (o con -Desactivar, quita) el acceso a NEXUS-R desde el movil a traves de Tailscale.
# - Regla del cortafuegos "NEXUS-R movil (Tailscale)": solo node.exe, TCP 5173 y solo desde
#   100.64.0.0/10 (direcciones de Tailscale). Es lo unico que pide permiso de administrador.
# - Marca .sites-runtime\movil-activo: el lanzador arranca NEXUS en 0.0.0.0 en lugar de 127.0.0.1.
#   Aunque escuche en todas las interfaces, build/mobile-access.ts rechaza lo que no sea este PC
#   o un movil emparejado por Tailscale.
# - Reinicia NEXUS para aplicar el cambio. -Desactivar tambien olvida los moviles emparejados.
param([switch]$Desactivar, [switch]$Elevado)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $projectRoot '.sites-runtime'
$marker = Join-Path $stateDir 'movil-activo'
$ruleName = 'NEXUS-R movil (Tailscale)'
$runtimeRoot = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.cache\codex-runtimes\codex-primary-runtime\dependencies'
$nodeExe = Join-Path $runtimeRoot 'node\bin\node.exe'
if (-not (Test-Path -LiteralPath $nodeExe)) {
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) { $nodeExe = $nodeCommand.Source } else { throw 'No se encuentra Node.js.' }
}

if ($Elevado) {
  # Parte con permisos de administrador: solo la regla del cortafuegos.
  Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  if (-not $Desactivar) {
    New-NetFirewallRule -DisplayName $ruleName -Description 'NEXUS-R desde el movil, solo por Tailscale (scripts\activar-movil.ps1)' -Direction Inbound -Action Allow -Program $nodeExe -Protocol TCP -LocalPort 5173 -RemoteAddress '100.64.0.0/10' -Profile Any | Out-Null
  }
  exit 0
}

function Get-TailscaleAddress {
  $addresses = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
    $parts = $_.IPAddress.Split('.'); [int]$parts[0] -eq 100 -and [int]$parts[1] -ge 64 -and [int]$parts[1] -le 127
  })
  if ($addresses.Count -gt 0) { return $addresses[0].IPAddress }
  return $null
}

function Stop-Nexus {
  $pidFile = Join-Path $stateDir 'server.pid'
  if (-not (Test-Path -LiteralPath $pidFile)) { return }
  $serverPid = 0
  try { $serverPid = [int](Get-Content -LiteralPath $pidFile -Raw).Trim() } catch { return }
  $process = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $serverPid) -ErrorAction SilentlyContinue
  if ($process -and $process.Name -ieq 'node.exe' -and $process.CommandLine -like '*run-framework.mjs*') {
    Write-Output 'Parando NEXUS-R para reiniciarlo...'
    Stop-Process -Id $serverPid -Force
    for ($i = 0; $i -lt 20; $i++) {
      $socket = New-Object System.Net.Sockets.TcpClient
      try { $socket.Connect('127.0.0.1', 5173); Start-Sleep -Milliseconds 500 } catch { break } finally { $socket.Dispose() }
    }
  }
}

Write-Output ''
if ($Desactivar) { Write-Output 'Desactivando el acceso movil de NEXUS-R...' } else { Write-Output 'Activando el acceso movil de NEXUS-R por Tailscale...' }

$arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Elevado'
if ($Desactivar) { $arguments += ' -Desactivar' }
Write-Output 'Windows pedira permiso de administrador para cambiar la regla del cortafuegos.'
try { $elevated = Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -Verb RunAs -Wait -PassThru }
catch { throw 'Sin permiso de administrador no se puede cambiar el cortafuegos. No se ha cambiado nada.' }
if ($elevated.ExitCode -ne 0) { throw 'No se pudo cambiar la regla del cortafuegos. No se ha cambiado nada mas.' }

New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
if ($Desactivar) {
  Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $stateDir 'movil.json') -Force -ErrorAction SilentlyContinue
  Write-Output 'Regla del cortafuegos quitada y moviles emparejados olvidados.'
} else {
  Set-Content -LiteralPath $marker -Value ('Activado el ' + (Get-Date -Format s))
  Write-Output ('Regla "' + $ruleName + '" creada: solo node.exe, puerto 5173 y solo desde Tailscale.')
  # Si Windows guardo antes un "Bloquear" para Node.js (al cancelar su aviso), ese bloqueo manda.
  $blocks = @(Get-NetFirewallApplicationFilter -Program $nodeExe -ErrorAction SilentlyContinue | Get-NetFirewallRule -ErrorAction SilentlyContinue | Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Block' -and $_.Enabled -eq 'True' })
  if ($blocks.Count -gt 0) {
    Write-Output ''
    Write-Output 'AVISO: el cortafuegos tiene reglas que BLOQUEAN a Node.js y mandan sobre la nueva:'
    $blocks | ForEach-Object { Write-Output ('  - ' + $_.DisplayName) }
    Write-Output 'Si el movil no conecta, desactivalas en "Windows Defender Firewall con seguridad avanzada" > Reglas de entrada.'
  }
}

Stop-Nexus
& (Join-Path $PSScriptRoot 'abrir-nexus.ps1') -NoBrowser

$ip = Get-TailscaleAddress
Write-Output ''
if ($Desactivar) {
  Write-Output 'Listo. NEXUS-R vuelve a escuchar solo en este PC.'
} elseif ($ip) {
  Write-Output ('Listo. En el movil (con Tailscale conectado), NEXUS-R estara en http://' + $ip + ':5173')
  Write-Output 'Para emparejarlo: NEXUS en el PC > Conexiones > Movil > Emparejar un movil.'
} else {
  Write-Output 'Listo, pero Tailscale no esta conectado en este PC. Abre Tailscale, inicia sesion y'
  Write-Output 'despues empareja el movil desde NEXUS > Conexiones > Movil.'
}
