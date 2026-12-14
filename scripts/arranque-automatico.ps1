<#
  Hace que el bot arranque solo cuando inicias sesión en Windows (o lo deshace).

  Activar:     powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1
  Desactivar:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\arranque-automatico.ps1 -Quitar

  Crea un acceso directo en tu carpeta de Inicio de Windows que abre una ventana minimizada con
  scripts\mantener-encendido.ps1. No necesita permisos de administrador y no toca nada más.
  Este archivo se guarda en UTF-8 con BOM: Windows PowerShell 5.1 lo necesita para leer bien las tildes.
#>
param([switch]$Quitar)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$acceso = Join-Path ([Environment]::GetFolderPath('Startup')) 'Bot LoL de Discord.lnk'

if ($Quitar) {
  if (Test-Path $acceso) { Remove-Item $acceso -Force; Write-Host 'Hecho: el bot ya no arrancará solo.' }
  else { Write-Host 'El bot no estaba configurado para arrancar solo.' }
  exit 0
}

$vigia = Join-Path $raiz 'scripts\mantener-encendido.ps1'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($acceso)
$link.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$argumentos = '-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $vigia
$link.Arguments = $argumentos
$link.WorkingDirectory = $raiz
$link.WindowStyle = 7
$link.Description = 'Bot LoL de Discord: se mantiene encendido y se reinicia si se cae'
$link.Save()
Write-Host "Hecho: el bot arrancará solo al iniciar sesión en Windows."
Write-Host "Acceso directo: $acceso"
Write-Host 'Para deshacerlo, ejecuta este mismo script con -Quitar.'
