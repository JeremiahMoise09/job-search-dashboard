@echo off
rem Opens Job Search in its own window. The small black window runs it: close that one to stop it.
cd /d "%~dp0"
title Job Search
rem If it is already running, just open another window.
curl -s -o nul http://localhost:4170/ && (start "" msedge --app=http://localhost:4170 & exit)
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start msedge --app=http://localhost:4170"
node server.js || pause
