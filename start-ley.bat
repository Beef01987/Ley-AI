@echo off
title LEY Launcher
cd /d "%~dp0"

echo Starting LEY FastAPI Backend on http://127.0.0.1:8000...
start "LEY Backend" /min cmd /k "cd /d "%~dp0backend" && call venv\Scripts\activate.bat && uvicorn app.main:app --port 8000"

echo Waiting for backend to become ready...
:waitloop
powershell -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 (
    timeout /t 1 /nobreak >nul
    goto waitloop
)

echo Backend is online! Launching LEY Desktop...
start "" "%~dp0ley-ai\release\win-unpacked\LEY.exe"
exit