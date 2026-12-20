param(
  [string]$Destino = '',        # carpeta del programa; por defecto %USERPROFILE%\Documents\NEXUS-R-programa (fuera de OneDrive)
  [int]$Port = 5173,
  [switch]$SinBloqueo,          # el programa se instala, pero el navegador de este PC puede seguir abriendo NEXUS
  [switch]$SinAccesoDirecto,    # no toca el acceso directo del escritorio
  [switch]$Prueba,              # solo compila en -Destino: no toca el bloqueo, el acceso directo ni el registro del programa
  [switch]$SiempreEncendido,    # además crea la tarea de Windows que arranca NEXUS al iniciar sesión y lo vuelve a levantar si se cierra solo
  [switch]$SinSiempreEncendido, # solo quita esa tarea: NEXUS vuelve a encenderse cuando lo abras tú
  [switch]$Quitar               # vuelve a NEXUS en el navegador: quita el bloqueo, el programa y restaura el acceso directo
)
# NEXUS-R como programa (14/12/2026): compila programa\NexusR.cs con el compilador de C# que trae Windows
# (el mismo que usa Bunker Diario) y lo deja en una carpeta fuera de OneDrive, con los tres archivos de
# WebView2 de Microsoft (programa\webview2). Desde entonces NEXUS se abre con NEXUS-R.exe, en su ventana,
# y con el bloqueo puesto ningún navegador de este PC puede entrar. No necesita permisos de administrador.
# Los datos (.wrangler\state y .dev.vars) no se tocan.
#
# Siempre encendido (14/12/2026, «arranca para siempre nexus»): -SiempreEncendido crea la tarea de Windows
# «NEXUS-R siempre encendido», del propio usuario y sin permisos de administrador. Al iniciar sesión y cada
# 5 minutos lanza NEXUS-R.exe --bandeja: si ya está encendido no hace nada; si no, arranca NEXUS con su icono
# junto al reloj, sin ventana. «Salir» lo apaga hasta que se abra a mano o se inicie sesión otra vez.
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $projectRoot '.sites-runtime'
# No se usa la carpeta «Documentos» de Windows: OneDrive puede tenerla redirigida (OneDrive\Documentos) y dejar
# el programa solo en la nube. %USERPROFILE%\Documents es una carpeta local, la misma de las copias de seguridad.
if (-not $Destino) { $Destino = Join-Path $env:USERPROFILE 'Documents\NEXUS-R-programa' }
if ($env:OneDrive -and $Destino.StartsWith($env:OneDrive + '\', [StringComparison]::OrdinalIgnoreCase)) { Write-Warning ('La carpeta del programa está dentro de OneDrive (' + $Destino + '). Funciona, pero OneDrive puede dejar sus archivos solo en la nube.') }
$exe = Join-Path $Destino 'NEXUS-R.exe'
$mark = Join-Path $stateDir 'solo-programa'
$registry = Join-Path $stateDir 'programa.json'
$shortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'NEXUS-R.lnk'
$taskName = 'NEXUS-R siempre encendido'

function Write-Utf8([string]$path, [string]$text) { [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false))) }

# Cierra la ventana del programa de esta carpeta (NEXUS, el servidor, sigue encendido).
function Stop-Program {
  $running = @(Get-Process -Name 'NEXUS-R' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -ieq $exe })
  foreach ($p in $running) { try { Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch { } }
  if ($running.Count) { Start-Sleep -Seconds 2 }
  return $running.Count
}

function Remove-AlwaysOn {
  $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  if (-not $task) { return $false }
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  return $true
}

function Set-AlwaysOn {
  $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  $action = New-ScheduledTaskAction -Execute $exe -Argument '--bandeja' -WorkingDirectory $Destino
  # Cada 5 minutos, para siempre: si el programa sigue vivo, «IgnoreNew» hace que no se lance otro.
  $every5 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
  $atLogon = New-ScheduledTaskTrigger -AtLogOn -User $user
  $atLogon.Delay = 'PT30S'   # medio minuto de margen para que OneDrive tenga los archivos a mano
  # Sin límite de tiempo (por defecto Windows mata las tareas a las 72 horas), también con batería.
  $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
  $description = 'Mantiene NEXUS-R encendido: lo arranca en la bandeja al iniciar sesión y comprueba cada 5 minutos que sigue ahí. Se quita con scripts\instalar-programa.ps1 -SinSiempreEncendido.'
  try {
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($atLogon, $every5) -Settings $settings -Principal $principal -Description $description -Force | Out-Null
    return 'inicio'
  } catch {
    # Si Windows no deja crear el disparador «al iniciar sesión», queda la comprobación de cada 5 minutos.
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($every5) -Settings $settings -Principal $principal -Description $description -Force | Out-Null
    return 'cada5'
  }
}

function Set-Shortcut([string]$target, [string]$arguments, [string]$workDir, [string]$icon) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($shortcut)
  $link.TargetPath = $target
  $link.Arguments = $arguments
  $link.WorkingDirectory = $workDir
  $link.IconLocation = $icon
  $link.Description = 'NEXUS-R'
  $link.Save()
}

if ($SinSiempreEncendido) {
  if (Remove-AlwaysOn) { Write-Output 'Hecho: NEXUS-R ya no arranca solo. Sigue encendido ahora; desde que lo apagues, se enciende cuando lo abras tú.' }
  else { Write-Output 'NEXUS-R no tenía puesto el «siempre encendido».' }
  exit 0
}

if ($Quitar) {
  [void](Remove-AlwaysOn)
  Remove-Item -LiteralPath $mark -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $registry -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $stateDir 'programa.clave') -Force -ErrorAction SilentlyContinue
  [void](Stop-Program)
  if (-not $SinAccesoDirecto) {
    $launcher = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $projectRoot 'scripts\abrir-nexus.ps1') + '"'
    Set-Shortcut (Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe') $launcher $projectRoot (Join-Path $projectRoot 'public\nexus.ico')
  }
  if (Test-Path -LiteralPath (Join-Path $Destino 'nexus-r.json')) { Remove-Item -LiteralPath $Destino -Recurse -Force -ErrorAction SilentlyContinue }
  Write-Output 'Hecho: NEXUS-R vuelve a abrirse en el navegador, sin bloqueo. El programa y los ajustes de su ventana se han borrado; tus datos no se han tocado.'
  exit 0
}

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw 'No se encuentra el compilador de C# de Windows (.NET Framework 4, de 64 bits). Viene con Windows 10 y 11.' }
$sources = @((Join-Path $projectRoot 'programa\NexusR.cs'), (Join-Path $projectRoot 'programa\Observador.cs'))
$sdk = Join-Path $projectRoot 'programa\webview2'
$parts = @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')
foreach ($file in $sources + @($parts | ForEach-Object { Join-Path $sdk $_ })) {
  if (-not (Test-Path -LiteralPath $file)) { throw ('Falta ' + $file + '. Recupera la carpeta programa de NEXUS.') }
}
# El observador (Observador.cs, 15/12/2026) lee el texto de las capturas con el lector que trae Windows (WinRT):
# se compila contra los metadatos de System32\WinMetadata, sin el SDK de Windows.
$winrt = @('Windows.Foundation', 'Windows.Graphics', 'Windows.Media', 'Windows.Storage', 'Windows.Globalization', 'Windows.Security') |
  ForEach-Object { Join-Path $env:WINDIR ('System32\WinMetadata\' + $_ + '.winmd') }
foreach ($file in $winrt) {
  if (-not (Test-Path -LiteralPath $file)) { throw ('Falta ' + $file + ' (viene con Windows 10 y 11): sin él no se puede compilar el observador.') }
}
$runtime = $false
foreach ($key in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')) {
  if (Test-Path $key) { $runtime = $true }
}
if (-not $runtime) { Write-Warning 'No veo «Microsoft Edge WebView2 Runtime» en este PC (Windows 11 lo trae). Sin él la ventana no puede abrirse: instálalo desde la página de Microsoft.' }

New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$closed = Stop-Program
$fresh = Join-Path $Destino 'NEXUS-R.nuevo.exe'
Remove-Item -LiteralPath $fresh -Force -ErrorAction SilentlyContinue
$arguments = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
  ('/win32icon:' + (Join-Path $projectRoot 'public\nexus.ico')), ('/win32manifest:' + (Join-Path $projectRoot 'programa\NexusR.manifest')),
  ('/r:' + (Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll')), ('/r:' + (Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll')),
  '/r:System.Web.Extensions.dll', '/r:System.Security.dll', '/r:System.Runtime.dll', '/r:System.Runtime.InteropServices.WindowsRuntime.dll') +
  @($winrt | ForEach-Object { '/r:' + $_ }) + @(('/out:' + $fresh)) + $sources
# Se lee toda la salida antes de mirar el código: cortar la tubería a medias cambia $LASTEXITCODE (ver CLAUDE.md).
$output = @(& $csc $arguments 2>&1 | ForEach-Object { [string]$_ })
$code = $LASTEXITCODE
if ($code -ne 0 -or -not (Test-Path -LiteralPath $fresh)) { throw ("El programa no ha compilado:`n" + ($output -join "`n")) }
Move-Item -LiteralPath $fresh -Destination $exe -Force
foreach ($part in $parts) { Copy-Item -LiteralPath (Join-Path $sdk $part) -Destination $Destino -Force }
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $Destino 'WebView2-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $sdk 'NOTICE.txt') -Destination (Join-Path $Destino 'WebView2-NOTICE.txt') -Force
Write-Utf8 (Join-Path $Destino 'nexus-r.json') (@{ raiz = $projectRoot; puerto = $Port } | ConvertTo-Json)

if ($Prueba) { Write-Output ('Compilado para pruebas en ' + $Destino); exit 0 }

New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
Write-Utf8 $registry (@{ exe = $exe; instalado = (Get-Date -Format s) } | ConvertTo-Json)
if ($SinBloqueo) { Remove-Item -LiteralPath $mark -Force -ErrorAction SilentlyContinue }
else { Write-Utf8 $mark ('Con este archivo NEXUS-R solo se abre desde su programa (scripts\instalar-programa.ps1). ' + (Get-Date -Format s)) }
if (-not $SinAccesoDirecto) { Set-Shortcut $exe '' $Destino ($exe + ',0') }

Write-Output ('Hecho: NEXUS-R es ahora un programa. Está en ' + $Destino + '.')
if (-not $SinAccesoDirecto) { Write-Output 'El icono NEXUS-R del escritorio ya abre el programa.' }
if ($SinBloqueo) { Write-Output 'Sin bloqueo: el navegador de este PC también puede abrir NEXUS.' }
else { Write-Output 'Bloqueo puesto: NEXUS solo se abre desde el programa (y desde tus móviles emparejados).' }
$always = [bool](Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue)
if ($SiempreEncendido) {
  $how = Set-AlwaysOn
  $always = $true
  if ($how -eq 'inicio') { Write-Output 'Siempre encendido: NEXUS-R arranca solo al iniciar sesión en Windows y vuelve si se cierra sin que tú lo apagues.' }
  else { Write-Output 'Siempre encendido: NEXUS-R se enciende solo en los 5 minutos siguientes a iniciar sesión y vuelve si se cierra sin que tú lo apagues.' }
}
# Con «siempre encendido», el programa recién instalado vuelve ya a la bandeja (la tarea lo lanza).
if ($always) { Remove-Item -LiteralPath (Join-Path $Destino 'apagado-a-mano') -Force -ErrorAction SilentlyContinue; Start-ScheduledTask -TaskName $taskName }
if ($closed -and $always) { Write-Output 'La ventana del programa estaba abierta y se ha cerrado para actualizarla: vuelve a estar junto al reloj.' }
elseif ($closed) { Write-Output 'La ventana del programa estaba abierta y se ha cerrado para actualizarla: ábrela otra vez.' }
