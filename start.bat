@echo off
chcp 65001 >nul
title ПОГРЕБКОФФ Карты - локальный сервер
start "" http://localhost:5544
node server.js
pause