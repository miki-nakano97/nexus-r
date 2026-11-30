param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.cache\codex-runtimes\codex-primary-runtime\dependencies'
$nodeExe = Join-Path $runtimeRoot 'node\bin\node.exe'
$env:Path = (Join-Path $runtimeRoot 'node\bin') + ';' + (Join-Path $runtimeRoot 'native\jxrlib\jxrlib\bin') + ';' + $env:Path
$env:WRANGLER_SEND_METRICS = 'false'
$env:CLOUDFLARE_CF_FETCH_ENABLED = 'false'
$stateDir = Join-Path $projectRoot '.sites-runtime'
$url = 'http://127.0.0.1:5173'
$mutex = New-Object System.Threading.Mutex($false, 'Local\NEXUS-R-Launcher')
$ownsMutex = $false

function Test-Nexus {
  try {
    $health = Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 5
    return ($health.application -eq 'NEXUS-R' -and $health.ready -eq $true)
  } catch { return $false }
}
function Test-PortInUse {
  $socket = New-Object System.Net.Sockets.TcpClient
  try { $socket.Connect('127.0.0.1', 5173); return $true }
  catch { return $false }
  finally { $socket.Dispose() }
}
# .vinext/dev/lock.json keeps the PID of the last dev server. If that server died without cleaning up
# and Windows reused the PID for another process (29/11/2026: svchost), vinext refuses to start with
# "Another vinext dev server is already running". Only called when nothing listens on 5173; the lock is
# kept if its PID is still a node.exe, which could be a real NEXUS-R server.
function Clear-StaleVinextLock {
  $lock = Join-Path $projectRoot '.vinext\dev\lock.json'
  if (-not (Test-Path -LiteralPath $lock)) { return }
  $lockPid = $null
  try { $lockPid = [int](Get-Content -LiteralPath $lock -Raw | ConvertFrom-Json).pid } catch { }
  if ($lockPid) {
    $owner = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $lockPid) -ErrorAction SilentlyContinue
    if ($owner -and $owner.Name -ieq 'node.exe') { return }
  }
  Remove-Item -LiteralPath $lock -Force
  Add-Content -LiteralPath (Join-Path $stateDir 'launcher.log') -Value ((Get-Date -Format s) + ' Bloqueo huerfano de vinext borrado (PID ' + $lockPid + ')')
}

try {
  try { $ownsMutex = $mutex.WaitOne(45000) }
  catch [System.Threading.AbandonedMutexException] { $ownsMutex = $true }
  if (-not $ownsMutex) { throw 'NEXUS-R ya se esta iniciando. Espera unos segundos y vuelve a abrir el acceso directo.' }
  Set-Location -LiteralPath $projectRoot
  New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
  if (-not (Test-Path -LiteralPath $nodeExe)) {
    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    if ($nodeCommand) { $nodeExe = $nodeCommand.Source } else { throw 'No se encuentra Node.js. Instala Node.js 22.13 o superior.' }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\vinext'))) { throw 'Faltan las dependencias del proyecto. Ejecuta npm ci dentro de NEXUS.' }
  if (-not (Test-Nexus)) {
    if (Test-PortInUse) { throw 'El puerto 5173 esta ocupado o NEXUS-R no puede acceder a sus datos. Revisa .sites-runtime\server-error.log. No se ha iniciado otro servidor.' }
    Clear-StaleVinextLock
    if (-not (Test-Path -LiteralPath 'dist/server/wrangler.json')) {
      & $nodeExe scripts/run-framework.mjs build *> (Join-Path $stateDir 'build.log')
      if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar NEXUS-R. Consulta .sites-runtime\build.log.' }
    }
    # Copia de seguridad antes de arrancar (y antes de cualquier migracion): como mucho una cada 20 h.
    # Si falla (p. ej. falta el disco externo) NEXUS abre igual; el aviso sale en Archivo y en Tus datos.
    if (Test-Path -LiteralPath '.wrangler/state') { & $nodeExe scripts/copias.mjs --auto *>> (Join-Path $stateDir 'launcher.log') }
    $initMarker = Join-Path $stateDir 'local-db-initialized'
    $databaseFiles = @(Get-ChildItem -LiteralPath '.wrangler/state/v3/d1' -Filter '*.sqlite' -Recurse -ErrorAction SilentlyContinue)
    if (-not (Test-Path -LiteralPath $initMarker) -or $databaseFiles.Count -eq 0) {
      $probe = & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --command "SELECT name FROM sqlite_master WHERE type='table' AND name='records'" --json 2> (Join-Path $stateDir 'database-error.log')
      if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar la base de datos local. Consulta .sites-runtime\database-error.log.' }
      $probeData = ($probe -join [Environment]::NewLine) | ConvertFrom-Json
      $tables = @($probeData | ForEach-Object { $_.results } | Where-Object { $_.name -eq 'records' })
      if ($tables.Count -eq 0) {
        & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_chunky_mystique.sql *> (Join-Path $stateDir 'database.log')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar la base de datos. Consulta .sites-runtime\database.log.' }
      }
      Set-Content -LiteralPath $initMarker -Value '0000_chunky_mystique.sql'
    }
    & $nodeExe scripts/setup-steam-secret.mjs | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el almacenamiento seguro de Steam.' }
    $steamMarker = Join-Path $stateDir 'steam-schema-initialized'
    if (-not (Test-Path -LiteralPath $steamMarker) -or $databaseFiles.Count -eq 0) {
      $steamProbe = & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --command "SELECT name FROM sqlite_master WHERE type='table' AND name='steam_connections'" --json 2> (Join-Path $stateDir 'steam-schema-error.log')
      if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar la tabla de conexiones Steam.' }
      $steamTables = @(($steamProbe -join [Environment]::NewLine | ConvertFrom-Json) | ForEach-Object { $_.results } | Where-Object { $_.name -eq 'steam_connections' })
      if ($steamTables.Count -eq 0) {
        & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_wise_scarlet_spider.sql *> (Join-Path $stateDir 'steam-schema.log')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la tabla de conexiones Steam.' }
      }
      Set-Content -LiteralPath $steamMarker -Value '0001_wise_scarlet_spider.sql'
    }
    & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_anime.sql *> (Join-Path $stateDir 'anime-schema.log')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la biblioteca de anime. Consulta .sites-runtime\anime-schema.log.' }
    & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_activity.sql *> (Join-Path $stateDir 'activity-schema.log')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el historial de juego. Consulta .sites-runtime\activity-schema.log.' }
    & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0004_achievements.sql *> (Join-Path $stateDir 'achievements-schema.log')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la crónica de logros. Consulta .sites-runtime\achievements-schema.log.' }
    & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0005_writing.sql *> (Join-Path $stateDir 'writing-schema.log')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar La Forja. Consulta .sites-runtime\writing-schema.log.' }
    & $nodeExe --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0006_cloud.sql *> (Join-Path $stateDir 'cloud-schema.log')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar las cuentas y el Bunker en internet. Consulta .sites-runtime\cloud-schema.log.' }
    # Acceso movil (scripts/activar-movil.ps1): con la marca, escucha tambien fuera de loopback; build/mobile-access.ts
    # solo deja pasar a este PC y a los moviles emparejados por Tailscale.
    $listenHost = '127.0.0.1'
    if (Test-Path -LiteralPath (Join-Path $stateDir 'movil-activo')) { $listenHost = '0.0.0.0' }
    $server = Start-Process -FilePath $nodeExe -ArgumentList @('scripts/run-framework.mjs','dev','--host',$listenHost,'--port','5173') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir 'server.log') -RedirectStandardError (Join-Path $stateDir 'server-error.log')
    Set-Content -LiteralPath (Join-Path $stateDir 'server.pid') -Value $server.Id
    $ready = $false
    for ($attempt = 0; $attempt -lt 45; $attempt++) {
      if (Test-Nexus) { $ready = $true; break }
      if ($server.HasExited) { throw 'El servidor no ha arrancado. Consulta .sites-runtime\server-error.log.' }
      Start-Sleep -Seconds 2
    }
    if (-not $ready) { throw 'El servidor tarda demasiado en arrancar. Consulta .sites-runtime\server.log.' }
  }
  if (-not $NoBrowser) { Start-Process ($url + '/signin-with-chatgpt?return_to=/') }
  Write-Output ('NEXUS-R disponible en ' + $url)
} catch {
  if ($NoBrowser) { throw }
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'NEXUS-R', 'OK', 'Error') | Out-Null
  exit 1
} finally {
  if ($ownsMutex) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}


