# Primera instalacion de NEXUS-R en un PC (para quien recibe el programa).
# - Comprueba Node.js 22.13 o superior.
# - Instala las dependencias (npm ci) si faltan.
# - Crea el acceso directo NEXUS-R en el escritorio (Bunker Diario lo usa para su boton "Abrir NEXUS").
# - Abre NEXUS: la primera vez compila, crea la base de datos local y la clave de Steam de este PC.
# Todos los datos se quedan en este PC, dentro de la carpeta de NEXUS (.wrangler\state y .dev.vars).
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

function Show-Problem([string]$text) {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($text, 'Instalar NEXUS-R', 'OK', 'Warning') | Out-Null
  exit 1
}

# La base de datos local vive en .wrangler\state\v3\d1\...\<64 caracteres>.sqlite: con la carpeta muy
# metida (p. ej. dentro de Descargas\...\...\), Windows supera los 260 caracteres y no la puede abrir.
if ($projectRoot.Length -gt 120) {
  Show-Problem ("La carpeta de NEXUS esta demasiado escondida (" + $projectRoot.Length + " caracteres) y Windows no podria abrir la base de datos. Mueve la carpeta NEXUS-R a un sitio corto, por ejemplo C:\NEXUS-R, y vuelve a ejecutar el instalador.")
}
if ($projectRoot -match '\\OneDrive') {
  Write-Output 'Aviso: NEXUS esta dentro de OneDrive. Funciona, pero OneDrive puede dejar archivos solo en la nube; mejor una carpeta fuera de OneDrive, como C:\NEXUS-R.'
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Show-Problem "Falta Node.js. Instala la version LTS (22 o superior) desde https://nodejs.org y vuelve a ejecutar este instalador." }
$version = (& $node.Source --version).TrimStart('v').Split('.')
if ([int]$version[0] -lt 22 -or ([int]$version[0] -eq 22 -and [int]$version[1] -lt 13)) {
  Show-Problem ("Tienes Node.js " + ($version -join '.') + " y NEXUS necesita 22.13 o superior. Instala la version LTS desde https://nodejs.org.")
}

if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\vinext'))) {
  Write-Output 'Instalando las dependencias (unos minutos la primera vez)...'
  $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
  if (-not $npm) { Show-Problem 'No se encuentra npm. Reinstala Node.js desde https://nodejs.org.' }
  & $npm.Source ci
  if ($LASTEXITCODE -ne 0) { Show-Problem 'No se pudieron instalar las dependencias. Revisa la conexion a internet y vuelve a intentarlo.' }
}

$desktop = [Environment]::GetFolderPath('Desktop')
$shortcut = Join-Path $desktop 'NEXUS-R.lnk'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($shortcut)
$link.TargetPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$link.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $projectRoot 'scripts\abrir-nexus.ps1') + '"'
$link.WorkingDirectory = $projectRoot
$link.IconLocation = Join-Path $projectRoot 'public\nexus.ico'
$link.Description = 'NEXUS-R: tu archivo de juegos, anime, peliculas, historias y disciplina'
$link.Save()
Write-Output ('Acceso directo creado: ' + $shortcut)

Write-Output 'Abriendo NEXUS-R (la primera vez tarda un poco: compila y prepara la base de datos)...'
& (Join-Path $PSScriptRoot 'abrir-nexus.ps1')
