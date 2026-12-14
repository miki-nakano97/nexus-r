param(
  [string]$Destino = '',        # carpeta del programa; por defecto %USERPROFILE%\Documents\NEXUS-R-programa (fuera de OneDrive)
  [int]$Port = 5173,
  [switch]$SinBloqueo,          # el programa se instala, pero el navegador de este PC puede seguir abriendo NEXUS
  [switch]$SinAccesoDirecto,    # no toca el acceso directo del escritorio
  [switch]$Prueba,              # solo compila en -Destino: no toca el bloqueo, el acceso directo ni el registro del programa
  [switch]$Quitar               # vuelve a NEXUS en el navegador: quita el bloqueo, el programa y restaura el acceso directo
)
# NEXUS-R como programa (14/12/2026): compila programa\NexusR.cs con el compilador de C# que trae Windows
# (el mismo que usa Bunker Diario) y lo deja en una carpeta fuera de OneDrive, con los tres archivos de
# WebView2 de Microsoft (programa\webview2). Desde entonces NEXUS se abre con NEXUS-R.exe, en su ventana,
# y con el bloqueo puesto ningún navegador de este PC puede entrar. No necesita permisos de administrador.
# Los datos (.wrangler\state y .dev.vars) no se tocan.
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

function Write-Utf8([string]$path, [string]$text) { [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false))) }

# Cierra la ventana del programa de esta carpeta (NEXUS, el servidor, sigue encendido).
function Stop-Program {
  $running = @(Get-Process -Name 'NEXUS-R' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -ieq $exe })
  foreach ($p in $running) { try { Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch { } }
  if ($running.Count) { Start-Sleep -Seconds 2 }
  return $running.Count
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

if ($Quitar) {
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
$source = Join-Path $projectRoot 'programa\NexusR.cs'
$sdk = Join-Path $projectRoot 'programa\webview2'
$parts = @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')
foreach ($file in @($source) + @($parts | ForEach-Object { Join-Path $sdk $_ })) {
  if (-not (Test-Path -LiteralPath $file)) { throw ('Falta ' + $file + '. Recupera la carpeta programa de NEXUS.') }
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
  '/r:System.Web.Extensions.dll', ('/out:' + $fresh), $source)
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
if ($closed) { Write-Output 'La ventana del programa estaba abierta y se ha cerrado para actualizarla: ábrela otra vez.' }
