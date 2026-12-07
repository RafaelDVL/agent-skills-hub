@echo off
title Agent Skills Hub
cd /d "%~dp0"
node "%~dp0bin\cli.mjs" %*
if errorlevel 1 (
  echo.
  echo Ocorreu um erro ao iniciar o Agent Skills Hub.
  pause
)
