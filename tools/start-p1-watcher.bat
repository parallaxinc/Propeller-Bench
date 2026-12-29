@echo off
rem Runs every p1jobs\*.binary on the P1 (via p1run.py) and writes its output to p1jobs\NAME.txt.
rem The P1 is on COM6: change the port below if it moves.
rem Leave this window open while Claude is running P1 benches. Ctrl+C or close the window to stop.
title P1 bench watcher
cd /d "%~dp0"
if not exist p1jobs mkdir p1jobs
where python >nul 2>nul
if %errorlevel%==0 (
  python p1run.py --watch p1jobs --port COM6
) else (
  py p1run.py --watch p1jobs --port COM6
)
echo.
echo The watcher stopped. Double-click start-p1-watcher.bat to start it again.
pause
