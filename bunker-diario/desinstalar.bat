@echo off
chcp 65001 >nul
setlocal
title Bunker Diario - desinstalar

echo Esto cerrara Bunker Diario y lo quitara del arranque.
echo Tus datos (racha, historial, fotos) se conservan en %LOCALAPPDATA%\BunkerDiario
choice /m "Continuar"
if errorlevel 2 exit /b 0

for /l %%i in (1,1,5) do (
    taskkill /f /im BunkerDiario.exe >nul 2>&1
    ping -n 2 127.0.0.1 >nul
)

reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v BunkerDiario /f >nul 2>&1

rem Si el programa dejo desactivado el Administrador de tareas, lo restaura.
reg query "HKCU\Software\BunkerDiario" /v AdminDesactivado 2>nul | find "0x1" >nul
if not errorlevel 1 (
    reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Policies\System" /v DisableTaskMgr /f >nul 2>&1
    reg add "HKCU\Software\BunkerDiario" /v AdminDesactivado /t REG_DWORD /d 0 /f >nul
)

rem Deshace los ajustes de administrador de instalar.bat: el permiso sobre la clave de politica
rem y la regla del Firewall (pide permiso de administrador).
for /f "usebackq delims=" %%s in (`powershell -NoProfile -Command "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value"`) do set "SID=%%s"
if exist "%~dp0BunkerDiario.exe" powershell -NoProfile -Command "try { Start-Process -FilePath '%~dp0BunkerDiario.exe' -ArgumentList '--deshacer %SID%' -Verb RunAs -Wait } catch {}" >nul 2>&1

echo.
echo Bunker Diario desinstalado.
timeout /t 5 >nul
