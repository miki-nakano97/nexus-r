# Vuelve a una copia de seguridad de NEXUS-R (las hace scripts/copias.mjs).
# Uso: clic derecho > Ejecutar con PowerShell. Te ensena las copias (la 1 es la mas reciente).
#      O directamente: restaurar-copia.ps1 -Copia "D:\Copias\NEXUS\2026-11-30_210500"
# No borra nada: lo que tienes ahora se aparta como .wrangler\state.antes-de-restaurar-<fecha>
# (y .dev.vars.antes-de-restaurar-<fecha>), por si quieres volver atras.
# Bunker Diario no se restaura solo: su copia esta en la carpeta "bunker" de la copia.
param([string]$Copia, [string]$Raiz, [switch]$Si, [switch]$SinArrancar)
$ErrorActionPreference = 'Stop'
if (-not $Raiz) { $Raiz = Split-Path -Parent $PSScriptRoot }
$stateDir = Join-Path $Raiz '.sites-runtime'

function Get-BackupFolder {
  $settings = Join-Path $stateDir 'copias.json'
  try { $s = Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json; if ($s.carpeta) { return $s.carpeta } } catch { }
  return (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'NEXUS-copias\automaticas')
}
function Read-Meta([string]$path) {
  try { $m = Get-Content -LiteralPath (Join-Path $path 'copia.json') -Raw | ConvertFrom-Json; if ($m.app -eq 'NEXUS-R') { return $m } } catch { }
  return $null
}

if (-not $Copia) {
  $folder = Get-BackupFolder
  $list = @(Get-ChildItem -LiteralPath $folder -Directory -ErrorAction SilentlyContinue | Where-Object { Read-Meta $_.FullName } | Sort-Object Name -Descending)
  if ($list.Count -eq 0) { Write-Output ('No hay copias en ' + $folder); exit 1 }
  Write-Output ('Copias en ' + $folder + ':')
  for ($i = 0; $i -lt $list.Count; $i++) {
    $m = Read-Meta $list[$i].FullName
    Write-Output ('  ' + ($i + 1) + '. ' + $list[$i].Name + '  (' + [math]::Round($m.bytes / 1MB, 1) + ' MB, ' + $m.reason + ')')
  }
  $answer = Read-Host 'Numero de la copia a restaurar (Intro = 1, la mas reciente)'
  if (-not $answer) { $answer = '1' }
  $n = 0
  if (-not [int]::TryParse($answer, [ref]$n) -or $n -lt 1 -or $n -gt $list.Count) { Write-Output 'Numero no valido. No se ha cambiado nada.'; exit 1 }
  $Copia = $list[$n - 1].FullName
}

$meta = Read-Meta $Copia
if (-not $meta -or -not (Test-Path -LiteralPath (Join-Path $Copia 'state'))) { Write-Output ('Eso no es una copia de NEXUS-R: ' + $Copia); exit 1 }
Write-Output ('Copia del ' + $meta.created + ' (' + [math]::Round($meta.bytes / 1MB, 1) + ' MB).')
if (-not $Si) {
  $ok = Read-Host 'Tu NEXUS volvera a como estaba entonces (lo de ahora se guarda aparte). Escribe SI para seguir'
  if ($ok -ne 'SI') { Write-Output 'Cancelado. No se ha cambiado nada.'; exit 0 }
}

# Parar NEXUS si esta abierto (solo el servidor que arranco el lanzador).
$pidFile = Join-Path $stateDir 'server.pid'
if (Test-Path -LiteralPath $pidFile) {
  $serverPid = 0
  try { $serverPid = [int](Get-Content -LiteralPath $pidFile -Raw).Trim() } catch { }
  if ($serverPid) {
    $proc = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $serverPid) -ErrorAction SilentlyContinue
    if ($proc -and $proc.Name -ieq 'node.exe' -and $proc.CommandLine -like '*run-framework.mjs*') {
      Write-Output 'Cerrando NEXUS...'
      Stop-Process -Id $serverPid -Force
      Start-Sleep -Seconds 2
    }
  }
}
$socket = New-Object System.Net.Sockets.TcpClient
$busy = $false
try { $socket.Connect('127.0.0.1', 5173); $busy = $true } catch { } finally { $socket.Dispose() }
if ($busy -and -not $SinArrancar) { Write-Output 'NEXUS sigue abierto en el puerto 5173. Cierralo y vuelve a ejecutar este script. No se ha cambiado nada.'; exit 1 }

$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$wrangler = Join-Path $Raiz '.wrangler'
$state = Join-Path $wrangler 'state'
New-Item -ItemType Directory -Force -Path $wrangler | Out-Null
if (Test-Path -LiteralPath $state) {
  $aside = Join-Path $wrangler ('state.antes-de-restaurar-' + $stamp)
  Move-Item -LiteralPath $state -Destination $aside
  Write-Output ('Tus datos de ahora quedan en ' + $aside)
}
Copy-Item -LiteralPath (Join-Path $Copia 'state') -Destination $state -Recurse
$vars = Join-Path $Raiz '.dev.vars'
$copyVars = Join-Path $Copia '.dev.vars'
if (Test-Path -LiteralPath $copyVars) {
  if (Test-Path -LiteralPath $vars) { Move-Item -LiteralPath $vars -Destination ($vars + '.antes-de-restaurar-' + $stamp) }
  Copy-Item -LiteralPath $copyVars -Destination $vars
}
Write-Output 'Copia restaurada.'
if (Test-Path -LiteralPath (Join-Path $Copia 'bunker')) {
  Write-Output ('La copia tambien tiene los datos de Bunker Diario (' + (Join-Path $Copia 'bunker') + '). No se tocan: si los necesitas, cierra Bunker Diario y copialos a mano en ' + (Join-Path $env:LOCALAPPDATA 'BunkerDiario') + '.')
}
if (-not $SinArrancar) { & (Join-Path $PSScriptRoot 'abrir-nexus.ps1') }
