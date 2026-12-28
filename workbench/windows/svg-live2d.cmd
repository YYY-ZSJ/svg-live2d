@echo off
setlocal DisableDelayedExpansion
set "kit_python=%~dp0runtime\python\python.exe"
if not exist "%kit_python%" (
    echo Extract the complete Windows x64 toolkit ZIP before running this launcher.
    if "%~1"=="" pause
    exit /b 2
)
"%kit_python%" -X utf8 -B "%~dp0toolkit\atelier.py" %*
exit /b %errorlevel%
