# Use UI Automation, not CDP, an injected bridge or coordinate-only keystrokes.
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
function Get-NativeWindow([Diagnostics.Process]$Process,[string]$Title) {
    $until=[datetime]::UtcNow.AddSeconds(60)
    do {
        $Process.Refresh()
        if($Process.HasExited){throw "Native window exited early ($Title)"}
        if($Process.MainWindowHandle -ne [IntPtr]::Zero) {
            $w=[Windows.Automation.AutomationElement]::FromHandle($Process.MainWindowHandle)
            if ($w.Current.ProcessId -eq $Process.Id -and $w.Current.Name -ceq $Title){return $w}
        }
        Start-Sleep -Milliseconds 300
    } while([datetime]::UtcNow -lt $until)
    throw "No matching native window: $Title"
}
function Get-Nodes($Window) {
    @($Window.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)|Where-Object {!$_.Current.IsOffscreen -and $_.Current.Name})
}
function Find-Control($Window,[string]$Name,[string]$Type) {
    @(Get-Nodes $Window | Where-Object {$_.Current.Name -ceq $Name -and $_.Current.ControlType.ProgrammaticName -ceq "ControlType.$Type"})
}
function Wait-Text($Window,[string[]]$Names,[int]$Seconds=15) {
    $until=[datetime]::UtcNow.AddSeconds($Seconds)
    do {
        $nodes=@(Get-Nodes $Window)
        $texts=@($nodes|ForEach-Object {$_.Current.Name})
        if(@($Names|Where-Object {$texts -cnotcontains $_}).Count -eq 0){return}
        Start-Sleep -Milliseconds 300
    } while([datetime]::UtcNow -lt $until)
    $texts|Select-Object -First 30|ForEach-Object {Write-Host ("Window label: "+$_)}
    throw "Expected native content missing: $($Names -join ', ')"
}
function Wait-Step($Window,[string]$Step,[int]$Seconds=15) {
    $until=[datetime]::UtcNow.AddSeconds($Seconds)
    do {
        if(@(Get-Nodes $Window|Where-Object {$_.Current.Name -cmatch "^Step \d+ of \d+.*$Step$"}).Count){return}
        Start-Sleep -Milliseconds 300
    } while([datetime]::UtcNow -lt $until)
    throw "Expected setup step $Step missing."
}
function Get-Button($Window,[string]$Name,[bool]$Enabled=$true) {
    $until=[datetime]::UtcNow.AddSeconds(14)
    do {
        $button=@(Find-Control $Window $Name 'Button')
        if($button.Count -eq 1 -and $button[0].Current.IsEnabled -eq $Enabled){return $button[0]}
        Start-Sleep -Milliseconds 250
    } while([datetime]::UtcNow -lt $until)
    throw "Expected unique button '$Name' with enabled=$Enabled."
}
function Press-Button($Window,[string]$Name) {
    $node=Get-Button $Window $Name
    $node.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Set-Check($Window,[string]$Name,[bool]$On) {
    $node=@(Find-Control $Window $Name 'CheckBox')
    if($node.Count -ne 1){throw "Expected explicit choice '$Name'."}
    $pattern=$node[0].GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
    if (($pattern.Current.ToggleState -eq [Windows.Automation.ToggleState]::On) -ne $On){$pattern.Toggle()}
    $until=[datetime]::UtcNow.AddSeconds(5)
    do {
        $node=@(Find-Control $Window $Name 'CheckBox')
        if($node.Count -eq 1 -and ($node[0].GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -eq [Windows.Automation.ToggleState]::On) -eq $On){return}
        Start-Sleep -Milliseconds 250
    } while([datetime]::UtcNow -lt $until)
    throw "Could not verify checkbox state: $Name"
}
function Invoke-Wizard([Diagnostics.Process]$Process,[ValidateSet('install','update','uninstall')][string]$Mode,[string]$Version,[bool]$OpenApp,[bool]$Purge) {
    $c=@{
        install=@('Install Nullora','Installation options','Ready to install','Install','Nullora is installed')
        update=@('Update Nullora','Update options','Confirm the update','Update','Nullora is up to date')
        uninstall=@('Uninstall Nullora','Removal options','Confirm removal','Uninstall','Nullora was uninstalled')
    }[$Mode]
    $window=Get-NativeWindow $Process 'Nullora Setup'
    Wait-Step $window 'Welcome' 65
    Wait-Text $window @($c[0])
    if($Mode -ne 'uninstall'){Wait-Text $window @($Version)}
    Press-Button $window 'Next'
    if($Mode -ne 'uninstall'){
        Wait-Step $window 'License'
        Get-Button $window 'Next' $false|Out-Null
        $agreement=@(Find-Control $window 'I have read the warning and want to continue.' 'CheckBox')
        if($agreement.Count -ne 1 -or $agreement[0].GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -ne [Windows.Automation.ToggleState]::Off){throw 'License was not initially unchecked.'}
        Set-Check $window 'I have read the warning and want to continue.' $true
        Press-Button $window 'Next'
    }
    Wait-Step $window 'Options'
    Wait-Text $window @($c[1])
    if($Mode -eq 'uninstall'){
        Set-Check $window 'Remove protection settings and history' $Purge
    } else {
        Set-Check $window 'Add a desktop shortcut' $false
        Set-Check $window 'Start Nullora with Windows' $false
    }
    Press-Button $window 'Next'
    Wait-Step $window 'Confirmation'
    Wait-Text $window @($c[2])
    $content=(@(Get-Nodes $window|ForEach-Object {$_.Current.Name}) -join '|')
    if($Mode -ne 'uninstall'){
        if($content -cnotmatch [regex]::Escape($Version) -or $content -notlike "*$script:InstallDir*" -or $content -cnotmatch 'No shortcut' -or $content -cnotmatch 'Start with Windows'){throw 'Unexpected install review.'}
        if ($Mode -eq 'update' -and $content -cnotmatch '1\.13\.1'){throw 'Unexpected installed version in upgrade review.'}
    } elseif($Purge -and $content -cnotmatch 'Remove'){throw 'Purge not explicit in review.'}
    # The caller has validated the fixture; no other buttons will be used.
    Assert-SafeBeforeMutation
    Press-Button $window $c[3]
    Wait-Step $window 'Done' 115
    Wait-Text $window @($c[4])
    if ($OpenApp -and $Mode -ne 'uninstall'){Check-Files $Version; Assert-LiveSafe $Version; Press-Button $window 'Open Nullora'} else {Press-Button $window 'Close'}
    if(!$Process.WaitForExit(15000) -or $Process.ExitCode -ne 0){throw 'Setup did not exit successfully.'}
    Write-Host "PASS native $Mode Wizard completed ($Version): explicit license/options/review, real operation and Done."
}
