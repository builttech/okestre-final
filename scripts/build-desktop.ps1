param([string]$Python = ".venv-sdk\Scripts\python.exe", [string]$OutputDirectory = "outputs/okestre-desktop", [string]$BrowserDirectory = "outputs/desktop-browser")
$ErrorActionPreference = "Stop"
$projectDirectory = Split-Path -Parent $PSScriptRoot
Push-Location $projectDirectory
try {
    $desktopExecutable = [IO.Path]::GetFullPath((Join-Path $projectDirectory "$OutputDirectory/OkestreDesktop/OkestreDesktop.exe"))
    $runningDesktop = Get-Process OkestreDesktop -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $desktopExecutable }
    if ($runningDesktop) { throw "Feche o Okestre Desktop antes de atualizar a pasta oficial. Os dados em LOCALAPPDATA permanecem preservados." }
    $dataArguments = @()
    Get-ChildItem -LiteralPath $projectDirectory -File -Filter '*.md' | ForEach-Object {
        $dataArguments += @('--add-data', ($_.FullName + ';.'))
    }
    $brandIcon = Join-Path $projectDirectory 'resources/brand/okestre.ico'
    $brandData = (Join-Path $projectDirectory 'resources/brand') + ';resources/brand'
    $browserPath = [IO.Path]::GetFullPath((Join-Path $projectDirectory $BrowserDirectory))
    if (-not (Test-Path -LiteralPath $browserPath)) { throw "Instale Chromium: PLAYWRIGHT_BROWSERS_PATH=$browserPath python -m playwright install chromium --only-shell" }
    $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
    & $Python -m PyInstaller --icon $brandIcon --add-data $brandData --noconfirm --windowed --onedir --name OkestreDesktop `
        --distpath $OutputDirectory --workpath "$OutputDirectory/build" --specpath $OutputDirectory `
        --collect-all webview --collect-all pythonnet --collect-all clr_loader `
        --collect-all playwright --collect-all agents --collect-submodules gitide_server.ai `
        --collect-data mcp --collect-all markitdown --collect-all magika --collect-all openai `
        --collect-all pypdfium2 --collect-all pypdfium2_raw --collect-data docx `
        --hidden-import webview.platforms.winforms --hidden-import win32crypt `
        --hidden-import uvicorn.logging --hidden-import uvicorn.loops.auto --hidden-import uvicorn.protocols.http.auto `
        --hidden-import uvicorn.protocols.websockets.auto --hidden-import uvicorn.lifespan.on `
        --hidden-import psycopg2 --hidden-import pymysql --hidden-import pglast `
        --add-data "$projectDirectory/okestre_desktop/ui;okestre_desktop/ui" `
        --add-data "$projectDirectory/gitide_server/static;gitide_server/static" `
        --add-data "$projectDirectory/gitide_server/templates;gitide_server/templates" @dataArguments okestre-desktop.py
    if ($LASTEXITCODE -ne 0) { throw "Falha ao empacotar Okestre Desktop completo." }
    Copy-Item DESKTOP.md "$OutputDirectory/OkestreDesktop/LEIA-ME.md"
    New-Item -ItemType Directory -Path "$OutputDirectory/OkestreDesktop/_internal/ms-playwright" -Force | Out-Null
    Get-ChildItem -LiteralPath $browserPath | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination "$OutputDirectory/OkestreDesktop/_internal/ms-playwright" -Recurse -Force }
    New-Item -ItemType Directory -Path "$OutputDirectory/OkestreDesktop/_internal/frontend-runtime" -Force | Out-Null
    Copy-Item -LiteralPath $nodePath -Destination "$OutputDirectory/OkestreDesktop/_internal/frontend-runtime/node.exe" -Force
    Copy-Item -LiteralPath (Join-Path (Split-Path $nodePath) 'node_modules/npm') -Destination "$OutputDirectory/OkestreDesktop/_internal/frontend-runtime/npm" -Recurse -Force
    Compress-Archive -Path "$OutputDirectory/OkestreDesktop" -DestinationPath "$OutputDirectory/OkestreDesktop-Windows.zip" -Force
    Write-Output "Aplicativo: $OutputDirectory/OkestreDesktop/OkestreDesktop.exe"
} finally { Pop-Location }
