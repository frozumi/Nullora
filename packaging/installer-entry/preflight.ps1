# Never run on a personal computer. Do not install, elevate or touch network policy.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora') { throw 'Requires the isolated official GitHub runner.' }
$t=Get-Content -Raw "$PSScriptRoot/target.json" | ConvertFrom-Json
$display=$t.version
if($t.displayVersion){
  if($t.version -cne '2.0.0' -or $t.displayVersion -cne '2.0.0-beta.1'){throw 'Unexpected display identity.'}
  $display=$t.displayVersion
}
$exe=Join-Path $env:RUNNER_TEMP "Nullora-$($t.version)-Setup-x64.exe"
if ((Get-FileHash -LiteralPath $exe).Hash.ToLowerInvariant() -cne $t.setupSha) { throw 'Wrong installer.' }
function Assert-Clean {
 if ((Get-Service -Name 'Nullora*' -ErrorAction SilentlyContinue) -or (Test-Path -LiteralPath "$env:ProgramFiles/Nullora") -or (Test-Path -LiteralPath "$env:ProgramData/Nullora")) { throw 'Detected existing installation or changes.' }
}
Assert-Clean
# Expose native accessibility semantics. No debug port or remote control endpoint.
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $env:RUNNER_TEMP 'NulloraEntryWebView'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility=complete'
$process=Start-Process -FilePath $exe -PassThru
try {
  & "$PSScriptRoot/inspect-ui.ps1" -SetupProcessId $process.Id -Version $display
  if (!$process.WaitForExit(15000) -or $process.ExitCode -ne 0) { throw 'Installer did not cancel cleanly.' }
  Assert-Clean
  Write-Host "PASS: actual package, Welcome, unaccepted License, Cancel, and no program/service installation."
} finally {
  if (!$process.HasExited) { $process.Kill($true); $process.WaitForExit(5000) | Out-Null }
}
