@echo off
set ELECTRON_RUN_AS_NODE=
set "APPDIR=%~dp0"
if exist "%APPDIR%runtime\electron.exe" (
  start "" "%APPDIR%runtime\electron.exe" "%APPDIR:~0,-1%"
) else if exist "%APPDIR%node_modules\electron\dist\electron.exe" (
  start "" "%APPDIR%node_modules\electron\dist\electron.exe" "%APPDIR:~0,-1%"
) else (
  echo 未找到 Electron 运行时。请先运行 npm install，或将 Electron 运行时放入 runtime 目录。
  pause
)
