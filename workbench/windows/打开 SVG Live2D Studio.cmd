@echo off
setlocal DisableDelayedExpansion
if not exist "%~dp0runtime\python\pythonw.exe" (
    echo Extract the whole ZIP first. You can also open index.html directly.
    pause
    exit /b 2
)
if not exist "%~dp0runtime\chromium\chrome.exe" goto setup
if not exist "%~dp0runtime\ffmpeg\ffmpeg.exe" goto setup
if not exist "%~dp0runtime\ffmpeg\ffprobe.exe" goto setup
if not exist "%~dp0runtime\python\Lib\site-packages\cv2\opencv_videoio_ffmpeg500_64.dll" goto setup
goto launch
:setup
echo Desktop components are missing. Run setup-windows.cmd to install them.
echo For offline browser editing, open index.html instead.
pause
exit /b 2
:launch
start "" "%~dp0runtime\python\pythonw.exe" -B -X utf8 "%~dp0toolkit\desktop.py"
