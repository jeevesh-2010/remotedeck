@echo off
title RemoteDeck Companion
cd /d "%~dp0"
if exist ".venv\Scripts\pythonw.exe" (
    start "" /d "%~dp0" ".venv\Scripts\pythonw.exe" "remotedeck\main.py"
    exit /b 0
)
if exist ".venv\Scripts\python.exe" (
    start "" /d "%~dp0" ".venv\Scripts\python.exe" "remotedeck\main.py"
    exit /b 0
)
echo Virtual environment (.venv) not found in:
echo %~dp0
echo.
echo Run Step 1 first:
echo   python -m venv .venv
echo   .venv\Scripts\python.exe -m pip install -r requirements.txt
echo.
pause
