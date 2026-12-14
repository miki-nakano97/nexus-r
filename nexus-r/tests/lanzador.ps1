# Pruebas del lanzador (scripts/abrir-nexus.ps1): carga sus funciones reales y simula los fallos conocidos
# en carpetas temporales. No arranca servidores ni toca la instalación de NEXUS-R.
#   npm run test:lanzador
$ErrorActionPreference = 'Stop'
$script:passed = 0
$launcher = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts\abrir-nexus.ps1'
$errors = $null; $tokens = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($launcher, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ('El lanzador tiene errores de sintaxis: ' + $errors[0].Message) }
foreach ($f in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true)) { . ([scriptblock]::Create($f.Extent.Text)) }
$CLOUD_ONLY = 0x401000
$Port = 59999
$NodePath = ''

function Test([string]$name, [scriptblock]$body) {
  & $body
  $script:passed++
  Write-Output ('PASS ' + $name)
}
function Assert($condition, [string]$message) { if (-not $condition) { throw ('FALLO: ' + $message) } }

$work = Join-Path ([IO.Path]::GetTempPath()) ('nexus-lanzador-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $work | Out-Null
$projectRoot = $work
$stateDir = Join-Path $work '.sites-runtime'
$logFile = Join-Path $stateDir 'launcher.log'
$locks = @()
try {
  # El lanzador se lee en PowerShell 5.1: sin BOM, las tildes de sus avisos saldrían rotas.
  Test 'el lanzador se guarda en UTF-8 con BOM y CRLF' {
    $bytes = [IO.File]::ReadAllBytes($launcher)
    Assert ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) 'falta el BOM'
    $text = [IO.File]::ReadAllText($launcher, [Text.Encoding]::UTF8)
    Assert (-not ($text -match '[^\r]\n')) 'hay saltos de línea sin CR'
  }

  Test 'los fallos del servidor se clasifican por su causa' {
    Assert ((Get-FailureKind "Error: Cannot read package config \\?\C:\x\node_modules\y\package.json: unknown error.") -eq 'deps') 'OneDrive'
    Assert ((Get-FailureKind 'code: ERR_INVALID_PACKAGE_CONFIG') -eq 'deps') 'código de Node'
    Assert ((Get-FailureKind 'El proveedor de archivos de nube no se está ejecutando.') -eq 'deps') 'aviso de OneDrive en español'
    Assert ((Get-FailureKind "Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vinext'") -eq 'deps') 'paquete que falta'
    Assert ((Get-FailureKind 'Another vinext dev server is already running (pid 2204)') -eq 'lock') 'bloqueo de vinext'
    Assert ((Get-FailureKind 'Error: listen EADDRINUSE: address already in use 127.0.0.1:5173') -eq 'port') 'puerto'
    Assert ((Get-FailureKind 'SyntaxError: Unexpected token') -eq 'other') 'otro'
  }

  Test 'detecta archivos que OneDrive tiene solo en la nube (atributo Offline)' {
    $dir = Join-Path $work 'node_modules\paquete'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $file = Join-Path $dir 'package.json'
    Set-Content -LiteralPath $file -Value '{}'
    Assert (-not (Test-Broken (Join-Path $work 'node_modules'))) 'una carpeta normal no está rota'
    attrib +O $file
    Assert ((Get-CloudOnly (Join-Path $work 'node_modules')).Count -eq 1) 'cuenta el archivo en la nube'
    Assert (Test-Broken (Join-Path $work 'node_modules')) 'la carpeta cuenta como rota'
    Assert ((Get-CloudOnly $file).Count -eq 1) 'también un archivo suelto'
    Assert ((Get-CloudOnly (Join-Path $work 'no-existe')).Count -eq 0) 'una ruta que no existe no es un problema'
    attrib -O $file
  }

  Test 'tras detectar un archivo en la nube, la misma carpeta se puede apartar (el recorrido no deja nada abierto)' {
    $nm = Join-Path $work 'nm-apartar'
    foreach ($d in 'a\b\c', 'a\b\d', 'e') { New-Item -ItemType Directory -Force -Path (Join-Path $nm $d) | Out-Null }
    $first = Join-Path $nm 'a\b\c\primero.json'; Set-Content -LiteralPath $first -Value '{}'
    foreach ($i in 1..30) { Set-Content -LiteralPath (Join-Path $nm ('a\b\d\f' + $i + '.js')) -Value $i; Set-Content -LiteralPath (Join-Path $nm ('e\g' + $i + '.js')) -Value $i }
    attrib +O $first
    Assert (Test-Broken $nm) 'la detecta rota (y sale al primer archivo)'
    attrib -O $first
    Move-Aside $nm 'nm-apartada'
    Assert (Test-Path -LiteralPath (Join-Path $work 'nm-apartada')) 'se ha podido apartar a la primera'
    Remove-Item -LiteralPath (Join-Path $work 'nm-apartada') -Recurse -Force
  }

  Test 'pedir un archivo a OneDrive: legible sigue adelante, ilegible se informa' {
    $ok = Join-Path $work 'legible.txt'; Set-Content -LiteralPath $ok -Value 'hola'
    $busy = Join-Path $work 'ocupado.txt'; Set-Content -LiteralPath $busy -Value 'hola'
    $lock = [IO.File]::Open($busy, 'Open', 'ReadWrite', 'None'); $script:locks += $lock
    $left = @(Restore-FromCloud @($ok, $busy))
    Assert ($left.Count -eq 1 -and $left[0] -eq $busy) 'solo el bloqueado queda sin leer'
  }

  Test 'datos en la nube y sin OneDrive: avisa, no repara y no toca nada' {
    $data = Join-Path $work '.wrangler\state\v3\d1'
    New-Item -ItemType Directory -Force -Path $data | Out-Null
    $db = Join-Path $data 'base.sqlite'; Set-Content -LiteralPath $db -Value 'datos'
    attrib +O $db
    $lock = [IO.File]::Open($db, 'Open', 'ReadWrite', 'None'); $script:locks += $lock
    $script:canRepair = $true
    $message = $null
    try { Assert-Local } catch { $message = $_.Exception.Message }
    Assert ($message -like 'Algunos archivos de tus datos*') ('mensaje: ' + $message)
    Assert ($message -like '*No se ha tocado nada*') 'promete no tocar nada'
    Assert (-not $script:canRepair) 'no ofrece la reparación a fondo'
    $lock.Dispose(); $script:locks = @($script:locks | Where-Object { $_ -ne $lock })
    Assert ((Get-Content -LiteralPath $db -Raw).Trim() -eq 'datos') 'el archivo sigue igual'
    attrib -O $db
    $script:canRepair = $true
    Assert-Local
    Assert $script:canRepair 'con los datos en el PC arranca'
  }

  Test 'el bloqueo huérfano de vinext se borra si su PID ya no es node' {
    $lockDir = Join-Path $work '.vinext\dev'; New-Item -ItemType Directory -Force -Path $lockDir | Out-Null
    $lockFile = Join-Path $lockDir 'lock.json'
    Set-Content -LiteralPath $lockFile -Value ('{"pid":' + $PID + '}')
    Clear-StaleVinextLock
    Assert (-not (Test-Path -LiteralPath $lockFile)) 'el PID es de PowerShell: se borra'
    $node = Start-Process -FilePath (Find-Node).Exe -ArgumentList @('-e', 'setTimeout(()=>{},20000)') -PassThru -WindowStyle Hidden
    try {
      Set-Content -LiteralPath $lockFile -Value ('{"pid":' + $node.Id + '}')
      Clear-StaleVinextLock
      Assert (Test-Path -LiteralPath $lockFile) 'un node vivo puede ser un NEXUS de verdad: se conserva'
      Clear-StaleVinextLock -Force
      Assert (-not (Test-Path -LiteralPath $lockFile)) 'con -Force (tras un intento fallido) se borra'
    } finally { Stop-Process -Id $node.Id -Force -ErrorAction SilentlyContinue }
  }

  Test 'solo se paran procesos de NEXUS' {
    New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
    Set-Content -LiteralPath (Join-Path $stateDir 'server.pid') -Value '4242'
    Assert (Test-OwnProcess ([pscustomobject]@{ ProcessId = 4242; ParentProcessId = 1; Name = 'node.exe'; CommandLine = 'node' })) 'el servidor apuntado'
    Assert (Test-OwnProcess ([pscustomobject]@{ ProcessId = 7; ParentProcessId = 4242; Name = 'workerd.exe'; CommandLine = '' })) 'un hijo del servidor'
    Assert (Test-OwnProcess ([pscustomobject]@{ ProcessId = 8; ParentProcessId = 1; Name = 'node.exe'; CommandLine = 'node.exe scripts/run-framework.mjs dev --host 127.0.0.1 --port 59999' })) 'un vinext de este puerto'
    Assert (Test-OwnProcess ([pscustomobject]@{ ProcessId = 9; ParentProcessId = 1; Name = 'workerd.exe'; CommandLine = ($work + '\node_modules\workerd.exe serve') })) 'un workerd de esta carpeta'
    Assert (-not (Test-OwnProcess ([pscustomobject]@{ ProcessId = 10; ParentProcessId = 1; Name = 'node.exe'; CommandLine = 'node otro-proyecto/server.js --port 3000' }))) 'otro node'
    Assert (-not (Test-OwnProcess ([pscustomobject]@{ ProcessId = 11; ParentProcessId = 1; Name = 'svchost.exe'; CommandLine = 'svchost -k netsvcs' }))) 'un proceso de Windows'
    Assert (-not (Test-OwnProcess $null)) 'nada'
  }

  Test 'los huérfanos de esta carpeta se paran (bloqueaban node_modules) y los de otra no' {
    $nodeExe = (Find-Node).Exe
    $mine = Join-Path $work 'node_modules\@cloudflare\workerd-windows-64\bin'
    $other = Join-Path $work 'otra-carpeta\node_modules\@cloudflare\workerd-windows-64\bin'
    New-Item -ItemType Directory -Force -Path $mine, $other | Out-Null
    Copy-Item -LiteralPath $nodeExe -Destination (Join-Path $mine 'workerd.exe')
    Copy-Item -LiteralPath $nodeExe -Destination (Join-Path $other 'workerd.exe')
    $orphan = Start-Process -FilePath (Join-Path $mine 'workerd.exe') -ArgumentList @('-e', 'setTimeout(()=>{},30000)') -PassThru -WindowStyle Hidden
    $stranger = Start-Process -FilePath (Join-Path $other 'workerd.exe') -ArgumentList @('-e', 'setTimeout(()=>{},30000)') -PassThru -WindowStyle Hidden
    try {
      Start-Sleep -Milliseconds 800
      Set-Content -LiteralPath (Join-Path $stateDir 'server.pid') -Value '1'
      Stop-Orphans
      Assert (-not (Get-Process -Id $orphan.Id -ErrorAction SilentlyContinue)) 'el huérfano de esta carpeta se ha parado'
      Assert ([bool](Get-Process -Id $stranger.Id -ErrorAction SilentlyContinue)) 'el de otra carpeta sigue vivo'
      Move-Aside (Join-Path $work 'node_modules') 'node_modules.roto-prueba'
      Assert (Test-Path -LiteralPath (Join-Path $work 'node_modules.roto-prueba')) 'sin el huérfano, la carpeta se aparta'
    } finally {
      Stop-Process -Id $orphan.Id, $stranger.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 500
      Remove-Item -LiteralPath (Join-Path $work 'node_modules.roto-prueba'), (Join-Path $work 'otra-carpeta') -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  Test 'un puerto ocupado por otro programa se avisa sin cerrarlo' {
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    try {
      Set-Content -LiteralPath (Join-Path $stateDir 'server.pid') -Value '1'
      $script:canRepair = $true
      $message = $null
      try { Clear-Port } catch { $message = $_.Exception.Message }
      Assert ($message -like ('El puerto ' + $Port + ' lo está usando otro programa*')) ('mensaje: ' + $message)
      Assert (-not $script:canRepair) 'no ofrece la reparación a fondo'
      Assert ($null -ne (Get-PortOwner)) 'el programa sigue escuchando'
    } finally { $listener.Stop() }
    Assert ($null -eq (Get-PortOwner)) 'puerto libre'
    $script:canRepair = $true
    Clear-Port
  }

  Test 'Node: versión real, rutas que no existen y el instalado en el sistema' {
    $found = Find-Node
    Assert ($found -and $found.Version -ge [version]'22.13') 'hay un Node válido'
    Assert ($null -eq (Get-NodeVersion (Join-Path $work 'no-existe\node.exe'))) 'una ruta falsa no tiene versión'
    $ok = 0; for ($i = 0; $i -lt 10; $i++) { if (Get-NodeVersion $found.Exe) { $ok++ } }
    Assert ($ok -eq 10) ('la versión se lee siempre (' + $ok + '/10)')
    $script:NodePath = Join-Path $work 'no-existe\node.exe'
    Assert ((Find-Node).Exe -eq $found.Exe) 'una ruta forzada que no sirve cae a la de siempre'
    $script:NodePath = ''
    $npm = Find-Npm $found.Exe
    Assert ($npm -and (Test-Path -LiteralPath $npm.Cli)) 'hay npm para repararse'
  }

  Test 'las copias rotas apartadas en una reparación se borran solas' {
    $aside = Join-Path $work 'node_modules.roto-20261208-000000'
    New-Item -ItemType Directory -Force -Path (Join-Path $aside 'x') | Out-Null
    Set-Content -LiteralPath (Join-Path $aside 'x\a.js') -Value '1'
    Remove-Aside
    for ($i = 0; $i -lt 40 -and (Test-Path -LiteralPath $aside); $i++) { Start-Sleep -Milliseconds 250 }
    Assert (-not (Test-Path -LiteralPath $aside)) 'se ha borrado'
  }

  Test 'el registro se escribe en UTF-8 con tildes' {
    Write-Log 'Reparación de prueba: ñandú'
    Assert ((Get-Content -LiteralPath $logFile -Encoding UTF8 -Raw) -like '*Reparación de prueba: ñandú*') 'tildes intactas'
  }
} finally {
  foreach ($l in $locks) { try { $l.Dispose() } catch { } }
  Get-ChildItem -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object { try { $_.Attributes = 'Normal' } catch { } }
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output ([string]$script:passed + ' pruebas del lanzador superadas.')
