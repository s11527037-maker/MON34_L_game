@echo off
REM Quiz Snakes and Ladders 3D (MON34 group L) - Windows launcher
REM Env vars: SNAKEQ_PORT (default 5130), SNAKEQ_NO_BROWSER=1 to skip opening the browser
setlocal
cd /d "%~dp0"
if not defined SNAKEQ_PORT set "SNAKEQ_PORT=5130"
REM Fall back to port 5150 when the chosen port is already listening
netstat -ano | findstr /R /C:":%SNAKEQ_PORT% .*LISTENING" >nul && (
  echo Port %SNAKEQ_PORT% is busy, switching to 5150
  set "SNAKEQ_PORT=5150"
)
set "PY=python"
where python >nul 2>nul || set "PY=py -3"
REM Install Flask only when it is missing
%PY% -c "import flask" 2>nul || (
  echo Installing Flask ...
  %PY% -m pip install -r requirements.txt || goto error
)
echo Quiz Snakes and Ladders 3D: http://127.0.0.1:%SNAKEQ_PORT%/  (close this window to stop the server)
if not defined SNAKEQ_NO_BROWSER start "" http://127.0.0.1:%SNAKEQ_PORT%/
%PY% app.py
exit /b %errorlevel%
:error
echo Python not found or package install failed. Install Python 3.10+ and check the network.
pause
exit /b 1
