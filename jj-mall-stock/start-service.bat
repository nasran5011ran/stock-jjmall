@echo off
title JJ-Mall Stock Service (PM2)
cd /d %~dp0
echo ==============================================
echo   Starting JJ-Mall Stock Service via PM2...
echo ==============================================
call pm2 resurrect
call pm2 status
echo.
echo Service is running in background at http://localhost:3000
pause
