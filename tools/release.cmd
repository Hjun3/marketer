@echo off
chcp 65001 >nul
rem Shotplan.exe 안의 Node로 tools\release.mjs 를 실행한다. 다른 위치의 exe를 쓰려면 SHOTPLAN_EXE 를 지정.
setlocal
if "%SHOTPLAN_EXE%"=="" set "SHOTPLAN_EXE=%~dp0..\..\Shotplan-Team-0.6.0\Shotplan.exe"
if not exist "%SHOTPLAN_EXE%" (
  echo Shotplan.exe 를 찾을 수 없습니다: %SHOTPLAN_EXE%
  exit /b 1
)
set ELECTRON_RUN_AS_NODE=1
"%SHOTPLAN_EXE%" "%~dp0release.mjs" %*
endlocal
