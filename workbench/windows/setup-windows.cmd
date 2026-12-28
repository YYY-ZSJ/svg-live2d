@echo off
setlocal DisableDelayedExpansion
if not exist "%~dp0runtime\python\python.exe" (
  echo Please extract the complete Windows x64 archive before running Setup.
  if "%~1"=="" pause
  exit /b 1
)
"%~dp0runtime\python\python.exe" -B -X utf8 "%~dp0toolkit\setup_windows.py" %*
set "setup_result=%errorlevel%"
if "%~1"=="" pause
exit /b %setup_result%
