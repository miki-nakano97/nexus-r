@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Bunker Diario - instalar

set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
    echo No se encuentra csc.exe de .NET Framework 4.
    pause
    exit /b 1
)

echo Cerrando instancias anteriores (principal y vigilante)...
for /l %%i in (1,1,5) do (
    taskkill /f /im BunkerDiario.exe >nul 2>&1
    ping -n 2 127.0.0.1 >nul
)

echo Compilando BunkerDiario.cs...
"%CSC%" /nologo /target:winexe /optimize+ /platform:anycpu /out:BunkerDiario.exe ^
    /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Security.dll ^
    BunkerDiario.cs
if errorlevel 1 (
    echo.
    echo La compilacion ha fallado.
    pause
    exit /b 1
)

echo Quitando la marca de "descargado de Internet" (evita el aviso de SmartScreen)...
powershell -NoProfile -Command "Unblock-File -LiteralPath '%~dp0BunkerDiario.exe'" >nul 2>&1

rem Control inteligente de aplicaciones (Smart App Control) bloquea cualquier .exe sin firma
rem de una autoridad reconocida, sin excepciones. Si esta activado, no tiene sentido seguir.
reg query "HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy" /v VerifiedAndReputablePolicyState 2>nul | find "0x1" >nul
if not errorlevel 1 (
    echo.
    echo  ATENCION: "Control inteligente de aplicaciones" esta ACTIVADO en este Windows.
    echo  Bloquea cualquier programa sin firma digital comercial, aunque sea inofensivo,
    echo  y no admite excepciones. Bunker Diario no podra arrancar mientras este activo.
    echo.
    echo  Para desactivarlo: Seguridad de Windows ^> Control de aplicaciones y del explorador
    echo  ^> Configuracion de Control inteligente de aplicaciones ^> Desactivado.
    echo  El antivirus de Defender y SmartScreen siguen funcionando.
    echo.
    echo  Despues vuelve a ejecutar instalar.bat.
    pause
    exit /b 1
)

rem Ajustes con permiso de administrador (solo si faltan, asi no pregunta en cada reinstalacion):
rem  - permiso para que TU usuario escriba la clave de politica que desactiva el Administrador de tareas
rem  - regla del Firewall para las fotos con el movil (solo este exe, solo redes privadas)
set "POL=HKCU\Software\Microsoft\Windows\CurrentVersion\Policies\System"
set "PREPARAR=0"
netsh advfirewall firewall show rule name=BunkerDiarioFotos >nul 2>&1 || set "PREPARAR=1"
reg add "%POL%" /v BunkerDiarioPrueba /t REG_DWORD /d 0 /f >nul 2>&1 && reg delete "%POL%" /v BunkerDiarioPrueba /f >nul 2>&1 || set "PREPARAR=1"
if "%PREPARAR%"=="0" goto :preparado

for /f "usebackq delims=" %%s in (`powershell -NoProfile -Command "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value"`) do set "SID=%%s"
echo.
echo Windows te pedira permiso de administrador UNA sola vez para:
echo   - dejar que el bunker desactive el Administrador de tareas mientras esta activo
echo   - permitir las fotos desde el movil en tu red privada
powershell -NoProfile -Command "try { $p = Start-Process -FilePath '%~dp0BunkerDiario.exe' -ArgumentList '--preparar %SID%' -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { exit 99 }"
set "R=%errorlevel%"
if "%R%"=="0" echo   Hecho.
if "%R%"=="99" echo   Sin permiso: todo funciona, pero el Administrador de tareas no se bloqueara.
if not "%R%"=="0" if not "%R%"=="99" echo   Algun ajuste fallo. Mira %LOCALAPPDATA%\BunkerDiario\errores.log
echo.
:preparado

echo Anadiendo al arranque de Windows...
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v BunkerDiario /t REG_SZ /d "\"%~dp0BunkerDiario.exe\" --inicio" /f >nul

echo Iniciando Bunker Diario...
start "" "%~dp0BunkerDiario.exe"

echo.
echo Listo. Bunker Diario esta en la bandeja del sistema.
echo Datos y configuracion: %LOCALAPPDATA%\BunkerDiario
timeout /t 5 >nul
