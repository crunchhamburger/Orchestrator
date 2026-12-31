@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
set "OFFICE_DIR=%LOCALAPPDATA%\Agent Office"
set "NODE=%OFFICE_DIR%\node-v24.24.0-win-x64\node.exe"
if exist "%NODE%" goto start
echo Installing the private Node.js 24 runtime in your Windows user folder.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $root=$env:OFFICE_DIR; [IO.Directory]::CreateDirectory($root) | Out-Null; $zip=Join-Path $root 'node-v24.24.0-win-x64.zip'; Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip' -OutFile $zip; if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc') { throw 'Node checksum mismatch' }; Expand-Archive -LiteralPath $zip -DestinationPath $root -Force"
if errorlevel 1 goto failed
:start
set "NODE_OPTIONS="
set "NODE_PATH="
"%NODE%" "%~dp0windows\station.mjs"
if errorlevel 1 goto failed
exit /b 0
:failed
echo Qwen is offline. Check the message above.
pause
exit /b 1
