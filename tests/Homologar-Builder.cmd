@echo off
setlocal
cd /d "%~dp0.."
set "PYTHONPATH=%CD%;%CD%\outputs\stage3-pw"
set "STAGE6_WORK=%CD%\outputs\stage6-delivery"
set "STAGE6_BUNDLE=%CD%\outputs\builder-stage6-validated"
set "NEXT_TELEMETRY_DISABLED=1"
.venv-sdk\Scripts\python.exe scripts\builder_release.py verify "%STAGE6_BUNDLE%" || exit /b 1
.venv-sdk\Scripts\python.exe tests\builder_stage6_manual.py %*
if errorlevel 1 pause

