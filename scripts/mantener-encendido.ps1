<#
  Mantiene el bot encendido: lo arranca y, si se cae, lo vuelve a arrancar.

  Uso:   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\mantener-encendido.ps1
  Parar: Ctrl+C en esta ventana (o cerrarla).
  Para dejarlo siempre encendido sin ventana, usa scripts\arranque-automatico.ps1, que lanza este vigía
  desde una tarea programada.

  - Solo puede haber un vigía por carpeta: un segundo sale sin hacer nada (la tarea programada lo
    lanza cada 5 minutos por si el primero ha muerto).
  - Mientras vive, pide a Windows que no suspenda el PC por inactividad (con el PC suspendido el bot
    no responde). No cambia ningún ajuste: al cerrarse el vigía, Windows vuelve a lo de siempre.
    Con -PermitirSuspension no lo pide.

  - Código de salida 0 del bot: se pidió parar. No se reinicia.
  - Código 2: hay que arreglar algo antes (archivo .env, token, otro bot ya en marcha). No se reinicia.
  - Cualquier otro: caída. Espera 5 s, luego 10, 20, 40... hasta 5 minutos, y lo reinicia.
    Si llevaba más de 10 minutos funcionando, la espera vuelve a empezar en 5 s.

  Todo lo que escribe el bot se guarda también en data\logs\bot-AAAA-MM-DD.log (se conservan 14 días).
  Este archivo se guarda en UTF-8 con BOM: Windows PowerShell 5.1 lo necesita para leer bien las tildes.
#>
param(
  [string]$Entrada = 'src/index.ts',
  [int]$EsperaInicial = 5,
  [int]$EsperaMaxima = 300,
  [int]$MaxReinicios = 0,
  [string]$CarpetaRegistro = '',
  [switch]$PermitirSuspension
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
if (-not $CarpetaRegistro) { $CarpetaRegistro = Join-Path $raiz 'data\logs' }
New-Item -ItemType Directory -Force $CarpetaRegistro | Out-Null

# Un solo vigía por carpeta y programa. El bloqueo es de Windows: si este proceso muere, se suelta solo.
$sha = [System.Security.Cryptography.SHA256]::Create()
$clave = ($raiz + '|' + $Entrada).ToLowerInvariant()
$huella = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($clave))).Replace('-', '').Substring(0, 16)
$nombreBloqueo = 'Local\NexusR-vigia-' + $huella
$bloqueo = New-Object System.Threading.Mutex($false, $nombreBloqueo)
$esElUnico = $false
try { $esElUnico = $bloqueo.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $esElUnico = $true }
if (-not $esElUnico) { Write-Host 'Ya hay un vigía cuidando de este bot: este no hace falta.'; exit 0 }

function Write-Aviso([string]$texto) {
  $linea = '{0} VIGIA {1}' -f (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'), $texto
  Write-Host $linea -ForegroundColor Cyan
  Add-Content -Path (Get-RutaRegistro) -Value $linea -Encoding UTF8
}

function Get-RutaRegistro { Join-Path $CarpetaRegistro ('bot-{0}.log' -f (Get-Date -Format 'yyyy-MM-dd')) }

function Remove-RegistrosViejos {
  $viejos = @(Get-ChildItem -Path $CarpetaRegistro -Filter 'bot-*.log' | Sort-Object Name -Descending | Select-Object -Skip 14)
  foreach ($archivo in $viejos) { Remove-Item $archivo.FullName -Force }
}

# ES_CONTINUOUS + ES_SYSTEM_REQUIRED: lo mismo que hace un reproductor de vídeo. Vale mientras viva este proceso.
function Set-PcDespierto {
  if ($PermitirSuspension) { return $false }
  try {
    if (-not ('NexusR.Energia' -as [type])) {
      Add-Type -Namespace NexusR -Name Energia -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
    }
    return ([NexusR.Energia]::SetThreadExecutionState([uint32]2147483649) -ne 0)
  } catch { return $false }
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host 'No encuentro Node.js. Instala la versión 24 o superior desde https://nodejs.org y vuelve a probar.' -ForegroundColor Red
  exit 2
}
$version = (& node --version | Out-String).Trim()
if ([int]($version.TrimStart('v').Split('.')[0]) -lt 24) {
  Write-Host "Node.js $version es demasiado antiguo: hace falta la versión 24 o superior." -ForegroundColor Red
  exit 2
}

if (-not $PermitirSuspension) {
  if (Set-PcDespierto) { Write-Aviso 'El PC no se suspenderá por inactividad mientras el bot esté encendido.' }
  else { Write-Aviso 'No se pudo pedir a Windows que no suspenda el PC: si se suspende, el bot dejará de responder hasta que despierte.' }
}

$espera = $EsperaInicial
$reinicios = 0
while ($true) {
  Remove-RegistrosViejos
  [void](Set-PcDespierto)
  Write-Aviso "Arrancando el bot (Node $version)"
  $inicio = Get-Date
  # La salida de errores se une a la normal dentro de cmd: así PowerShell 5.1 no la convierte en errores suyos.
  & cmd /c "node --env-file-if-exists=.env `"$Entrada`" 2>&1" | ForEach-Object {
    Write-Host $_
    Add-Content -Path (Get-RutaRegistro) -Value $_ -Encoding UTF8
  }
  $codigo = $LASTEXITCODE
  $minutos = [int]((Get-Date) - $inicio).TotalMinutes

  if ($codigo -eq 0) { Write-Aviso 'El bot se ha parado porque se le pidió. No se reinicia.'; exit 0 }
  if ($codigo -eq 2) { Write-Aviso 'El bot no puede arrancar hasta que se arregle lo que indica arriba. No se reinicia.'; exit 2 }

  $reinicios++
  if ($MaxReinicios -gt 0 -and $reinicios -gt $MaxReinicios) { Write-Aviso "El bot se ha caído $reinicios veces. Se deja de intentar."; exit 1 }
  if ($minutos -ge 10) { $espera = $EsperaInicial }
  Write-Aviso "El bot se ha caído (código $codigo) tras $minutos min. Se reinicia en $espera s."
  Start-Sleep -Seconds $espera
  $espera = [Math]::Min($espera * 2, $EsperaMaxima)
}
