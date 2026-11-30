@echo off
title TheViralZone Clipper (keep this window open)
cd /d "%~dp0"
".venv\Scripts\python.exe" -m clipper serve --process
pause
