@echo off
cd /d "%~dp0"
title ПОГРЕБКОФФ Электрички
echo ОТКРЫВАЙ: http://localhost:5566
start "" http://localhost:5566
node server.js
pause