@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\dotenv (
  call npm ci
  if errorlevel 1 exit /b 1
)
node setup-teacher.mjs
pause
