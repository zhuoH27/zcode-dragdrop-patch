@echo off
rem ZCode Drag-Folder-to-Sidebar Patch - Uninstall (double-click)
rem Messages are ASCII-only on purpose (GBK console safety). See README.txt for Chinese docs.
rem Set ZDP_NOPAUSE=1 to skip pause (unattended / AI-agent use).
setlocal EnableExtensions
cd /d "%~dp0"

set "ZCODE_EXE="
for %%P in (
  "%ProgramFiles%\ZCode\ZCode.exe"
  "%ProgramFiles(x86)%\ZCode\ZCode.exe"
  "%LocalAppData%\Programs\ZCode\ZCode.exe"
  "D:\Program Files\ZCode\ZCode.exe"
  "E:\Program Files\ZCode\ZCode.exe"
) do if not defined ZCODE_EXE if exist "%%~P" set "ZCODE_EXE=%%~P"

if not defined ZCODE_EXE goto :manual
goto :run

:manual
echo [X] ZCode.exe not found in common locations.
echo     Drag ZCode.exe into this window, then press Enter:
set /p "ZCODE_EXE=Path: "

:run
if not exist "%ZCODE_EXE%" (
  echo [X] Invalid ZCode.exe path: "%ZCODE_EXE%"
  if not defined ZDP_NOPAUSE pause
  exit /b 1
)
for %%I in ("%ZCODE_EXE%") do set "ZCODE_ROOT=%%~dpI"
set "ZCODE_ROOT=%ZCODE_ROOT:~0,-1%"
echo [i] ZCode root: %ZCODE_ROOT%

set "ELECTRON_RUN_AS_NODE=1"
"%ZCODE_EXE%" "%~dp0tools\patch-core.cjs" uninstall
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo [X] Uninstall failed ^(code %RC%^).
  echo     If Node.js is installed you can retry with:
  echo     node "%~dp0tools\patch-core.cjs" uninstall
)
echo.
if not defined ZDP_NOPAUSE pause
exit /b %RC%
