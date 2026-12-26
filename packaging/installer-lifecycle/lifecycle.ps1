param([Parameter(Mandatory)][ValidateSet('clean','upgrade')][string]$Scenario)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/hosted-guard.ps1"
Assert-Hosted
. "$PSScriptRoot/ui.ps1"
$script:Root=Join-Path $env:RUNNER_TEMP 'nullora-lifecycle'
$script:InstallDir=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Nullora'
$script:DataDir=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'Nullora'
$script:MenuDir=Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'Nullora'
$script:DesktopLink=Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Nullora.lnk'
$script:Arp='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Nullora'
$script:Controller='HKLM:\SOFTWARE\Nullora'
$script:RunKey='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$script:Policy=Join-Path $DataDir 'policy.json'
$script:Flag=Join-Path $DataDir 'protected.flag'
$script:Hash=$null
$script:OwnFixture=$false
$script:AttemptedInstall=$false
$script:SetupProcesses=[Collections.Generic.List[Diagnostics.Process]]::new()
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class FixturePipe { [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] public static extern bool GetNamedPipeServerProcessId(IntPtr pipe,out uint pid); }'
function Require([bool]$Condition,[string]$Message) {if(!$Condition){throw $Message}}
function Get-ServiceRow {@(Get-CimInstance Win32_Service -Filter "Name='Nullora'" -OperationTimeoutSec 8)}
function Assert-ServiceIdentity($row) {Require ($row.PathName -ceq ('"'+(Join-Path $InstallDir 'nullora-svc.exe')+'" service')) 'Unexpected Nullora service path: refuse mutation.'}
function Assert-NoAutostart {Require ($null -eq (Get-ItemPropertyValue -LiteralPath $RunKey -Name 'Nullora' -ErrorAction SilentlyContinue)) 'Unexpected Nullora startup value.'}
function Assert-NotInstalled {
    Require (@(Get-ServiceRow).Count -eq 0) 'Unexpected Nullora service.'
    foreach($path in @($InstallDir,$DataDir,$MenuDir,$DesktopLink,$Arp)){Require (!(Test-Path -LiteralPath $path)) 'Fixture machine was not clean.'}
    Require ($null -eq (Get-ItemPropertyValue -LiteralPath $Controller -Name 'Controller' -ErrorAction SilentlyContinue)) 'Existing controller.'
    Assert-NoAutostart
    Require (@(Get-Process -Name 'Nullora','nullora-svc','Uninstall-Nullora','NulloraSetup' -ErrorAction SilentlyContinue).Count -eq 0) 'Existing Nullora process.'
}
function Get-Receipt([string]$Version) {Get-Content -LiteralPath (Join-Path $Root "$Version/receipt.json") -Raw|ConvertFrom-Json}
function Verified-Setup([string]$Version) {
    $r=Get-Receipt $Version
    $p=Join-Path $Root "$Version/release/Nullora-$Version-Setup-x64.exe"
    Require ((Get-FileHash -LiteralPath $p).Hash.ToLowerInvariant() -ceq $r.setupSha) 'Installer no longer matches receipt.'
    return $p
}
function Invoke-Checked([string]$Exe,[string[]]$ArgumentList,[int]$Seconds=20) {
    $stdout=Join-Path $Root ('out-'+[guid]::NewGuid().ToString()+'.txt')
    $stderr=Join-Path $Root ('err-'+[guid]::NewGuid().ToString()+'.txt')
    $p=Start-Process -FilePath $Exe -ArgumentList $ArgumentList -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    if(!$p.WaitForExit($Seconds*1000)){if(!$p.HasExited){$p.Kill($true)};throw 'Exact child command timed out.'}
    if($p.ExitCode -ne 0){throw "Exact child exit code $($p.ExitCode)."}
    [IO.File]::ReadAllText($stdout,[Text.Encoding]::UTF8)
}
function Assert-PolicyScope($p){
    foreach($key in @('bootRules','autostart','direct','closeOnDown','extBlock','happRetry')){Require ($p.$key -is [bool] -and !$p.$key) "Expected explicit false $key."}
    Require ($p.schemaVersion -eq 1 -and $p.mode -ceq 'bubble' -and !$p.wholePc -and $p.bootRules -eq $false -and
        $p.autostart -eq $false -and $p.direct -eq $false -and $p.closeOnDown -eq $false -and $p.extBlock -eq $false -and $p.happRetry -eq $false -and $p.autoQuarantineS -eq 0) 'Policy has an activating or unknown scope.'
    foreach($key in @('checkTargets','protectedSites','cmdRoots','directApps','exceptions')){
        Require ($null -ne $p.$key -and @($p.$key).Count -eq 0) "Policy has nonempty or absent $key."
    }
    Require (@($p.bubbles).Count -eq 1) 'Wrong sentinel count.'
    $b=$p.bubbles[0]
    Require ($b.id -ceq 'qa-disabled-sentinel' -and $b.name -ceq 'Lifecycle QA sentinel' -and $b.enabled -eq $false -and !$b.vpnServer -and !$b.preset -and @($b.apps).Count -eq 0 -and $p.logDays -eq 17) 'Sentinel is not the exact disabled fixture.'
}
function Get-PipeReply([uint32]$PidToCheck,[ValidateSet('status','policyGet')][string]$Command) {
    $pipe=[IO.Pipes.NamedPipeClientStream]::new('.','nullora',[IO.Pipes.PipeDirection]::InOut,[IO.Pipes.PipeOptions]::Asynchronous,[Security.Principal.TokenImpersonationLevel]::Identification)
    try {
        $pipe.Connect(5000)
        [uint32]$actual=0
        if(![FixturePipe]::GetNamedPipeServerProcessId($pipe.SafePipeHandle.DangerousGetHandle(),[ref]$actual) -or $actual -ne $PidToCheck){throw 'Pipe server changed; refusing request.'}
        $writer=[IO.StreamWriter]::new($pipe,[Text.UTF8Encoding]::new($false),1024,$true)
        $writer.NewLine=[string][char]10;$writer.AutoFlush=$true
        $writer.WriteLine(("{""cmd"":""$Command""}"))
        $reader=[IO.StreamReader]::new($pipe,[Text.UTF8Encoding]::new($false),$false,1024,$true)
        $task=$reader.ReadLineAsync()
        if(!$task.Wait(8000) -or !$task.Result){throw 'Nullora status timed out.'}
        $reply=$task.Result|ConvertFrom-Json
        Require ($reply.ok -eq $true) 'Nullora did not return a successful read-only reply.'
        return $reply.data
    } finally {$pipe.Dispose()}
}
function Assert-LiveSafe([string]$Version) {
    $until=[datetime]::UtcNow.AddSeconds(40)
    do {
        $rows=@(Get-ServiceRow)
        if($rows.Count -eq 1){
            Assert-ServiceIdentity $rows[0]
            if($rows[0].State -ceq 'Running' -and $rows[0].ProcessId -gt 0){break}
        }
        Start-Sleep -Milliseconds 300
    }while([datetime]::UtcNow -lt $until)
    Require ($rows.Count -eq 1 -and $rows[0].State -ceq 'Running' -and $rows[0].ProcessId -gt 0) 'Real service did not reach Running.'
    $id=[uint32]$rows[0].ProcessId
    $s=Get-PipeReply $id 'status'
    Require ($s.version -ceq $Version -and $s.state -ceq 'SETUP' -and $s.mode -ceq 'bubble' -and $s.dryRun -eq $false -and $s.checksEnabled -eq $false -and $s.rules.set -ceq 'off' -and $s.rules.filters -eq 0) 'Nonactivating service state was not proven.'
    $actual=Get-PipeReply $id 'policyGet'
    Assert-PolicyScope $actual
    $received=Join-Path $Root 'received-policy.json'
    [IO.File]::WriteAllText($received,($actual|ConvertTo-Json -Depth 40),[Text.UTF8Encoding]::new($false))
    python -c "import json,sys;from pathlib import Path; a,b=[json.loads(Path(x).read_text(encoding='utf8')) for x in sys.argv[1:]]; assert a==b, 'service policy differs from exact fixture'" (Join-Path $Root 'fixture-policy.json') $received
    if($LASTEXITCODE -ne 0){throw 'Service semantic policy differs from original fixture.'}
    Require (!(Test-Path -LiteralPath $Flag)) 'Service wrote a protection marker.'
    Require ((Get-FileHash -LiteralPath $Policy).Hash -ceq $script:Hash) 'Policy bytes changed.'
    Write-Host "PASS live SCM and checked same-PID pipe: $Version, SETUP, zero filters, checks disabled, exact sentinel retained."
}
function Assert-SafeBeforeMutation {
    Assert-Hosted
    Require ($script:OwnFixture -and !(Test-Path -LiteralPath $Flag)) 'Fixture was not proven or protection marker exists.'
    Require ((Get-FileHash -LiteralPath $Policy).Hash -ceq $script:Hash) 'Policy changed before mutation.'
    Assert-PolicyScope (Get-Content -LiteralPath $Policy -Raw|ConvertFrom-Json)
    $rows=@(Get-ServiceRow)
    if($rows.Count -gt 0){
        Require ($rows.Count -eq 1) 'Ambiguous service.'
        Assert-ServiceIdentity $rows[0]
        $active=Get-PipeReply ([uint32]$rows[0].ProcessId) 'status'
        Require ($active.mode -ceq 'bubble' -and $active.state -ceq 'SETUP' -and $active.rules.set -ceq 'off' -and $active.rules.filters -eq 0 -and $active.checksEnabled -eq $false) 'Unexpected active state; stop test.'
    }
}
function Prepare-Policy {
    Assert-NotInstalled
    $first=if($Scenario -eq 'upgrade'){'1.13.1'}else{'1.13.2'}
    $cli=Join-Path $Root "$first/nlr.exe"
    $r=Get-Receipt $first
    Require ((Get-FileHash -LiteralPath $cli).Hash.ToLowerInvariant() -ceq $r.files.'nlr.exe') 'Policy validation binary changed.'
    $p=(Invoke-Checked $cli @('policy','default'))|ConvertFrom-Json
    $p.mode='bubble';$p.bootRules=$false;$p.autostart=$false;$p.closeOnDown=$false;$p.direct=$false;$p.extBlock=$false;$p.happRetry=$false;$p.autoQuarantineS=0;$p.logDays=17
    foreach($name in @('checkTargets','protectedSites','cmdRoots','directApps','exceptions')){$p.$name=@()}
    if($p.PSObject.Properties.Name -contains 'wholePc'){$p.PSObject.Properties.Remove('wholePc')}
    $p.bubbles=@(@{id='qa-disabled-sentinel';name='Lifecycle QA sentinel';enabled=$false;apps=@();preset=$null})
    Assert-PolicyScope $p
    $fixture=Join-Path $Root 'fixture-policy.json'
    [IO.File]::WriteAllText($fixture,($p|ConvertTo-Json -Depth 40),[Text.UTF8Encoding]::new($false))
    $versions=if($Scenario -eq 'upgrade'){@('1.13.1','1.13.2')}else{@('1.13.2')}
    foreach($v in $versions){
        $bin=Join-Path $Root "$v/nlr.exe";$r=Get-Receipt $v
        Require ((Get-FileHash -LiteralPath $bin).Hash.ToLowerInvariant() -ceq $r.files.'nlr.exe') 'Validation binary changed.'
        Invoke-Checked $bin @('policy','check',('"'+$fixture+'"'))|Out-Null
        Invoke-Checked (Verified-Setup $v) @('--verify-package') 30|Out-Null
    }
    New-Item -Path $DataDir -ItemType Directory|Out-Null
    $script:OwnFixture=$true
    Copy-Item -LiteralPath $fixture -Destination $Policy
    $script:Hash=(Get-FileHash -LiteralPath $fixture).Hash
    # Keep distinct standard app/installer profile directories inside this disposable guest.
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility=complete'
    Assert-SafeBeforeMutation
    Write-Host 'PASS first-install safety: no existing product/service, validated disabled policy and no check targets/active marker.'
}
function Check-Files([string]$Version) {
    $receipt=Get-Receipt $Version
    foreach($f in $receipt.files.PSObject.Properties){
        $p=Join-Path $InstallDir $f.Name
        Require ((Test-Path -LiteralPath $p -PathType Leaf) -and (Get-FileHash -LiteralPath $p).Hash.ToLowerInvariant() -ceq $f.Value) "Installed file differs: $($f.Name)"
    }
    $u=Join-Path $InstallDir 'Uninstall-Nullora.exe'
    Require ((Test-Path -LiteralPath $u) -and (Get-FileHash -LiteralPath $u).Hash.ToLowerInvariant() -ceq $receipt.setupSha) 'Uninstaller does not match shipped setup.'
    $reg=Get-ItemProperty -LiteralPath $Arp
    Require ($reg.DisplayVersion -ceq $Version -and $reg.InstallLocation -ceq $InstallDir) 'Installed Apps version/path mismatch.'
    $meta=Get-Content -LiteralPath (Join-Path $InstallDir 'BUILD-INFO.json') -Raw|ConvertFrom-Json
    Require ($meta.version -ceq $Version -and $meta.gitCommit -ceq $receipt.commit) 'Installed build metadata mismatch.'
    foreach($n in @('Nullora.lnk','Nullora - release rules.lnk','Uninstall Nullora.lnk')){Require (Test-Path -LiteralPath (Join-Path $MenuDir $n) -PathType Leaf) "Missing Start Menu link $n."}
    Require (!(Test-Path -LiteralPath $DesktopLink)) 'Unexpected desktop shortcut.'
    Assert-NoAutostart
    Write-Host "PASS $Version release file hashes, installed version, uninstaller, Start menu and disabled startup."
}
function Assert-AppLaunch {
    $appExe=Join-Path $InstallDir 'Nullora.exe'
    $until=[datetime]::UtcNow.AddSeconds(40)
    do {
        $apps=@(Get-Process -Name 'Nullora' -ErrorAction SilentlyContinue|Where-Object {$_.Path -ceq $appExe})
        if($apps.Count -eq 1){break};Start-Sleep -Milliseconds 300
    }while([datetime]::UtcNow -lt $until)
    Require ($apps.Count -eq 1) 'Installed app did not start.'
    $window=Get-NativeWindow $apps[0] 'Nullora'
    $until=[datetime]::UtcNow.AddSeconds(45)
    # A brand new profile shows the real onboarding dialog. Its progress text
    # contains "Welcome" but is not that exact name; the Home nav is inert.
    $expected=@('Start setup','Quick setup','Skip')
    $ready=$false
    do {
        $nodes=@(Get-Nodes $window)
        $buttons=@($nodes|Where-Object {$_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Button' -and $_.Current.IsEnabled}|ForEach-Object {$_.Current.Name})
        $missing=@($expected|Where-Object {$buttons -cnotcontains $_})
        if(!$missing.Count -and $nodes.Count -ge 6){$ready=$true;break}
        Start-Sleep -Milliseconds 300
    }while([datetime]::UtcNow -lt $until)
    if(!$ready){Write-Host ("Onboarding diagnostic: {0} visible nodes, {1} enabled buttons, missing: {2}." -f $nodes.Count,$buttons.Count,($missing -join ', '))}
    Require $ready 'Installed app did not expose all three real onboarding choices.'
    Write-Host 'PASS installed Nullora.exe native window and populated WebView2 UI. No protection or network controls pressed.'
}
function Install-Exact([string]$Version,[bool]$Upgrade) {
    Assert-SafeBeforeMutation
    $exe=Verified-Setup $Version
    $script:AttemptedInstall=$true
    @{run=$env:GITHUB_RUN_ID;attempt=$env:GITHUB_RUN_ATTEMPT;scenario=$Scenario}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $Root 'own-fixture.json') -Encoding utf8
    $p=Start-Process -FilePath $exe -PassThru
    $script:SetupProcesses.Add($p)
    $mode=if($Upgrade){'update'}else{'install'}
    Invoke-Wizard $p $mode $Version $true $false
    Check-Files $Version
    Assert-LiveSafe $Version
    Assert-AppLaunch
    Assert-LiveSafe $Version
}
function Assert-Uninstalled([bool]$Purge) {
    $until=[datetime]::UtcNow.AddSeconds(20)
    do {if(@(Get-ServiceRow).Count -eq 0){break};Start-Sleep -Milliseconds 300}while([datetime]::UtcNow -lt $until)
    Require (@(Get-ServiceRow).Count -eq 0) 'Nullora service still registered.'
    foreach($p in @($Arp,$DesktopLink,$Flag,$MenuDir)){Require (!(Test-Path -LiteralPath $p)) "Residual registration/link/flag: $([IO.Path]::GetFileName($p))"}
    Assert-NoAutostart
    foreach($n in @('Nullora.exe','nullora-svc.exe','nlr.exe','Uninstall-Nullora.exe','emergency-release.ps1','BUILD-INFO.json')){Require (!(Test-Path -LiteralPath (Join-Path $InstallDir $n))) "Residual installed file $n"}
    Require (@(Get-Process -Name 'Nullora','nullora-svc' -ErrorAction SilentlyContinue|Where-Object {$_.Path -like "$InstallDir\*"}).Count -eq 0) 'Residual product process.'
    if(Test-Path -LiteralPath $InstallDir){
        $left=@(Get-ChildItem -LiteralPath $InstallDir -Force)
        Require (@($left|Where-Object {$_.PSIsContainer -or $_.Name -cnotmatch '^\.uninstaller-\d+\.old$'}).Count -eq 0) 'Unexpected residual install files.'
        if($left.Count){Write-Host 'NOTE: active uninstaller image retired for deletion at reboot, as implemented by Windows installer.'}
    }
    if($Purge){
        Require (!(Test-Path -LiteralPath $DataDir)) 'Purge left protection settings/history.'
        Require ($null -eq (Get-ItemPropertyValue -LiteralPath $Controller -Name 'Controller' -ErrorAction SilentlyContinue)) 'Purge left controller.'
    } else {
        Require ((Get-FileHash -LiteralPath $Policy).Hash -ceq $script:Hash) 'Default removal lost user policy.'
        Assert-PolicyScope (Get-Content -Raw -LiteralPath $Policy|ConvertFrom-Json)
    }
    Write-Host "PASS real uninstall: service, binaries, shortcuts, registration absent; purge=$Purge."
}
try {
    Prepare-Policy
    if($Scenario -eq 'upgrade'){Install-Exact '1.13.1' $false}
    Install-Exact '1.13.2' ($Scenario -eq 'upgrade')
    $purge=($Scenario -eq 'clean')
    $p=Start-Process -FilePath (Join-Path $InstallDir 'Uninstall-Nullora.exe') -ArgumentList '--uninstall' -PassThru
    $script:SetupProcesses.Add($p)
    Invoke-Wizard $p 'uninstall' '1.13.2' $false $purge
    Assert-Uninstalled $purge
    if(!$purge){Write-Host 'NOTE: default uninstall preserved policy bytes and settings/history; these are discarded with this disposable runner.'}
    $script:AttemptedInstall=$false
    Remove-Item -LiteralPath (Join-Path $Root 'own-fixture.json')
    Write-Host "PASS Stage A ($Scenario): actual GUI wizard + service + installed app + uninstall. No live VPN/IP/DNS/WFP test."
} finally {
    foreach($p in $script:SetupProcesses){if(!$p.HasExited){$p.CloseMainWindow()|Out-Null;if(!$p.WaitForExit(5000)){throw 'Setup may still be working; leave guest teardown to GitHub.'}}}
    if($script:OwnFixture -and $script:AttemptedInstall){
        $rows=@(Get-ServiceRow)
        if($rows.Count -eq 1){Assert-ServiceIdentity $rows[0]}
        if($rows.Count -le 1){
            # Official worker cleanup after failed test; not a pass path. No general firewall/route changes.
            Invoke-Checked (Verified-Setup '1.13.2') @('--execute','uninstall','en','1') 90|Out-Null
            Assert-Uninstalled $true
        }
    }
}
