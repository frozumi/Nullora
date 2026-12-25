# Never run on a personal computer. Do not install, elevate or touch network policy.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora') { throw 'Requires the isolated official GitHub runner.' }
$t=Get-Content -Raw "$PSScriptRoot/target.json" | ConvertFrom-Json
$exe=Join-Path $env:RUNNER_TEMP "Nullora-$($t.version)-Setup-x64.exe"
if ((Get-FileHash -LiteralPath $exe).Hash.ToLowerInvariant() -cne $t.setupSha) { throw 'Wrong installer.' }
function Assert-Clean {
 if ((Get-Service -Name 'Nullora*' -ErrorAction SilentlyContinue) -or (Test-Path -LiteralPath "$env:ProgramFiles/Nullora") -or (Test-Path -LiteralPath "$env:ProgramData/Nullora")) { throw 'Detected existing installation or changes.' }
}
Assert-Clean
# Isolated WebView2 user data with a loopback-only ephemeral CDP port.
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $env:RUNNER_TEMP 'NulloraEntryWebView'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-address=127.0.0.1 --remote-debugging-port=0'
$process=Start-Process -FilePath $exe -PassThru
try {
  & node "$PSScriptRoot/inspect.mjs" $t.version $env:WEBVIEW2_USER_DATA_FOLDER
  if ($LASTEXITCODE -ne 0) { throw 'Actual installer UI preflight did not pass.' }
  if (!$process.WaitForExit(15000) -or $process.ExitCode -ne 0) { throw 'Installer did not cancel cleanly.' }
  Assert-Clean
  Write-Host "PASS: actual package, Welcome, unaccepted License, Cancel, and no program/service installation."
} finally {
  if (!$process.HasExited) { $process.Kill($true); $process.WaitForExit(5000) | Out-Null }
}
