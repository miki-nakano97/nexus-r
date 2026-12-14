<#
  Deja el bot encendido siempre en este PC (o lo deshace).

  Activar:     powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1
  Estado:      ... scripts\arranque-automatico.ps1 -Estado
  Reiniciar:   ... scripts\arranque-automatico.ps1 -Reiniciar   (tras actualizar el código)
  Parar:       ... scripts\arranque-automatico.ps1 -Parar       (se queda parado hasta volver a activar)
  Desactivar:  ... scripts\arranque-automatico.ps1 -Quitar

  Crea una tarea programada de tu usuario (sin permisos de administrador) que lanza el vigía
  (scripts\mantener-encendido.ps1) sin ventana:
    - al iniciar sesión en Windows (si Windows no deja crear ese disparador sin ser administrador,
      se usa un acceso directo en tu carpeta de Inicio que lanza la tarea);
    - y cada 5 minutos, por si el vigía ha muerto. Si sigue vivo, Windows no lanza otro.
  El bot ya no depende de ninguna ventana ni de ningún programa abierto: solo de que el PC esté
  encendido y con tu sesión iniciada. Mientras el vigía vive, el PC no se suspende por inactividad.

  Este archivo se guarda en UTF-8 con BOM: Windows PowerShell 5.1 lo necesita para leer bien las tildes.
#>
param([switch]$Quitar, [switch]$Estado, [switch]$Reiniciar, [switch]$Parar)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$vigia = Join-Path $raiz 'scripts\mantener-encendido.ps1'
$tarea = 'Nexus-R bot de Discord'
$inicio = [Environment]::GetFolderPath('Startup')
$acceso = Join-Path $inicio 'Nexus-R bot de Discord.lnk'
$accesoViejo = Join-Path $inicio 'Bot LoL de Discord.lnk'
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

function Get-Tarea { Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue }

# Los procesos de este bot: el vigía de esta carpeta y todo lo que cuelga de él (cmd y node).
function Get-ProcesosDelBot {
  $todos = @(Get-CimInstance Win32_Process)
  $raices = @($todos | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -and $_.CommandLine.Contains($vigia) })
  $encontrados = New-Object System.Collections.ArrayList
  $cola = New-Object System.Collections.Queue
  foreach ($p in $raices) { $cola.Enqueue($p) }
  while ($cola.Count -gt 0) {
    $p = $cola.Dequeue()
    [void]$encontrados.Add($p)
    foreach ($hijo in @($todos | Where-Object { $_.ParentProcessId -eq $p.ProcessId -and $_.ProcessId -ne $p.ProcessId })) { $cola.Enqueue($hijo) }
  }
  return @($encontrados)
}
function Get-NodeDelBot { @(Get-ProcesosDelBot | Where-Object { $_.Name -eq 'node.exe' }) }

function Stop-Bot {
  $t = Get-Tarea
  if ($t -and $t.State -eq 'Running') { Stop-ScheduledTask -TaskName $tarea }
  # Primero el vigía (para que no reinicie nada) y luego lo que cuelgue de él.
  $procesos = @(Get-ProcesosDelBot)
  foreach ($p in @($procesos | Where-Object { $_.Name -eq 'powershell.exe' })) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($p in @($procesos | Where-Object { $_.Name -ne 'powershell.exe' })) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Show-Estado {
  $t = Get-Tarea
  if (-not $t) { Write-Host 'Tarea programada: no existe. El bot no arranca solo.' }
  else {
    $info = Get-ScheduledTaskInfo -TaskName $tarea
    $activada = if ($t.Settings.Enabled) { 'activada' } else { 'DESACTIVADA' }
    Write-Host ("Tarea programada: {0}, {1}. Disparadores: {2}." -f $activada, $t.State, $t.Triggers.Count)
    Write-Host ("  Último arranque: {0}   Próxima comprobación: {1}" -f $info.LastRunTime, $info.NextRunTime)
  }
  $atajo = if (Test-Path $acceso) { 'sí' } else { 'no' }
  Write-Host ("Acceso directo en Inicio: {0}" -f $atajo)
  $vigias = @(Get-ProcesosDelBot | Where-Object { $_.Name -eq 'powershell.exe' })
  $nodes = @(Get-NodeDelBot)
  Write-Host ("Vigía en marcha: {0}   Bot (node) en marcha: {1}" -f $vigias.Count, $nodes.Count)
  foreach ($n in $nodes) { Write-Host ("  node PID {0}, desde {1}" -f $n.ProcessId, $n.CreationDate) }
}

if ($Estado) { Show-Estado; exit 0 }

if ($Quitar) {
  Stop-Bot
  if (Get-Tarea) { Unregister-ScheduledTask -TaskName $tarea -Confirm:$false }
  foreach ($a in @($acceso, $accesoViejo)) { if (Test-Path $a) { Remove-Item $a -Force } }
  Write-Host 'Hecho: el bot está parado y ya no arrancará solo.'
  exit 0
}

if ($Parar) {
  if (Get-Tarea) { Disable-ScheduledTask -TaskName $tarea | Out-Null }
  Stop-Bot
  Write-Host 'Hecho: el bot está parado y no volverá a arrancar hasta que ejecutes este script sin parámetros.'
  exit 0
}

if ($Reiniciar) {
  $t = Get-Tarea
  if (-not $t) { Write-Host 'El bot no está configurado para estar siempre encendido. Ejecuta este script sin parámetros.'; exit 1 }
  if (-not $t.Settings.Enabled) { Enable-ScheduledTask -TaskName $tarea | Out-Null }
  $nodes = @(Get-NodeDelBot)
  if ($nodes.Count -gt 0) {
    # Al morir el bot, el vigía lo vuelve a arrancar a los 5 segundos con el código nuevo.
    foreach ($n in $nodes) { Stop-Process -Id $n.ProcessId -Force }
    Write-Host 'Bot reiniciándose: el vigía lo vuelve a arrancar en unos segundos.'
  } else {
    Start-ScheduledTask -TaskName $tarea
    Write-Host 'El bot no estaba en marcha: arrancado.'
  }
  exit 0
}

# --- Activar ---
if (-not (Test-Path $vigia)) { throw "No encuentro $vigia" }
$usuario = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$argumentos = '--headless "{0}" -NoProfile -ExecutionPolicy Bypass -File "{1}"' -f $powershell, $vigia
$accion = New-ScheduledTaskAction -Execute $conhost -Argument $argumentos -WorkingDirectory $raiz
# Cada 5 minutos, para siempre. Si el vigía sigue vivo, «IgnoreNew» hace que no se lance otro.
$cada5 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$alEntrar = New-ScheduledTaskTrigger -AtLogOn -User $usuario
# Sin límite de tiempo (por defecto Windows mata las tareas a las 72 horas), también con batería.
$ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId $usuario -LogonType Interactive -RunLevel Limited
$descripcion = 'Mantiene encendido Nexus-R, el bot de Discord: lo arranca al iniciar sesión y comprueba cada 5 minutos que sigue vivo.'

# Si había un vigía en una ventana (o el acceso directo antiguo), se sustituye por el de la tarea.
Stop-Bot
if (Test-Path $accesoViejo) { Remove-Item $accesoViejo -Force }

$conInicio = $true
try {
  Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger @($alEntrar, $cada5) -Settings $ajustes -Principal $principal -Description $descripcion -Force | Out-Null
} catch {
  # Windows no deja a un usuario normal crear el disparador «al iniciar sesión»: se suple con un acceso directo.
  $conInicio = $false
  Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger @($cada5) -Settings $ajustes -Principal $principal -Description $descripcion -Force | Out-Null
}
if ($conInicio) { if (Test-Path $acceso) { Remove-Item $acceso -Force } }
else {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($acceso)
  $link.TargetPath = $conhost
  $lanzar = '--headless "{0}" /run /tn "{1}"' -f (Join-Path $env:SystemRoot 'System32\schtasks.exe'), $tarea
  $link.Arguments = $lanzar
  $link.WorkingDirectory = $raiz
  $link.WindowStyle = 7
  $link.Description = 'Nexus-R: arranca el bot de Discord al iniciar sesión'
  $link.Save()
}
Start-ScheduledTask -TaskName $tarea

Write-Host 'Hecho: el bot queda siempre encendido en este PC.'
if ($conInicio) { Write-Host '  - Arranca solo al iniciar sesión en Windows.' }
else { Write-Host '  - Arranca solo al iniciar sesión en Windows (acceso directo en tu carpeta de Inicio).' }
Write-Host '  - Cada 5 minutos Windows comprueba que sigue vivo y, si no, lo arranca.'
Write-Host '  - Si el bot se cae, el vigía lo reinicia a los 5 segundos.'
Write-Host '  - Mientras esté encendido, el PC no se suspende por inactividad (la pantalla sí puede apagarse).'
Write-Host 'No depende de ninguna ventana. Solo se apaga si apagas el PC, lo suspendes a mano o cierras tu sesión.'
Write-Host 'Estado: este script con -Estado.  Reiniciar tras actualizar: -Reiniciar.  Deshacerlo: -Quitar.'
