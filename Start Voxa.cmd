@echo off
setlocal
cd /d "%~dp0"
title Voxa - Personal voice assistant
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 or later from https://nodejs.org/
  pause
  exit /b 1
)
if not exist "node_modules\ws\package.json" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
node.exe server/index.js --open
if errorlevel 1 goto failed
exit /b 0

:failed
echo Could not start Voxa. Please check the message above.
pause
exit /b 1

