@echo off
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Instalando dependencias, aguarde...
  call npm install
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo Nao foi possivel baixar o Electron. Confira a internet e se o Node.js esta instalado.
  pause
  exit /b 1
)
start "" "node_modules\electron\dist\electron.exe" .
