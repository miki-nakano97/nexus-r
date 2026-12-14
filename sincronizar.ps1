<#
  Pone al día este repositorio con el trabajo de las carpetas del PC y lo sube a GitHub.
  Explicado en docs/09-mantener-este-repositorio.md

    powershell -NoProfile -ExecutionPolicy Bypass -File sincronizar.ps1 [-NoSubir]

  Este archivo se guarda en UTF-8 con BOM y CRLF: sin BOM, PowerShell 5.1 rompe las tildes.
#>
param(
  [string]$Nexus  = (Join-Path $env:USERPROFILE 'OneDrive\Escritorio\NEXUS'),
  [string]$Bot    = (Join-Path $env:USERPROFILE 'Documents\bot-lol-discord'),
  [string]$Bunker = (Join-Path $env:USERPROFILE 'OneDrive\Escritorio\Bunker Vigilant'),
  [switch]$NoSubir
)

# 'Continue' a propósito: git escribe su progreso por la salida de errores y con 'Stop'
# PowerShell 5.1 lo tomaría por un fallo. Cada paso mira el código de salida.
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $PSScriptRoot

function Stop-Sync([string]$message) {
  Write-Host ''
  Write-Host "ALTO: $message" -ForegroundColor Red
  exit 1
}
function Write-Step([string]$message) {
  Write-Host ''
  Write-Host "== $message" -ForegroundColor Cyan
}

if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot '.git'))) { Stop-Sync 'Esta carpeta no es el repositorio.' }

Write-Step 'Este repositorio'
$dirty = @(git status --porcelain)
if ($dirty.Count -gt 0) { Stop-Sync 'Hay cambios sin guardar en este repositorio. Haz commit o descártalos y vuelve a ejecutar.' }
Write-Host 'Limpio.'

function Sync-Project([string]$name, [string]$prefix, [string]$path, [string]$branch, [string]$parameter) {
  Write-Step $name
  if (-not (Test-Path -LiteralPath (Join-Path $path '.git'))) {
    Write-Host "No encuentro $name en $path. Se salta. Si está en otro sitio: -$parameter <carpeta>" -ForegroundColor Yellow
    return
  }
  $pending = @(git -C $path status --porcelain)
  if ($pending.Count -gt 0) { Write-Host "Aviso: $name tiene $($pending.Count) cambios sin commit. No entran en esta sincronización." -ForegroundColor Yellow }
  $before = git rev-parse HEAD
  git subtree pull "--prefix=$prefix" $path $branch -m "Sincronizar $prefix/ con el trabajo del PC"
  if ($LASTEXITCODE -ne 0) { Stop-Sync "No se ha podido traer $name. Si es un conflicto: git merge --abort, y mira docs/09-mantener-este-repositorio.md" }
  $after = git rev-parse HEAD
  if ($before -eq $after) { Write-Host 'Sin novedades.' } else { Write-Host 'Actualizado.' -ForegroundColor Green }
}

Sync-Project 'NEXUS-R (la web)' 'nexus-r' $Nexus 'master' 'Nexus'
Sync-Project 'Nexus-R (el bot)' 'bot-discord' $Bot 'main' 'Bot'

Write-Step 'Bunker Diario'
if (Test-Path -LiteralPath (Join-Path $Bunker 'BunkerDiario.cs')) {
  foreach ($file in 'BunkerDiario.cs', 'instalar.bat', 'desinstalar.bat') {
    Copy-Item -LiteralPath (Join-Path $Bunker $file) -Destination (Join-Path $PSScriptRoot "bunker-diario\$file") -Force
  }
  git add bunker-diario
  $changed = @(git status --porcelain bunker-diario)
  if ($changed.Count -gt 0) {
    git commit -q -m 'Bunker Diario: código actualizado'
    if ($LASTEXITCODE -ne 0) { Stop-Sync 'No se ha podido guardar el cambio de Bunker Diario.' }
    Write-Host 'Actualizado.' -ForegroundColor Green
  } else { Write-Host 'Sin novedades.' }
} else {
  Write-Host "No encuentro Bunker Diario en $Bunker. Se salta. Si está en otro sitio: -Bunker <carpeta>" -ForegroundColor Yellow
}

# Antes de subir nada: ¿hay algo con forma de clave, o un archivo que nunca debería estar?
Write-Step 'Buscando secretos'
$patterns = @(
  @{ Name = 'clave de Riot';    Regex = 'RGAPI-[0-9a-fA-F-]{20,}' },
  @{ Name = 'token de Discord'; Regex = '[MNO][A-Za-z0-9_-]{23,25}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}' },
  @{ Name = 'token de GitHub';  Regex = 'gh[pousr]_[A-Za-z0-9]{30,}' },
  @{ Name = 'clave privada';    Regex = 'BEGIN [A-Z ]*PRIVATE KEY' }
)
$found = @()
foreach ($pattern in $patterns) {
  foreach ($file in @(git grep -I -l -E -e $pattern.Regex)) { $found += "Posible secreto ($($pattern.Name)): $file" }
}
$forbidden = '(^|/)\.env$|(^|/)\.env\.(?!example$)|(^|/)\.dev\.vars|\.sqlite(-wal|-shm)?$|(^|/)\.wrangler/|(^|/)\.sites-runtime/|\.pem$|^bunker-diario/.*\.exe$'
foreach ($file in @(git ls-files)) { if ($file -match $forbidden) { $found += "Archivo que no debe estar: $file" } }
if ($found.Count -gt 0) {
  $found | ForEach-Object { Write-Host $_ -ForegroundColor Red }
  Stop-Sync 'No se sube nada. Si es una clave de verdad, invalídala primero (docs/07-datos-copias-y-secretos.md).'
}
Write-Host "Nada sospechoso en $(@(git ls-files).Count) archivos."

if ($NoSubir) {
  Write-Host ''
  Write-Host 'Hecho. No se ha subido nada (-NoSubir).'
  exit 0
}
if (@(git remote) -notcontains 'origin') {
  Write-Host ''
  Write-Host 'Hecho en local. Este repositorio todavía no está conectado a GitHub (no tiene "origin").' -ForegroundColor Yellow
  exit 0
}

Write-Step 'Subiendo a GitHub'
git push origin main
if ($LASTEXITCODE -ne 0) { Stop-Sync 'No se ha podido subir. Lo de este PC está guardado; vuelve a intentarlo.' }
Write-Host ''
Write-Host 'Hecho. GitHub está al día.' -ForegroundColor Green
