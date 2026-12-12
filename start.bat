@echo off
REM pretrain studio launcher for Windows. Uses .venv if present.
cd /d "%~dp0"
if exist .venv\Scripts\python.exe (
  .venv\Scripts\python.exe run.py %*
) else (
  python run.py %*
)
pause
