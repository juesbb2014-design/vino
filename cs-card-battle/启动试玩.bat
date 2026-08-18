@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel%==0 (
  node serve.js
  goto :end
)
echo [未找到 Node.js，改用 Python 启动]
ping -n 3 127.0.0.1 >nul
start "" http://localhost:8000
python -m http.server 8000
:end
pause
