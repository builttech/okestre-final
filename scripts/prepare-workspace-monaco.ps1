param([string]$Source = 'C:/Users/augus/.workspace/builder-main/builder-main')
$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$monaco = Join-Path $Source 'node_modules/monaco-editor'
$package = Get-Content -Raw -LiteralPath (Join-Path $monaco 'package.json') | ConvertFrom-Json
if ($package.version -ne '0.55.1') { throw "Monaco version changed: $($package.version). Validate the Workspace editor before updating." }
$target = Join-Path $workspace 'gitide_server/static/vendor/monaco'
New-Item -ItemType Directory -Path $target -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $monaco 'min/vs') -Destination $target -Recurse -Force
foreach ($entry in @('LICENSE','ThirdPartyNotices.txt','package.json')) {
    Copy-Item -LiteralPath (Join-Path $monaco $entry) -Destination $target -Force
}
if (-not (Test-Path (Join-Path $target 'vs/loader.js'))) { throw 'Monaco loader is missing' }
Write-Output "Workspace Monaco $($package.version): $target"
