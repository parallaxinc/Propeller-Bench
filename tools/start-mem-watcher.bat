@echo off
rem Runs every memjobs\NAME.job.json on the board (via propmem.py) and writes memjobs\NAME.result.txt.
rem The P1 is on COM6: change the port below if it moves. Needs p1run.py and p1mem.binary in this folder.
rem Leave this window open while Claude is testing the memory tools. Ctrl+C or close the window to stop.
title Propeller memory watcher
cd /d "%~dp0"
if not exist memjobs mkdir memjobs
where python >nul 2>nul
if %errorlevel%==0 (
  python propmem.py --watch memjobs --port COM6
) else (
  py propmem.py --watch memjobs --port COM6
)
echo.
echo The watcher stopped. Double-click start-mem-watcher.bat to start it again.
pause
