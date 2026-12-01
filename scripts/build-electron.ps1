param([string]$Python = '.venv-sdk\Scripts\python.exe')
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar dependências Electron.' }
    & "$PSScriptRoot/build-builder.ps1"
    & "$PSScriptRoot/build-electron-backend.ps1" -Python $Python
    & npm.cmd run dist:windows
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar instalador Electron.' }
} finally { Pop-Location }
