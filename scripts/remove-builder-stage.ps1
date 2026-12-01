param([Parameter(Mandatory = $true)][string]$Stage)
$ErrorActionPreference = 'Stop'
$outputDirectory = Get-Item -LiteralPath (Join-Path (Split-Path -Parent $PSScriptRoot) 'outputs')
if (($outputDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw 'Outputs não pode ser um link ou junction para a limpeza automática.'
}
$outputRoot = (Resolve-Path -LiteralPath $outputDirectory.FullName).Path
$target = Get-Item -LiteralPath $Stage -Force
if (-not $target.PSIsContainer -or $target.Name -notmatch '^builder-source-[a-f0-9]{32}$') {
    throw 'A limpeza aceita somente pastas temporárias builder-source com identificador GUID.'
}
if (($target.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw 'A pasta temporária não pode ser um link ou junction.'
}
$resolved = (Resolve-Path -LiteralPath $target.FullName).Path
if (-not [string]::Equals((Split-Path -Parent $resolved), $outputRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'A pasta temporária precisa estar diretamente em outputs deste checkout.'
}
# Native PowerShell removal: do not send enumerated paths to another shell.
Remove-Item -LiteralPath $resolved -Recurse -Force
Write-Output "Pasta temporária removida: $($target.Name)"
