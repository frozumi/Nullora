$ErrorActionPreference='Stop'
. "$PSScriptRoot/hosted-guard.ps1"
Assert-Hosted
$dir=Join-Path $env:RUNNER_TEMP 'nullora-lifecycle'
$marker=Join-Path $dir 'own-fixture.json'
if(!(Test-Path -LiteralPath $marker)){Write-Host 'No unfinished lifecycle owned by this run.';exit 0}
$m=Get-Content -Raw -LiteralPath $marker|ConvertFrom-Json
if($m.run -cne $env:GITHUB_RUN_ID -or $m.attempt -cne $env:GITHUB_RUN_ATTEMPT -or $m.scenario -cne $env:SCENARIO){throw 'Unrecognized fixture marker, no cleanup.'}
$installed=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Nullora'
$service=@(Get-CimInstance Win32_Service -Filter "Name='Nullora'" -OperationTimeoutSec 8)
if($service.Count -gt 1 -or ($service.Count -eq 1 -and $service[0].PathName -cne ('"'+(Join-Path $installed 'nullora-svc.exe')+'" service'))){throw 'Service identity mismatch; leave disposal to GitHub.'}
$t=(Get-Content -LiteralPath "$PSScriptRoot/targets.json" -Raw|ConvertFrom-Json).current
$exe=Join-Path $dir "$($t.version)/release/Nullora-$($t.version)-Setup-x64.exe"
if((Get-FileHash -LiteralPath $exe).Hash.ToLowerInvariant() -cne $t.setupSha){throw 'Uninstaller cleanup payload not verified.'}
# A timed-out job may have left one of the two exact GUI parents.
# Do not kill arbitrary user processes or unrelated WebView2/worker descendants.
$known=@(
 (Join-Path $dir '1.13.1/release/Nullora-1.13.1-Setup-x64.exe'),
 (Join-Path $dir '1.13.2/release/Nullora-1.13.2-Setup-x64.exe'),
 (Join-Path $installed 'Uninstall-Nullora.exe')
)
foreach($p in @(Get-Process -Name 'Nullora-1.13.1-Setup-x64','Nullora-1.13.2-Setup-x64','Uninstall-Nullora' -ErrorAction SilentlyContinue)){
 if($known -contains $p.Path -and $p.MainWindowHandle -ne [IntPtr]::Zero){
    $p.CloseMainWindow()|Out-Null
    if(!$p.WaitForExit(5000)){throw 'Setup still working; never interrupt a possibly active transaction. Dispose guest.'}
 }
}
if($service.Count -eq 1 -or (Test-Path -LiteralPath (Join-Path $installed 'Nullora.exe'))){
    # Same product worker, only cleanup of isolated test installation.
    $p=Start-Process -FilePath $exe -ArgumentList '--execute','uninstall','en','1' -WindowStyle Hidden -PassThru
    if(!$p.WaitForExit(90000)){throw 'Cleanup worker still running; dispose guest.'}
    if($p.ExitCode -ne 0){throw "Cleanup worker failed: $($p.ExitCode)"}
}
$service=@(Get-CimInstance Win32_Service -Filter "Name='Nullora'" -OperationTimeoutSec 8)
if($service.Count -or (Test-Path -LiteralPath (Join-Path $installed 'Nullora.exe'))){throw 'Lifecycle did not remove test product; disposable guest will be destroyed.'}
Write-Host 'Failure/watchdog cleanup completed (or no install was started); no lifecycle PASS asserted. Fixture and WebView preference files are discarded with VM.'
