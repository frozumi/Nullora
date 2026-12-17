param([switch]$Purge)

$ErrorActionPreference = 'Stop'
$setup = Join-Path $PSScriptRoot 'NulloraSetup.exe'
if (-not (Test-Path -LiteralPath $setup -PathType Leaf)) {
    $setup = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Nullora\Uninstall-Nullora.exe'
}
if (-not (Test-Path -LiteralPath $setup -PathType Leaf)) {
    throw 'Откройте «Установленные приложения» Windows или распакуйте архив выпуска.';
}
$options = @('--uninstall')
if ($Purge) { $options += '--purge' }
Start-Process -FilePath $setup -ArgumentList $options
