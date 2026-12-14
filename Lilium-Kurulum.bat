@echo off
chcp 65001 >nul
title Lilium kurulumu
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://lilium045.github.io/lilium/kur.ps1 | iex"
echo.
pause
