$ErrorActionPreference = 'Stop'
$setup = Join-Path $PSScriptRoot 'NulloraSetup.exe'
if (-not (Test-Path -LiteralPath $setup -PathType Leaf)) {
    throw 'Распакуйте архив выпуска полностью или запустите отдельный установщик Nullora.'
}
Start-Process -FilePath $setup
