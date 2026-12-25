# Read actual Windows accessibility nodes rooted in this package's native window.
param([Parameter(Mandatory)][int]$SetupProcessId,[Parameter(Mandatory)][string]$Version)
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora') { throw 'Hosted fixture only.' }
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$proc=Get-Process -Id $SetupProcessId -ErrorAction Stop
$until=[DateTime]::UtcNow.AddSeconds(70)
do {
  $proc.Refresh()
  if ($proc.HasExited) {throw "Setup exited before it exposed a window."}
  if ($proc.MainWindowHandle -ne [IntPtr]::Zero) {break}
  Start-Sleep -Milliseconds 250
} while ([DateTime]::UtcNow -lt $until)
if ($proc.MainWindowHandle -eq [IntPtr]::Zero) {throw 'No native setup window.'}
$window=[System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle)
if ($window.Current.Name -cne 'Nullora Setup') {throw 'Unexpected top-level window.'}
function Elements {
  $all=$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
  return @($all | Where-Object { !$_.Current.IsOffscreen -and $_.Current.Name })
}
function HasName([object[]]$all,[string]$s){ @($all | Where-Object { $_.Current.Name -ceq $s }).Count -ge 1 }
function FindButton([object[]]$all,[string]$s){ @($all | Where-Object { $_.Current.Name -ceq $s -and $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Button' }) }
do {
  $nodes=@(Elements)
  $next=@(FindButton $nodes 'Next')
  $welcome=@($nodes | Where-Object {$_.Current.Name -cmatch '^Step 1 of [0-9]+.*Welcome$'})
  if ($next.Count -eq 1 -and $next[0].Current.IsEnabled -and $welcome.Count -and (HasName $nodes $Version) -and (HasName $nodes 'Install Nullora')) { break }
  Start-Sleep -Milliseconds 400
} while ([DateTime]::UtcNow -lt $until)
if (!($next.Count -eq 1 -and $next[0].Current.IsEnabled -and $welcome.Count -and (HasName $nodes $Version) -and (HasName $nodes 'Install Nullora'))) {
   $nodes | Select-Object -First 55 | ForEach-Object { Write-Host ($_.Current.ControlType.ProgrammaticName + ': ' + $_.Current.Name.Substring(0,[Math]::Min(100,$_.Current.Name.Length))) }
   throw 'Native Welcome not verifiable, no button was pressed.'
}
Write-Host "PASS: Windows UI Automation sees Install Nullora $Version, $($welcome[0].Current.Name), enabled Next."
$next[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
$until=[DateTime]::UtcNow.AddSeconds(12)
do {
  $nodes=@(Elements)
  $license=@($nodes|Where-Object {$_.Current.Name -cmatch '^Step 2 of [0-9]+.*License$'})
  $cancel=@(FindButton $nodes 'Cancel')
  $next=@(FindButton $nodes 'Next')
  $checks=@($nodes|Where-Object {$_.Current.ControlType.ProgrammaticName -ceq 'ControlType.CheckBox'})
  if ($license.Count -ge 1 -and $cancel.Count -eq 1 -and $next.Count -eq 1 -and !$next[0].Current.IsEnabled -and $checks.Count -ge 1) {break}
  Start-Sleep -Milliseconds 300
} while ([DateTime]::UtcNow -lt $until)
if ($license.Count -lt 1 -or $cancel.Count -ne 1 -or !$cancel[0].Current.IsEnabled -or $next.Count -ne 1 -or $next[0].Current.IsEnabled -or $checks.Count -lt 1) {throw 'Unexpected license-page controls; no further click.'}
foreach ($c in $checks) { if ($c.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -ne [System.Windows.Automation.ToggleState]::Off) {throw 'License preselected.'} }
Write-Host "PASS: $($license[0].Current.Name), unchecked agreement, Next disabled. Cancelling."
$cancel[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
