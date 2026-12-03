@echo off
cd /d "%~dp0"
echo Which account do you want to connect?
echo   1 = Instagram
echo   2 = YouTube
echo   3 = TikTok
set /p n="Type 1, 2 or 3 and press Enter: "
if "%n%"=="1" ".venv\Scripts\python.exe" -m clipper auth instagram
if "%n%"=="2" ".venv\Scripts\python.exe" -m clipper auth youtube
if "%n%"=="3" ".venv\Scripts\python.exe" -m clipper auth tiktok
pause
