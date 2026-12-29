@echo off
rem  Propeller Bench in a window of its own: no tabs and no address bar, and none on the windows you detach.
rem  Keep this file beside Propeller_Bench.html. Settings and files are the same as when the page is opened in Chrome.
rem  It uses Google Chrome, or Microsoft Edge if there is no Chrome. With neither, the page just opens in your browser.
setlocal DisableDelayedExpansion
set "PAGE=%~dp0Propeller_Bench.html"
if not exist "%PAGE%" (
  echo Propeller_Bench.html is not in this folder. Keep the two files together.
  echo If you started this from inside the zip file, extract the zip first.
  pause
  exit /b 1
)
set "APP="
call :find chrome.exe
if not defined APP call :find msedge.exe
if not defined APP (
  start "" "%PAGE%"
  exit /b 0
)
rem  The page's address. Chrome takes no --app address that is not plain ASCII (it opens an empty window), so every byte
rem  of the path that is not a letter, a digit or one of / : . _ - ~ is written %XX, in UTF-8: a folder or a user name
rem  with an accent, or in another script, opens like any other. PowerShell (part of Windows) makes the address and
rem  starts the browser with it (no percent sign passes through this file), and says so.
set "DONE="
for /f "usebackq delims=" %%U in (`powershell -NoLogo -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=$env:PAGE.Replace('\','/'); $u=-join([Text.Encoding]::UTF8.GetBytes($p)|ForEach-Object{if($_ -lt 128 -and 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/:._-~'.IndexOf([char]$_) -ge 0){[char]$_}else{'%%{0:X2}' -f $_}}); if($u.StartsWith('//')){$u='file:'+$u}else{$u='file:///'+$u}; Start-Process -FilePath $env:APP -ArgumentList ('--app='+$u); 'started'" 2^>nul`) do set "DONE=%%U"
if "%DONE%"=="started" exit /b 0
rem  (PowerShell did not do it: the address made here - right for a path in plain letters)
setlocal EnableDelayedExpansion
set "U=!PAGE:%%=%%25!"
set "U=!U:\=/!"
set "U=!U: =%%20!"
set "U=!U:#=%%23!"
if "!U:~0,2!"=="//" (set "U=file:!U!") else (set "U=file:///!U!")
start "" "!APP!" --app="!U!"
exit /b 0

:find
rem  (the line's text up to REG_SZ is not the same in every language of Windows)
for %%R in (HKCU HKLM) do if not defined APP call :look %%R %1
exit /b 0

:look
set "L="
for /f "delims=" %%A in ('reg query "%1\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%2" /ve 2^>nul ^| find "REG_SZ"') do set "L=%%A"
if not defined L exit /b 0
set "L=%L:*REG_SZ=%"
for /f "tokens=* delims= " %%A in ("%L%") do set "L=%%~A"
if exist "%L%" set "APP=%L%"
exit /b 0
