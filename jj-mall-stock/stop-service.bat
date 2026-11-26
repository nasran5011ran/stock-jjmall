@echo off
title JJ-Mall Stock Service (PM2)
cd /d %~dp0
echo ==============================================
echo   Stopping JJ-Mall Stock Service...
echo ==============================================
call pm2 stop stock-jjmall
call pm2 status
echo.
pause
