# Product UI only, never on any personal or self-hosted computer.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Checked,[Parameter(Mandatory)][string]$ExpectedSha,[Parameter(Mandatory)][string]$ReceiptDirectory)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or
   $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora' -or $env:RUNNER_OS -cne 'Windows') {throw 'Official disposable Windows runner required.'}
if($ExpectedSha -cnotmatch '^[a-f0-9]{40}$'){throw 'Exact source SHA required.'}
$checkedPath=(Resolve-Path -LiteralPath $Checked).Path
$temp=(Resolve-Path -LiteralPath $env:RUNNER_TEMP).Path
$work=(Resolve-Path -LiteralPath $env:GITHUB_WORKSPACE).Path
$receipt=[IO.Path]::GetFullPath($ReceiptDirectory)
if(!$checkedPath.StartsWith($work+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or
   !$receipt.StartsWith($work+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or
   (Test-Path -LiteralPath $receipt)){throw 'Unexpected exact-artifact/receipt path.'}
function Assert-Clean {
    if((Get-Service -Name 'Nullora*' -ErrorAction SilentlyContinue) -or (Get-Process -Name 'nullora-svc' -ErrorAction SilentlyContinue) -or
       (Test-Path -LiteralPath "$env:ProgramFiles/Nullora") -or
       (Test-Path -LiteralPath "$env:ProgramData/Nullora")){throw 'A real Nullora service or installation exists/was created. UI-only test aborted.'}
    # Enumerate names only; never connect to either named pipe. Unknown
    # enumeration is a failure, not proof that the service is missing.
    $pipes=@([IO.Directory]::EnumerateFiles('\\.\pipe\') | ForEach-Object {[IO.Path]::GetFileName($_)})
    if(@($pipes|Where-Object {$_ -in @('nullora','nullora-dry')}).Count){throw 'A real or dry Nullora IPC pipe exists; no product launch permitted.'}
}
Assert-Clean
if(Get-Process -Name Nullora -ErrorAction SilentlyContinue){throw 'Unexpected pre-existing application, do not terminate it.'}
$meta=Get-Content -Raw -LiteralPath (Join-Path $checkedPath 'BUILD-INFO.json')|ConvertFrom-Json
if($meta.gitCommit -cne $ExpectedSha -or $meta.version -cne '2.0.0' -or $meta.displayVersion -cne '2.0.0-beta.4' -or
   $meta.sourceModified -ne $false -or $meta.releaseChannel -cne 'beta'){throw 'Wrong candidate identity.'}
$name='Nullora-2.0.0-windows-x64.zip';$zip=Join-Path $checkedPath $name
$line=@(Get-Content -LiteralPath (Join-Path $checkedPath 'SHA256SUMS.txt')|Where-Object {$_ -cmatch ('^[a-f0-9]{64}  '+[regex]::Escape($name)+'$')})
if($line.Count -ne 1){throw 'Expected one verified Windows ZIP digest.'}
$zipSha=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
if($zipSha -cne $line[0].Substring(0,64)){throw 'Wrong exact Windows ZIP.'}
$lab=Join-Path $temp ('Nullora-native-app-entry-'+[guid]::NewGuid().ToString('N'))
if(Test-Path -LiteralPath $lab){throw 'Fresh transient directory required.'}
New-Item -ItemType Directory -Path $lab | Out-Null
Expand-Archive -LiteralPath $zip -DestinationPath $lab
$exe=(Resolve-Path -LiteralPath (Join-Path $lab 'Nullora.exe')).Path
if(!$exe.StartsWith($lab+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Unexpected app path.'}
$appSha=(Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
$inner=Get-Content -Raw -LiteralPath (Join-Path $lab 'BUILD-INFO.json')|ConvertFrom-Json
if($inner.gitCommit -cne $ExpectedSha -or $inner.displayVersion -cne $meta.displayVersion){throw 'Windows ZIP provenance mismatch.'}
New-Item -ItemType Directory -Path $receipt|Out-Null
Add-Type -Path "$PSScriptRoot/NativeAppEntry.cs"
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Drawing,System.Windows.Forms
# A fresh WebView2 user data location. Avoid automatic component traffic; do
# not start an external tunnel, install anything, or click the Update button.
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $lab 'isolated-webview'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--force-renderer-accessibility=complete --disable-background-networking --disable-component-update --disable-sync --no-first-run'
$owned=[Collections.Generic.List[object]]::new()
$frames=[Collections.Generic.List[object]]::new()
$checks=[Collections.Generic.List[object]]::new()
function Launch([string]$Argument,[bool]$Primary){
    $proc=[NativeAppEntry]::Launch($exe,$Argument,$lab) # restricted medium token validated while suspended; retained actual handle
    $owned.Add([pscustomobject]@{process=$proc;start=$proc.StartTime.ToUniversalTime()})
    if($Primary -and $proc.HasExited){throw 'Main app exited before it could be observed.'}
    return $proc
}
function Wait-Visible([Diagnostics.Process]$Process,[int]$Milliseconds=20000){
    $watch=[Diagnostics.Stopwatch]::StartNew()
    do {
        $Process.Refresh();if($Process.HasExited){throw 'Main candidate exited before showing its window.'}
        $h=[NativeAppEntry]::VisibleWindow($Process.Id)
        if($h -ne [IntPtr]::Zero){return $h}
        Start-Sleep -Milliseconds 15
    }while($watch.ElapsedMilliseconds -lt $Milliseconds)
    throw 'No visible main candidate HWND within deadline.'
}
function Wait-Hidden([Diagnostics.Process]$Process,[IntPtr]$Original){
    $watch=[Diagnostics.Stopwatch]::StartNew()
    do {
        $Process.Refresh();if($Process.HasExited){throw 'Expected hide-to-tray, not process exit.'}
        if(![NativeAppEntry]::IsWindow($Original)){throw 'Expected an existing hidden HWND, not destruction.'}
        if(![NativeAppEntry]::IsWindowVisible($Original) -and ![NativeAppEntry]::AnyVisibleWindow($Process.Id)){return [int]$watch.ElapsedMilliseconds}
        Start-Sleep -Milliseconds 18
    }while($watch.ElapsedMilliseconds -lt 3000)
    throw 'Native window did not hide.'
}
function Capture([IntPtr]$Handle,[int]$ExpectedPid,[string]$Label,[int]$Elapsed){
    # Capture only the actual foreground app rectangle in the disposable guest.
    # Never collect the runner desktop or another window.
    if([NativeAppEntry]::GetForegroundWindow() -ne $Handle){[NativeAppEntry]::SetForegroundWindow($Handle)|Out-Null}
    if(![NativeAppEntry]::OwnVisibleRectangle($Handle,$ExpectedPid)){return}
    $r=[NativeAppEntry+RECT]::new();if(![NativeAppEntry]::GetWindowRect($Handle,[ref]$r)){return}
    $w=$r.Right-$r.Left;$h=$r.Bottom-$r.Top
    $bounds=[System.Windows.Forms.Screen]::FromHandle($Handle).Bounds
    if($w -lt 300 -or $h -lt 240 -or $r.Left -lt $bounds.Left -or $r.Top -lt $bounds.Top -or $r.Right -gt $bounds.Right -or $r.Bottom -gt $bounds.Bottom){return}
    $bmp=[Drawing.Bitmap]::new($w,$h);$g=[Drawing.Graphics]::FromImage($bmp)
    try {
        $g.CopyFromScreen($r.Left,$r.Top,0,0,$bmp.Size,[Drawing.CopyPixelOperation]::SourceCopy)
        $g.Dispose();$g=$null
        if(![NativeAppEntry]::OwnVisibleRectangle($Handle,$ExpectedPid)){return}
        $colors=[Collections.Generic.HashSet[int]]::new()
        foreach($x in 1..15){foreach($y in 1..15){$colors.Add($bmp.GetPixel([int]($w*$x/16),[int]($h*$y/16)).ToArgb())|Out-Null}}
        $file=Join-Path $receipt ($Label+'.png');$bmp.Save($file,[Drawing.Imaging.ImageFormat]::Png)
        $frames.Add([pscustomobject]@{label=$Label;elapsedMs=$Elapsed;sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant();width=$w;height=$h;sampleColors=$colors.Count})
    }finally{if($g){$g.Dispose()};$bmp.Dispose()}
}
function Burst([IntPtr]$Handle,[int]$ExpectedPid,[string]$Prefix){
    $watch=[Diagnostics.Stopwatch]::StartNew()
    for($i=0;$i -lt 14;$i++){
        if(![NativeAppEntry]::IsWindowVisible($Handle)){break}
        Capture $Handle $ExpectedPid ('{0}-{1:00}' -f $Prefix,$i) ([int]$watch.ElapsedMilliseconds)
        Start-Sleep -Milliseconds 55
    }
    $shot=@($frames|Where-Object label -like "$Prefix-*")
    if($shot.Count -lt 2 -or @($shot|Where-Object sampleColors -gt 3).Count -lt 2){throw 'No independently viewable non-flat native app frame sequence.'}
    if($shot[0].sampleColors -lt 2){throw 'First sampled owned window rectangle was flat; inspect the retained native PNG.'}
    $distinct=@($shot.sha256|Select-Object -Unique).Count
    $checks.Add([pscustomobject]@{case="$Prefix-frame-sampling";result='native window only; no assumed motion if host tier/reduced chooses static';frames=$shot.Count;distinctFrameHashes=$distinct;firstSampleColors=$shot[0].sampleColors;firstSampleElapsedMs=$shot[0].elapsedMs;proof='sampled visible HWND pixels, not guarantee of first compositor pixel; inspect retained PNGs'})
}
function Nodes([IntPtr]$Handle){
    try {
        $root=[System.Windows.Automation.AutomationElement]::FromHandle($Handle)
        if(!$root -or !$root.Current.Name){return @()}
        if(!$root.Current.Name.StartsWith('Nullora',[StringComparison]::Ordinal)){throw 'Unexpected native window identity.'}
        $all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
        return @($all|Where-Object {$_.Current.Name})
    }catch [System.Windows.Automation.ElementNotAvailableException]{return @()}
}
function Button([object[]]$Nodes,[string]$Label,[bool]$Visible=$true){
    @($Nodes|Where-Object {$_.Current.Name -ceq $Label -and $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Button' -and $_.Current.IsEnabled -and (!$Visible -or !$_.Current.IsOffscreen)})
}
function Wait-Home([IntPtr]$Handle){
    $until=[datetime]::UtcNow.AddSeconds(18)
    do {
        $nodes=@(Nodes $Handle)
        $nav=@(Button $nodes 'Overview');$settings=@(Button $nodes 'Settings');$close=@(Button $nodes 'Hide to tray')
        $unknown=@($nodes|Where-Object {$_.Current.Name -ceq 'State unknown' -and !$_.Current.IsOffscreen})
        if($nav.Count -eq 1 -and $settings.Count -eq 1 -and $close.Count -eq 1 -and $unknown.Count){
            if(@($nodes|Where-Object {$_.Current.Name -ceq 'Protection is on' -and !$_.Current.IsOffscreen}).Count){throw 'False protected claim without service.'}
            return $close[0]
        }
        Start-Sleep -Milliseconds 180
    }while([datetime]::UtcNow -lt $until)
    throw 'Native Home (Overview/Settings/Hide to tray + State unknown) not verifiable.'
}
function Invoke-Button($Button){$Button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()}
function Restore([Diagnostics.Process]$Primary,[IntPtr]$Original=[IntPtr]::Zero){
    # Open the same product again; the actual single-instance host must show
    # its original window. No unrelated process is targeted.
    $began=[datetime]::UtcNow
    $second=Launch '' $false
    $shown=Wait-Visible $Primary
    if($Original -ne [IntPtr]::Zero -and $shown -ne $Original){throw 'Restored window is not the original HWND.'}
    return [pscustomobject]@{handle=$shown;second=$second;requestToVisibleMs=[int]([datetime]::UtcNow-$began).TotalMilliseconds}
}
function Confirm-Second($Restore){
    $second=$Restore.second
    if(!$second -or !$second.WaitForExit(12000) -or $second.ExitCode -ne 0){throw 'Second-instance request did not exit cleanly.'}
}
function Quit-App([Diagnostics.Process]$Primary,[IntPtr]$Handle){
    $about=@(Button @(Nodes $Handle) 'About')
    if($about.Count -ne 1){throw 'Actual About navigation unavailable.'}
    Invoke-Button $about[0]
    $until=[datetime]::UtcNow.AddSeconds(13)
    do {
        $q=@(Button @(Nodes $Handle) 'Quit the window' $false)
        if($q.Count -eq 1){break}
        Start-Sleep -Milliseconds 170
    }while([datetime]::UtcNow -lt $until)
    if($q.Count -ne 1){throw 'Actual explicit Quit unavailable.'}
    if($q[0].Current.IsOffscreen){
        $scroll=$null
        if($q[0].TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView()}
        else{$q[0].SetFocus()} # exact named target, never a blind key/click
        $until=[datetime]::UtcNow.AddSeconds(4)
        do {$q=@(Button @(Nodes $Handle) 'Quit the window');if($q.Count -eq 1){break};Start-Sleep -Milliseconds 100}while([datetime]::UtcNow -lt $until)
    }
    if($q.Count -ne 1 -or $q[0].Current.IsOffscreen){throw 'Actual explicit Quit could not be brought into view.'}
    Invoke-Button $q[0]
    if(!$Primary.WaitForExit(10000) -or $Primary.ExitCode -ne 0){throw 'Candidate did not quit cleanly.'}
}
try {
    $p=Launch '' $true;$h=Wait-Visible $p
    $checks.Add([pscustomobject]@{case='first-visible-hwnd';creationToFirstVisiblePollMs=[int]([datetime]::UtcNow-$p.StartTime.ToUniversalTime()).TotalMilliseconds;proof='visible poll, not exact compositor first pixel'})
    Burst $h $p.Id 'cold'
    $close=Wait-Home $h;Capture $h $p.Id 'home-ready' 0;Assert-Clean
    $checks.Add([pscustomobject]@{case='cold';result='visible real restricted-token HWND, Home controls, no-service status unknown'})
    Invoke-Button $close;$ms=Wait-Hidden $p $h;Assert-Clean
    $checks.Add([pscustomobject]@{case='caption-hide-no-service';result='native hide, original process alive (unknown status intentionally bypasses discretionary delay)';observedMs=$ms})
    $restore=Restore $p $h;$h=$restore.handle;Burst $h $p.Id 'restore';Confirm-Second $restore;$close=Wait-Home $h;Assert-Clean
    $checks.Add([pscustomobject]@{case='single-instance-restore';result='original HWND restored; second invocation exited';requestToVisibleMs=$restore.requestToVisibleMs})
    if(![NativeAppEntry]::PostMessageW($h,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Could not request OS close on own HWND.'}
    $ms=Wait-Hidden $p $h;Assert-Clean;$checks.Add([pscustomobject]@{case='native-close';result='immediate OS hide path; original process alive';observedMs=$ms})
    $restore=Restore $p $h;$h=$restore.handle;Confirm-Second $restore;[void](Wait-Home $h);Quit-App $p $h;Assert-Clean
    $checks.Add([pscustomobject]@{case='explicit-about-quit';result='actual process exited 0 without service'})
    $p=Launch '--tray' $true
    $watch=[Diagnostics.Stopwatch]::StartNew();$hiddenHandle=[IntPtr]::Zero
    do {
        $p.Refresh();if($p.HasExited){throw 'Hidden startup unexpectedly exited.'}
        if([NativeAppEntry]::AnyVisibleWindow($p.Id)){throw 'Hidden autostart was foregrounded.'}
        $hiddenHandle=[NativeAppEntry]::ExistingMainWindow($p.Id)
        if($hiddenHandle -ne [IntPtr]::Zero){break}
        Start-Sleep -Milliseconds 20
    }while($watch.ElapsedMilliseconds -lt 20000)
    if($hiddenHandle -eq [IntPtr]::Zero){throw 'Hidden startup never created its real main HWND.'}
    # Hold past the native 1.4s presentation watchdog AFTER HWND creation.
    $watch.Restart()
    do {
        $p.Refresh();if($p.HasExited -or ![NativeAppEntry]::IsWindow($hiddenHandle)){throw 'Expected living hidden candidate window.'}
        if([NativeAppEntry]::AnyVisibleWindow($p.Id)){throw 'Hidden autostart was foregrounded after main creation.'}
        Start-Sleep -Milliseconds 20
    }while($watch.ElapsedMilliseconds -lt 2600)
    Assert-Clean
    $restore=Restore $p $hiddenHandle;$h=$restore.handle;Burst $h $p.Id 'hidden-reopen';Confirm-Second $restore;[void](Wait-Home $h);Quit-App $p $h;Assert-Clean
    $checks.Add([pscustomobject]@{case='hidden-autostart';result='never foregrounded through watchdog; explicit reopen and exit succeeded';requestToVisibleMs=$restore.requestToVisibleMs})
    Write-Host 'PASS: exact product, restricted medium token; real HWND cold/restore/hidden start, no-service truthful Home, caption hide, OS hide and explicit quit (no installer/service/VPN).'
}finally{
    # Only our returned process objects and exact image path are in scope;
    # never stop a process by name or change a real installation/network.
    foreach($entry in $owned){
        $launch=$entry.process
        try{if(!$launch.HasExited){if($launch.StartTime.ToUniversalTime() -ne $entry.start -or [IO.Path]::GetFullPath($launch.MainModule.FileName) -cne $exe){throw 'Owned PID identity changed, refusing cleanup.'};$launch.Kill($true);$launch.WaitForExit(5000)|Out-Null}}catch{Write-Warning $_}
    }
    [pscustomobject]@{source=$ExpectedSha;displayVersion=$meta.displayVersion;appSha256=$appSha;windowsZipSha256=$zipSha;
        scope='Official disposable GitHub Windows guest, restricted medium token, no service installed or run, no live VPN or WFP tests';
        checks=@($checks.ToArray());frames=@($frames.ToArray())}|ConvertTo-Json -Depth 7|Set-Content -LiteralPath (Join-Path $receipt 'native-app-entry.json') -Encoding utf8
}
