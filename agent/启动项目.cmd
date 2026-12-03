@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title 零碳园区智能体
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1"
set "exitCode=%errorlevel%"
echo.
if "%exitCode%"=="0" (
  echo 项目已启动：http://localhost:8080
) else (
  echo 启动失败，请查看上方错误信息。
)
echo.
pause
exit /b %exitCode%
