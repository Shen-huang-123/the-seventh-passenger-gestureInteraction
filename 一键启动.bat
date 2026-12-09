@echo off
setlocal
title The Seventh Passenger - Server
where node.exe >nul 2>&1
if errorlevel 1 (
    echo Node.js is required. Install it from https://nodejs.org/ and try again.
    pause
    exit /b 1
)
node.exe "%~dp0server.cjs" --lan
set "SERVER_EXIT=%ERRORLEVEL%"
pause
exit /b %SERVER_EXIT%
