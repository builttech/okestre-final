param([string]$Python = ".venv-sdk\Scripts\python.exe", [string]$OutputDirectory = "outputs/electron-backend", [string]$BrowserDirectory = "outputs/desktop-browser", [switch]$UsePreparedMonaco)
$ErrorActionPreference = "Stop"
$projectDirectory = Split-Path -Parent $PSScriptRoot
Push-Location $projectDirectory
try {
    $desktopExecutable = [IO.Path]::GetFullPath((Join-Path $projectDirectory "$OutputDirectory/OkestreBackend/OkestreBackend.exe"))
    $runningDesktop = Get-Process OkestreBackend -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $desktopExecutable }
    if ($runningDesktop) { throw "Feche o Okestre Desktop antes de atualizar a pasta oficial. Os dados em LOCALAPPDATA permanecem preservados." }
    if ($UsePreparedMonaco) {
        $monaco = Join-Path $projectDirectory "gitide_server/static/vendor/monaco"
        $pkg = Get-Content -Raw -LiteralPath (Join-Path $monaco "package.json") | ConvertFrom-Json
        if ($pkg.version -ne "0.55.1" -or -not (Test-Path -LiteralPath (Join-Path $monaco "vs/loader.js"))) { throw "Monaco local indisponivel ou incompativel." }
        Write-Output "Workspace Monaco local: $($pkg.version)"
    } else { & "$PSScriptRoot/prepare-workspace-monaco.ps1" }
    & npm.cmd run build:documents
    if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar o editor de documentos." }
    $dataArguments = @()
    Get-ChildItem -LiteralPath $projectDirectory -File -Filter '*.md' | ForEach-Object {
        $dataArguments += @('--add-data', ($_.FullName + ';.'))
    }
    $brandIcon = Join-Path $projectDirectory 'resources/brand/okestre.ico'
    $brandData = (Join-Path $projectDirectory 'resources/brand') + ';resources/brand'
    $browserPath = [IO.Path]::GetFullPath((Join-Path $projectDirectory $BrowserDirectory))
    if (-not (Test-Path -LiteralPath $browserPath)) { throw "Instale Chromium: PLAYWRIGHT_BROWSERS_PATH=$browserPath python -m playwright install chromium --only-shell" }
    $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
    & $Python -m PyInstaller --icon $brandIcon --add-data $brandData --noconfirm --console --onedir --name OkestreBackend `
        --distpath $OutputDirectory --workpath "$OutputDirectory/build" --specpath $OutputDirectory `
        --exclude-module webview --exclude-module pythonnet --exclude-module clr_loader `
        --collect-all playwright --collect-all agents --collect-submodules gitide_server.ai `
        --collect-data mcp --collect-all markitdown --collect-all magika --collect-all openai `
        --collect-all pypdfium2 --collect-all pypdfium2_raw --collect-data docx `
        --hidden-import win32crypt `
        --hidden-import uvicorn.logging --hidden-import uvicorn.loops.auto --hidden-import uvicorn.protocols.http.auto `
        --hidden-import uvicorn.protocols.websockets.auto --hidden-import uvicorn.lifespan.on `
        --hidden-import psycopg2 --hidden-import pymysql --hidden-import pglast --collect-submodules sqlglot --collect-submodules mcp.client `
        --add-data "$projectDirectory/okestre_desktop/ui;okestre_desktop/ui" `
        --add-data "$projectDirectory/gitide_server/static;gitide_server/static" `
        --add-data "$projectDirectory/gitide_server/templates;gitide_server/templates" @dataArguments okestre-electron-backend.py
    if ($LASTEXITCODE -ne 0) { throw "Falha ao empacotar Okestre Desktop completo." }
    Copy-Item DESKTOP.md "$OutputDirectory/OkestreBackend/LEIA-ME.md"
    New-Item -ItemType Directory -Path "$OutputDirectory/OkestreBackend/_internal/ms-playwright" -Force | Out-Null
    Get-ChildItem -LiteralPath $browserPath | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination "$OutputDirectory/OkestreBackend/_internal/ms-playwright" -Recurse -Force }
    New-Item -ItemType Directory -Path "$OutputDirectory/OkestreBackend/_internal/frontend-runtime" -Force | Out-Null
    Copy-Item -LiteralPath $nodePath -Destination "$OutputDirectory/OkestreBackend/_internal/frontend-runtime/node.exe" -Force
    Copy-Item -LiteralPath (Join-Path (Split-Path $nodePath) 'node_modules/npm') -Destination "$OutputDirectory/OkestreBackend/_internal/frontend-runtime/npm" -Recurse -Force

    Write-Output "Backend: $OutputDirectory/OkestreBackend/OkestreBackend.exe"
} finally { Pop-Location }

