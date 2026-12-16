@echo off
rem Double-click to start the dashboard in its own window. Close the black window to stop it.
cd /d "%~dp0"
title Job Search Dashboard
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start msedge --app=http://localhost:4170"
node server.js
pause
