@echo off
setlocal DisableDelayedExpansion
"%~dp0..\runtime\python\python.exe" -B -X utf8 "%~dp0..\toolkit\atelier.py" frames %*
if errorlevel 1 (
    pause
    exit /b 1
)
