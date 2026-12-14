param(
  [switch]$NoBrowser,   # sin navegador ni ventanas: los errores se lanzan (lo usan otros scripts)
  [switch]$Repair,      # reparación a fondo: reinstala dependencias, recompila y limpia cachés (nunca toca los datos)
  [switch]$Progress,    # muestra la ventana de progreso aunque se use -NoBrowser (pruebas)
  [switch]$NoOpen,      # lo llama el programa NEXUS-R: con progreso y avisos, pero sin abrir nada al acabar (lo enseña su ventana)
  [switch]$Restart,     # para el servidor de NEXUS de esta carpeta y lo arranca de nuevo
  [switch]$Stop,        # solo apaga NEXUS (el «Salir» del programa)
  [int]$Port = 5173,
  [string]$NodePath = '' # fuerza un node.exe concreto (pruebas)
)
# NEXUS-R se abre solo, sin ayuda: antes de arrancar comprueba lo que ya lo ha roto alguna vez y lo arregla.
#  - OneDrive deja node_modules o dist solo en la nube (26 y 27/11/2026)   -> reinstala / recompila
#  - bloqueo huérfano de vinext (29/11/2026)                             -> lo borra
#  - un servidor de NEXUS colgado ocupando el puerto                      -> lo para
#  - «Invalid hook call» tras reinstalar (caché de Vite, 27/11/2026)      -> borra node_modules\.vite
#  - falta el Node.js de siempre                                          -> usa el instalado en el sistema
# Los datos (.wrangler\state y .dev.vars) nunca se modifican: si OneDrive no los tiene en el PC, se avisa y no se arranca.
# Si aun así no arranca, el aviso ofrece una reparación a fondo (este mismo script con -Repair).
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $projectRoot '.sites-runtime'
$url = 'http://127.0.0.1:' + $Port
$logFile = Join-Path $stateDir 'launcher.log'
$interactive = -not $NoBrowser
$showUi = $interactive -or $Progress
$env:WRANGLER_SEND_METRICS = 'false'
$env:CLOUDFLARE_CF_FETCH_ENABLED = 'false'
$mutexName = 'Local\NEXUS-R-Launcher-' + $Port
$mutex = New-Object System.Threading.Mutex($false, $mutexName)
$ownsMutex = $false
$script:canRepair = $true   # false para fallos que una reinstalación no arregla (datos en la nube, puerto de otro programa)
$script:ui = $null
$script:runtime = $null
$CLOUD_ONLY = 0x401000      # RecallOnDataAccess | Offline: el archivo está en OneDrive pero no en este PC

function Write-Log([string]$text) {
  try {
    New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
    Add-Content -LiteralPath $logFile -Value ((Get-Date -Format s) + ' ' + $text) -Encoding UTF8
  } catch { }
}

# --- Ventana de progreso (en su propio hilo, para que el lanzador siga trabajando) ---
function Show-Progress([string]$text) {
  Write-Log $text
  if (-not $showUi) { return }
  if ($script:ui) { $script:ui.Text = $text; return }
  $script:ui = [hashtable]::Synchronized(@{ Text = $text; Close = $false })
  $rs = [runspacefactory]::CreateRunspace()
  $rs.ApartmentState = 'STA'; $rs.ThreadOptions = 'ReuseThread'; $rs.Open()
  $rs.SessionStateProxy.SetVariable('ui', $script:ui)
  $ps = [powershell]::Create(); $ps.Runspace = $rs
  [void]$ps.AddScript({
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $form = New-Object Windows.Forms.Form
    $form.Text = 'NEXUS-R'; $form.FormBorderStyle = 'None'; $form.StartPosition = 'CenterScreen'
    $form.Size = New-Object Drawing.Size(440, 138); $form.BackColor = [Drawing.Color]::FromArgb(16, 16, 19); $form.TopMost = $true
    $edge = New-Object Windows.Forms.Panel; $edge.Dock = 'Left'; $edge.Width = 4; $edge.BackColor = [Drawing.Color]::FromArgb(255, 48, 74)
    $title = New-Object Windows.Forms.Label; $title.Text = 'NEXUS-R'; $title.ForeColor = [Drawing.Color]::FromArgb(255, 48, 74)
    $title.Font = New-Object Drawing.Font('Segoe UI', 15, [Drawing.FontStyle]::Bold); $title.Location = New-Object Drawing.Point(24, 14); $title.AutoSize = $true
    $status = New-Object Windows.Forms.Label; $status.Text = $ui.Text; $status.ForeColor = [Drawing.Color]::FromArgb(236, 233, 238)
    $status.Font = New-Object Drawing.Font('Segoe UI', 10); $status.Location = New-Object Drawing.Point(26, 52); $status.Size = New-Object Drawing.Size(396, 40)
    $bar = New-Object Windows.Forms.ProgressBar; $bar.Style = 'Marquee'; $bar.MarqueeAnimationSpeed = 28
    $bar.Location = New-Object Drawing.Point(26, 100); $bar.Size = New-Object Drawing.Size(388, 8)
    $form.Controls.AddRange(@($edge, $title, $status, $bar))
    $timer = New-Object Windows.Forms.Timer; $timer.Interval = 200
    $timer.Add_Tick({ if ($status.Text -ne $ui.Text) { $status.Text = $ui.Text }; if ($ui.Close) { $timer.Stop(); $form.Close() } })
    $timer.Start()
    [void]$form.ShowDialog()
  })
  $script:uiPs = $ps; $script:uiRs = $rs; $script:uiHandle = $ps.BeginInvoke()
}
function Close-Progress {
  if (-not $script:ui) { return }
  $script:ui.Close = $true
  try { [void]$script:uiPs.EndInvoke($script:uiHandle) } catch { }
  try { $script:uiPs.Dispose(); $script:uiRs.Close() } catch { }
  $script:ui = $null
}

# --- NEXUS como programa (scripts\instalar-programa.ps1) ---
# Con el programa instalado, NEXUS se enseña en su ventana (NEXUS-R.exe) y no en el navegador.
function Get-ProgramExe {
  try { $exe = [string](Get-Content -LiteralPath (Join-Path $stateDir 'programa.json') -Raw -ErrorAction Stop | ConvertFrom-Json).exe } catch { return $null }
  if ($exe -and (Test-Path -LiteralPath $exe)) { return $exe }
  return $null
}
function Open-Nexus {
  if ($NoOpen -or -not $interactive) { return }
  $exe = Get-ProgramExe
  if ($exe) { Start-Process -FilePath $exe -ArgumentList @('--raiz', ('"' + $projectRoot + '"'), '--puerto', [string]$Port); return }
  Start-Process ($url + '/signin-with-chatgpt?return_to=/')
}
# Con el bloqueo «solo el programa» (marca solo-programa), el servidor solo atiende a quien trae la clave que
# escribe al arrancar en programa.clave. El lanzador la necesita para probar la primera página.
function Get-ProgramKey {
  if (-not (Test-Path -LiteralPath (Join-Path $stateDir 'solo-programa'))) { return '' }
  try { [void](Invoke-RestMethod -Uri ($url + '/__nexus/programa/estado') -TimeoutSec 5) } catch { }
  try { return ([string](Get-Content -LiteralPath (Join-Path $stateDir 'programa.clave') -Raw -ErrorAction Stop)).Trim() } catch { return '' }
}

# --- Comprobaciones ---
function Test-Nexus {
  try {
    $health = Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 5
    return ($health.application -eq 'NEXUS-R' -and $health.ready -eq $true)
  } catch { return $false }
}
function Get-NodeVersion([string]$exe) {
  $ErrorActionPreference = 'Continue'
  try {
    # Toda la salida primero: cortar la tubería (Select-Object -First 1) mata a node a veces y cambia el código de salida.
    $out = @(& $exe -p 'process.versions.node' 2>$null)
    $code = $LASTEXITCODE
    if ($code -eq 0 -and $out.Count -and [string]$out[0] -match '^(\d+)\.(\d+)') { return [version]($Matches[1] + '.' + $Matches[2]) }
  } catch { }
  return $null
}
# Node.js 22.13 o superior. Primero el de siempre; si falta o no funciona, el instalado en el sistema.
function Find-Node {
  $candidates = @()
  if ($NodePath) { $candidates += $NodePath }
  $candidates += Join-Path ([Environment]::GetFolderPath('UserProfile')) '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
  $onPath = Get-Command node -ErrorAction SilentlyContinue
  if ($onPath) { $candidates += $onPath.Source }
  $candidates += Join-Path $env:ProgramFiles 'nodejs\node.exe'
  foreach ($exe in $candidates) {
    if (-not $exe -or -not (Test-Path -LiteralPath $exe)) { continue }
    $version = Get-NodeVersion $exe
    if ($version -and $version -ge [version]'22.13') { return @{ Exe = $exe; Version = $version } }
    Write-Log ('Node descartado: ' + $exe + ' (' + $version + ')')
  }
  return $null
}
# npm solo viene con la instalación de Node del sistema (el Node de siempre no lo trae).
function Find-Npm([string]$preferred) {
  foreach ($exe in @($preferred, (Get-Command node -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }), (Join-Path $env:ProgramFiles 'nodejs\node.exe'))) {
    if (-not $exe -or -not (Test-Path -LiteralPath $exe)) { continue }
    $cli = Join-Path (Split-Path -Parent $exe) 'node_modules\npm\bin\npm-cli.js'
    if ((Test-Path -LiteralPath $cli) -and (Get-NodeVersion $exe)) { return @{ Node = $exe; Cli = $cli } }
  }
  return $null
}
# Archivos que OneDrive tiene solo en la nube (0,7 s para los 54 000 de node_modules).
function Get-CloudOnly([string]$path, [int]$limit = 50) {
  $found = New-Object System.Collections.ArrayList
  if (-not (Test-Path -LiteralPath $path)) { return ,$found }
  $item = Get-Item -LiteralPath $path -Force
  if (-not $item.PSIsContainer) {
    if (([int]$item.Attributes -band $CLOUD_ONLY) -ne 0) { [void]$found.Add($item.FullName) }
    return ,$found
  }
  # Enumerador cerrado a mano: un foreach que sale con break lo deja abierto, y ese handle a una subcarpeta
  # impedía después apartar node_modules desde este mismo proceso («Acceso denegado», 8/12/2026).
  $files = $item.EnumerateFiles('*', [IO.SearchOption]::AllDirectories).GetEnumerator()
  try {
    while ($files.MoveNext()) {
      $f = $files.Current
      if (([int]$f.Attributes -band $CLOUD_ONLY) -ne 0) { [void]$found.Add($f.FullName); if ($found.Count -ge $limit) { break } }
    }
  } finally { $files.Dispose() }
  return ,$found
}
# Si ni siquiera se puede recorrer la carpeta, cuenta como rota.
function Test-Broken([string]$path) {
  try { return (Get-CloudOnly $path 1).Count -gt 0 } catch { Write-Log ('No se puede recorrer ' + $path + ': ' + $_.Exception.Message); return $true }
}
# Leer un archivo de OneDrive lo trae al PC si OneDrive funciona. Devuelve los que siguen sin poder leerse.
function Restore-FromCloud($files) {
  $unreadable = @()
  foreach ($file in $files) {
    try { $s = [IO.File]::Open($file, 'Open', 'Read', 'ReadWrite'); try { [void]$s.ReadByte() } finally { $s.Dispose() } }
    catch { $unreadable += $file }
  }
  return $unreadable
}
# Tus datos y el código tienen que estar en este PC. Nunca se modifican: si OneDrive no los da, se avisa.
function Assert-Local {
  $places = @('.wrangler\state', '.dev.vars', 'app', 'build', 'scripts', 'drizzle', 'public', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json')
  $missing = @()
  foreach ($place in $places) {
    $path = Join-Path $projectRoot $place
    try { $cloud = Get-CloudOnly $path 100000 } catch { $missing += $path; continue }
    if ($cloud.Count) { Write-Log ('OneDrive tenía ' + $cloud.Count + ' archivos de ' + $place + ' solo en la nube; se piden al PC.'); $missing += @(Restore-FromCloud $cloud) }
  }
  if ($missing.Count) {
    $script:canRepair = $false
    Write-Log ('Sin poder leer: ' + (($missing | Select-Object -First 5) -join ', '))
    $data = @($missing | Where-Object { $_ -like '*\.wrangler\*' -or $_ -like '*\.dev.vars' }).Count -gt 0
    $what = if ($data) { 'Algunos archivos de tus datos' } else { 'Algunos archivos del programa' }
    throw ($what + ' están en OneDrive pero no en este PC, y OneDrive no los da ahora mismo. Abre OneDrive (la nube junto al reloj), espera a que termine de sincronizar y vuelve a abrir NEXUS-R. No se ha tocado nada. Tus copias de seguridad están en Documentos\NEXUS-copias.')
  }
}

# --- Procesos ---
function Get-ProcessTree([int]$id) {
  $all = @(Get-CimInstance Win32_Process)
  $tree = @(); $queue = @($id)
  while ($queue.Count) {
    $current = $queue[0]; $queue = @($queue | Select-Object -Skip 1)
    $p = $all | Where-Object { $_.ProcessId -eq $current }
    if ($p) { $tree += $p; $queue += @($all | Where-Object { $_.ParentProcessId -eq $current } | ForEach-Object { $_.ProcessId }) }
  }
  return $tree
}
# Un proceso es de NEXUS si es el servidor apuntado en server.pid, uno de sus hijos, o un node/workerd de esta carpeta.
function Test-OwnProcess($p) {
  if (-not $p) { return $false }
  $saved = 0
  try { $saved = [int](Get-Content -LiteralPath (Join-Path $stateDir 'server.pid') -ErrorAction Stop) } catch { }
  if ($saved -and ($p.ProcessId -eq $saved -or $p.ParentProcessId -eq $saved)) { return $true }
  if ($p.Name -notin @('node.exe', 'workerd.exe')) { return $false }
  return ($p.CommandLine -like ('*' + $projectRoot + '*')) -or ($p.CommandLine -like '*run-framework.mjs*dev*' -and $p.CommandLine -like ('*--port*' + $Port + '*'))
}
function Stop-Tree([int]$id, [string]$why) {
  $tree = @(Get-ProcessTree $id)
  foreach ($p in ($tree | Sort-Object { $_.ProcessId -eq $id })) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch { } }
  Write-Log ($why + ': ' + (($tree | ForEach-Object { $_.Name + ' ' + $_.ProcessId }) -join ', '))
  Start-Sleep -Seconds 2
}
function Get-PortOwner {
  $listen = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $listen) { return $null }
  $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $listen.OwningProcess) -ErrorAction SilentlyContinue
  if ($p) { return $p }
  return [pscustomobject]@{ ProcessId = $listen.OwningProcess; ParentProcessId = 0; Name = 'proceso ' + $listen.OwningProcess; CommandLine = '' }
}
# Algo escucha en el puerto pero NEXUS no responde: si es un NEXUS colgado se para; si es otro programa, se avisa.
function Clear-Port {
  $owner = Get-PortOwner
  if (-not $owner) { return }
  if (Test-OwnProcess $owner) {
    $root = $owner.ProcessId
    $parent = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $owner.ParentProcessId) -ErrorAction SilentlyContinue
    if ($parent -and (Test-OwnProcess $parent)) { $root = $parent.ProcessId }
    Stop-Tree $root 'Servidor de NEXUS colgado parado'
    return
  }
  $script:canRepair = $false
  throw ('El puerto ' + $Port + ' lo está usando otro programa (' + $owner.Name + ', PID ' + $owner.ProcessId + '). Ciérralo y vuelve a abrir NEXUS-R. No se ha cerrado nada.')
}
# Restos de un NEXUS que se cayó: workerd y esbuild se ejecutan desde node_modules y, si sobreviven a su servidor,
# bloquean la carpeta (no se puede reparar: «Acceso denegado») y la base de datos. Solo se llama si NEXUS no responde.
function Stop-Orphans {
  $modules = Join-Path $projectRoot 'node_modules'
  foreach ($p in @(Get-CimInstance Win32_Process)) {
    $fromHere = $p.Name -in @('workerd.exe', 'esbuild.exe') -and $p.ExecutablePath -and $p.ExecutablePath.StartsWith($modules + '\', [StringComparison]::OrdinalIgnoreCase)
    $ourServer = $p.Name -ieq 'node.exe' -and $p.CommandLine -like '*run-framework.mjs*dev*' -and $p.CommandLine -like ('*--port*' + $Port + '*')
    if (($fromHere -or $ourServer) -and (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue)) {
      Stop-Tree $p.ProcessId 'Proceso huérfano de NEXUS parado'
    }
  }
}
# Apartar una carpeta: el antivirus o el indexador pueden tenerla abierta un momento.
function Move-Aside([string]$path, [string]$newName) {
  for ($try = 1; ; $try++) {
    try { Rename-Item -LiteralPath $path -NewName $newName -ErrorAction Stop; return }
    catch { if ($try -ge 5) { throw ('No se puede apartar ' + (Split-Path -Leaf $path) + ': ' + $_.Exception.Message + ' Cierra lo que pueda estar usando la carpeta de NEXUS y vuelve a abrirlo.') }; Stop-Orphans; Start-Sleep -Seconds 2 }
  }
}
# .vinext\dev\lock.json guarda el PID del último servidor. Si murió sin limpiar y Windows reutilizó el PID
# (29/11/2026: svchost), vinext se niega a arrancar. Se conserva si ese PID sigue siendo un node.exe, salvo -Force
# (solo tras un intento fallido con ese mismo aviso y sin nada escuchando en el puerto).
function Clear-StaleVinextLock([switch]$Force) {
  $lock = Join-Path $projectRoot '.vinext\dev\lock.json'
  if (-not (Test-Path -LiteralPath $lock)) { return }
  $lockPid = $null
  try { $lockPid = [int](Get-Content -LiteralPath $lock -Raw | ConvertFrom-Json).pid } catch { }
  if ($lockPid -and -not $Force) {
    $owner = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $lockPid) -ErrorAction SilentlyContinue
    if ($owner -and $owner.Name -ieq 'node.exe') { return }
  }
  Remove-Item -LiteralPath $lock -Force
  Write-Log ('Bloqueo huerfano de vinext borrado (PID ' + $lockPid + ')')
}
function Clear-ViteCache {
  $vite = Join-Path $projectRoot 'node_modules\.vite'
  if (Test-Path -LiteralPath $vite) { Remove-Item -LiteralPath $vite -Recurse -Force -ErrorAction SilentlyContinue; Write-Log 'Caché de Vite borrada' }
}
# Las copias rotas apartadas en una reparación se borran por detrás (pueden tardar con OneDrive).
function Remove-Aside {
  foreach ($dir in @(Get-ChildItem -LiteralPath $projectRoot -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'node_modules.roto-*' -or $_.Name -like 'dist.roto-*' })) {
    Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Command', ("Remove-Item -LiteralPath '" + $dir.FullName.Replace("'", "''") + "' -Recurse -Force -ErrorAction SilentlyContinue"))
  }
}

# --- Reparaciones (nunca tocan .wrangler\state ni .dev.vars) ---
function Repair-Dependencies([string]$why) {
  $ErrorActionPreference = 'Continue'
  Show-Progress ('Reparando los programas de NEXUS (' + $why + '). Puede tardar unos minutos; no cierres nada.')
  $npm = Find-Npm $script:runtime.Exe
  if (-not $npm) { $script:canRepair = $false; throw 'Para repararse, NEXUS-R necesita Node.js instalado con npm (nodejs.org, versión 22 o superior).' }
  $modules = Join-Path $projectRoot 'node_modules'
  $aside = $null
  if (Test-Path -LiteralPath $modules) {
    $aside = 'node_modules.roto-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Move-Aside $modules $aside
  }
  $log = Join-Path $stateDir 'reparacion-npm.log'
  & $npm.Node $npm.Cli ci --prefer-offline --no-audit --no-fund *> $log
  $ok = ($LASTEXITCODE -eq 0) -and (Test-Path -LiteralPath (Join-Path $modules 'vinext'))
  if (-not $ok) {
    if (Test-Path -LiteralPath $modules) { Rename-Item -LiteralPath $modules -NewName ('node_modules.roto-fallido-' + (Get-Date -Format 'yyyyMMdd-HHmmss')) -ErrorAction Stop }
    if ($aside) { Rename-Item -LiteralPath (Join-Path $projectRoot $aside) -NewName 'node_modules' -ErrorAction Stop }
    throw 'No se han podido reinstalar los programas de NEXUS-R (¿sin internet?). Se ha dejado todo como estaba. El detalle está en .sites-runtime\reparacion-npm.log.'
  }
  Write-Log ('Dependencias reinstaladas (' + $why + ')')
  Clear-ViteCache
  Remove-Aside
}
function Repair-Build([string]$why) {
  $ErrorActionPreference = 'Continue'
  Show-Progress ('Preparando NEXUS (' + $why + '). Puede tardar un par de minutos.')
  $dist = Join-Path $projectRoot 'dist'
  if (Test-Path -LiteralPath $dist) { Move-Aside $dist ('dist.roto-' + (Get-Date -Format 'yyyyMMdd-HHmmss')) }
  & $script:runtime.Exe scripts/run-framework.mjs build *> (Join-Path $stateDir 'build.log')
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $dist 'server\wrangler.json'))) {
    throw 'No se ha podido compilar NEXUS-R. El detalle está en .sites-runtime\build.log.'
  }
  Write-Log ('Compilado (' + $why + ')')
  Remove-Aside
}
function Invoke-Backup {
  $ErrorActionPreference = 'Continue'
  # node escribe en UTF-8; PowerShell 5.1 lo leería con la página de la consola («la ├║ltima»). Y "$_" deja solo el
  # texto de lo que va por stderr, sin el envoltorio de error de PowerShell.
  $previous = $null
  try { $previous = [Console]::OutputEncoding; [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch { }
  try { $lines = @(& $script:runtime.Exe scripts/copias.mjs --auto 2>&1 | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ }) }
  finally { if ($previous) { try { [Console]::OutputEncoding = $previous } catch { } } }
  foreach ($line in $lines) { Write-Log $line }
}

# --- Base de datos: migraciones de siempre (de la 0002 en adelante son idempotentes) ---
function Invoke-Wrangler([string[]]$arguments, [string]$log) {
  $ErrorActionPreference = 'Continue'
  & $script:runtime.Exe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state @arguments *> (Join-Path $stateDir $log)
  return $LASTEXITCODE
}
function Get-TableNames([string]$name, [string]$errorLog) {
  $ErrorActionPreference = 'Continue'
  $out = & $script:runtime.Exe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --command ("SELECT name FROM sqlite_master WHERE type='table' AND name='" + $name + "'") --json 2> (Join-Path $stateDir $errorLog)
  if ($LASTEXITCODE -ne 0) { return $null }
  # La coma conserva la lista aunque esté vacía (si no, PowerShell la convierte en $null).
  return ,@((($out -join [Environment]::NewLine) | ConvertFrom-Json) | ForEach-Object { $_.results } | Where-Object { $_.name -eq $name })
}
function Initialize-Database {
  $databaseFiles = @(Get-ChildItem -LiteralPath '.wrangler/state/v3/d1' -Filter '*.sqlite' -Recurse -ErrorAction SilentlyContinue)
  $initMarker = Join-Path $stateDir 'local-db-initialized'
  if (-not (Test-Path -LiteralPath $initMarker) -or $databaseFiles.Count -eq 0) {
    $tables = Get-TableNames 'records' 'database-error.log'
    if ($null -eq $tables) { throw 'No se pudo consultar la base de datos local. Consulta .sites-runtime\database-error.log.' }
    if ($tables.Count -eq 0 -and (Invoke-Wrangler @('--file', 'drizzle/0000_chunky_mystique.sql') 'database.log') -ne 0) { throw 'No se pudo iniciar la base de datos. Consulta .sites-runtime\database.log.' }
    Set-Content -LiteralPath $initMarker -Value '0000_chunky_mystique.sql'
  }
  $ErrorActionPreference = 'Continue'
  & $script:runtime.Exe scripts/setup-steam-secret.mjs | Out-Null
  $secretOk = $LASTEXITCODE -eq 0
  $ErrorActionPreference = 'Stop'
  if (-not $secretOk) { throw 'No se pudo preparar el almacenamiento seguro de Steam.' }
  $steamMarker = Join-Path $stateDir 'steam-schema-initialized'
  if (-not (Test-Path -LiteralPath $steamMarker) -or $databaseFiles.Count -eq 0) {
    $steamTables = Get-TableNames 'steam_connections' 'steam-schema-error.log'
    if ($null -eq $steamTables) { throw 'No se pudo comprobar la tabla de conexiones Steam.' }
    if ($steamTables.Count -eq 0 -and (Invoke-Wrangler @('--file', 'drizzle/0001_wise_scarlet_spider.sql') 'steam-schema.log') -ne 0) { throw 'No se pudo preparar la tabla de conexiones Steam.' }
    Set-Content -LiteralPath $steamMarker -Value '0001_wise_scarlet_spider.sql'
  }
  $steps = @(
    @('0002_anime.sql', 'anime-schema.log', 'la biblioteca de anime'),
    @('0003_activity.sql', 'activity-schema.log', 'el historial de juego'),
    @('0004_achievements.sql', 'achievements-schema.log', 'la crónica de logros'),
    @('0005_writing.sql', 'writing-schema.log', 'La Forja'),
    @('0006_cloud.sql', 'cloud-schema.log', 'las cuentas y el Bunker en internet')
  )
  foreach ($step in $steps) {
    if ((Invoke-Wrangler @('--file', ('drizzle/' + $step[0])) $step[1]) -ne 0) { throw ('No se pudo preparar ' + $step[2] + '. Consulta .sites-runtime\' + $step[1] + '.') }
  }
}

# --- Servidor ---
function Start-Server {
  # Acceso móvil (scripts/activar-movil.ps1): con la marca escucha también fuera de loopback; build/mobile-access.ts
  # solo deja pasar a este PC y a los móviles emparejados por Tailscale.
  $listenHost = '127.0.0.1'
  if (Test-Path -LiteralPath (Join-Path $stateDir 'movil-activo')) { $listenHost = '0.0.0.0' }
  $server = Start-Process -FilePath $script:runtime.Exe -ArgumentList @('scripts/run-framework.mjs', 'dev', '--host', $listenHost, '--port', [string]$Port) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir 'server.log') -RedirectStandardError (Join-Path $stateDir 'server-error.log')
  Set-Content -LiteralPath (Join-Path $stateDir 'server.pid') -Value $server.Id
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    if (Test-Nexus) { return 'ok' }
    if ($server.HasExited) { return 'exited' }
    Start-Sleep -Seconds 2
  }
  Stop-Tree $server.Id 'Servidor que no llegó a responder parado'
  return 'timeout'
}
function Read-ServerLogs {
  $text = ''
  foreach ($name in @('server-error.log', 'server.log')) {
    try { $text += (Get-Content -LiteralPath (Join-Path $stateDir $name) -Raw -ErrorAction Stop) + "`n" } catch { }
  }
  return $text
}
function Get-FailureKind([string]$text) {
  if ($text -match 'Cannot read package config|ERR_INVALID_PACKAGE_CONFIG|proveedor de archivos de nube|cloud file provider|EIO:|Cannot find module|Cannot find package|ERR_MODULE_NOT_FOUND') { return 'deps' }
  if ($text -match 'Another vinext dev server is already running') { return 'lock' }
  if ($text -match 'EADDRINUSE|address already in use') { return 'port' }
  return 'other'
}
# La primera página tras reinstalar puede dar «Invalid hook call» (dos copias de React en la caché de Vite).
function Test-FirstPage {
  # La clave va en una sesión: PowerShell 5.1 no envía una cabecera Cookie puesta con -Headers.
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $key = Get-ProgramKey
  if ($key) { $session.Cookies.Add((New-Object System.Net.Cookie('nexus_programa', $key, '/', '127.0.0.1'))) }
  try { [void](Invoke-WebRequest -UseBasicParsing -Uri ($url + '/') -WebSession $session -TimeoutSec 120); return 'ok' }
  catch {
    $status = 0
    try { $status = [int]$_.Exception.Response.StatusCode } catch { }
    if ($status -ge 500 -and (Read-ServerLogs) -match 'Invalid hook call') { return 'hooks' }
    Write-Log ('Primera página: ' + $_.Exception.Message)
    return 'ok'
  }
}
function Stop-OwnServer([string]$why) {
  $saved = 0
  try { $saved = [int](Get-Content -LiteralPath (Join-Path $stateDir 'server.pid') -ErrorAction Stop) } catch { }
  if ($saved -and (Get-Process -Id $saved -ErrorAction SilentlyContinue)) { Stop-Tree $saved $why }
}

# --- Arranque ---
try {
  try { $ownsMutex = $mutex.WaitOne(1500) } catch [System.Threading.AbandonedMutexException] { $ownsMutex = $true }
  if (-not $ownsMutex) {
    # Otro lanzador está trabajando (quizá reparando): se espera hasta 10 minutos y luego se abre.
    if ($interactive -and -not $Restart -and -not $Stop -and (Test-Nexus)) { Open-Nexus; exit 0 }
    try { $ownsMutex = $mutex.WaitOne(600000) } catch [System.Threading.AbandonedMutexException] { $ownsMutex = $true }
    if (-not $ownsMutex) { throw 'NEXUS-R sigue preparándose en otra ventana. Espera un poco y vuelve a abrirlo.' }
  }
  Set-Location -LiteralPath $projectRoot
  New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
  if ($Stop) {
    # «Salir» del programa: se para el servidor de esta carpeta y lo que cuelgue de él. Nada más.
    Stop-OwnServer 'NEXUS apagado desde el programa'
    Stop-Orphans
    Write-Log 'NEXUS-R apagado'
    exit 0
  }
  if (-not $Repair -and -not $Restart -and (Test-Nexus)) {
    Open-Nexus
    Write-Output ('NEXUS-R disponible en ' + $url)
    exit 0
  }
  Write-Log ('Arranque (puerto ' + $Port + $(if ($Repair) { ', reparación a fondo' } else { '' }) + ')')
  Show-Progress 'Abriendo NEXUS-R…'
  $script:runtime = Find-Node
  if (-not $script:runtime) { $script:canRepair = $false; throw 'No se encuentra Node.js 22.13 o superior. Instálalo desde nodejs.org y vuelve a abrir NEXUS-R.' }
  Write-Log ('Node ' + $script:runtime.Version + ': ' + $script:runtime.Exe)
  Assert-Local
  Remove-Aside
  if ($Repair) { Stop-OwnServer 'Reparación a fondo: servidor parado' }
  elseif ($Restart) { Stop-OwnServer 'Reinicio pedido: servidor parado' }
  Clear-Port
  Stop-Orphans
  Clear-StaleVinextLock

  if ($Repair) { Repair-Dependencies 'reparación a fondo' }
  elseif (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\vinext'))) { Repair-Dependencies 'faltaban' }
  elseif (Test-Broken (Join-Path $projectRoot 'node_modules')) { Repair-Dependencies 'OneDrive los dejó solo en la nube' }

  if ($Repair) { Repair-Build 'reparación a fondo' }
  elseif (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'dist\server\wrangler.json'))) { Repair-Build 'faltaba la compilación' }
  elseif (Test-Broken (Join-Path $projectRoot 'dist')) { Repair-Build 'OneDrive dejó la compilación solo en la nube' }

  # Copia de seguridad antes de arrancar (y antes de cualquier migración): como mucho una cada 20 h.
  # Si falla (p. ej. falta el disco externo) NEXUS abre igual; el aviso sale en Archivo y en Tus datos.
  if (Test-Path -LiteralPath '.wrangler/state') { Show-Progress 'Comprobando la copia de seguridad…'; Invoke-Backup }
  Show-Progress 'Preparando tu base de datos…'
  Initialize-Database

  Show-Progress 'Arrancando el servidor…'
  $result = Start-Server
  if ($result -ne 'ok') {
    $kind = Get-FailureKind (Read-ServerLogs)
    Write-Log ('El servidor no arrancó (' + $result + ', ' + $kind + '); se intenta arreglar')
    Stop-OwnServer 'Servidor fallido parado'
    switch ($kind) {
      'deps' { Repair-Dependencies 'el servidor no encontraba sus archivos'; if (Test-Broken (Join-Path $projectRoot 'dist')) { Repair-Build 'compilación incompleta' } }
      'lock' { if (-not (Get-PortOwner)) { Clear-StaleVinextLock -Force } }
      'port' { Clear-Port }
      default { Clear-ViteCache; Clear-StaleVinextLock }
    }
    Show-Progress 'Arrancando el servidor (segundo intento)…'
    $result = Start-Server
    if ($result -ne 'ok') {
      throw ('El servidor de NEXUS-R no ha arrancado (' + $(if ($result -eq 'timeout') { 'no respondía' } else { 'se cerró' }) + '). El detalle está en .sites-runtime\server-error.log.')
    }
  }
  Show-Progress 'Cargando la primera página…'
  if ((Test-FirstPage) -eq 'hooks') {
    Write-Log 'Invalid hook call en la primera página: se borra la caché de Vite y se reinicia'
    Stop-OwnServer 'Reinicio por la caché de Vite'
    Clear-ViteCache
    Clear-StaleVinextLock
    if ((Start-Server) -ne 'ok') { throw 'El servidor de NEXUS-R no ha arrancado tras limpiar su caché. El detalle está en .sites-runtime\server-error.log.' }
    [void](Test-FirstPage)
  }
  Write-Log 'NEXUS-R listo'
  Close-Progress
  Open-Nexus
  Write-Output ('NEXUS-R disponible en ' + $url)
} catch {
  $message = $_.Exception.Message
  Write-Log ('ERROR: ' + $message)
  Close-Progress
  if (-not $interactive) { throw }
  Add-Type -AssemblyName System.Windows.Forms
  if ($script:canRepair -and -not $Repair) {
    $answer = [System.Windows.Forms.MessageBox]::Show($message + "`n`n¿Quieres que NEXUS-R intente una reparación a fondo ahora? Reinstala sus programas y vuelve a compilar (unos minutos). Tus datos no se tocan.", 'NEXUS-R', 'YesNo', 'Warning')
    if ($answer -eq 'Yes') {
      if ($ownsMutex) { $mutex.ReleaseMutex(); $ownsMutex = $false }
      Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-Repair', '-Port', [string]$Port)
    }
  } else {
    [System.Windows.Forms.MessageBox]::Show($message, 'NEXUS-R', 'OK', 'Error') | Out-Null
  }
  exit 1
} finally {
  if ($ownsMutex) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}
