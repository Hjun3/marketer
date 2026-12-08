@echo off
rem Runs tools\release.mjs with the Node built into Shotplan.exe. Set SHOTPLAN_EXE to use another exe.
setlocal
if "%SHOTPLAN_EXE%"=="" set "SHOTPLAN_EXE=%~dp0..\..\Shotplan-Team-0.6.0\Shotplan.exe"
if not exist "%SHOTPLAN_EXE%" (
  echo Shotplan.exe not found: %SHOTPLAN_EXE%
  exit /b 1
)
set ELECTRON_RUN_AS_NODE=1
"%SHOTPLAN_EXE%" "%~dp0release.mjs" %*
endlocal
