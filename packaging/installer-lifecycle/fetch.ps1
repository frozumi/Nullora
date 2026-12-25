param([ValidateSet('clean','upgrade')][string]$Scenario)
$ErrorActionPreference='Stop'
. "$PSScriptRoot/hosted-guard.ps1"
Assert-Hosted
$t=Get-Content -Raw "$PSScriptRoot/targets.json" | ConvertFrom-Json
$rows=if ($Scenario -eq 'upgrade') {@($t.old,$t.current)} else {@($t.current)}
$dir=Join-Path $env:RUNNER_TEMP 'nullora-lifecycle'
if(Test-Path -LiteralPath $dir){throw 'Run requires a fresh fixture directory.'}
New-Item -ItemType Directory -Path $dir | Out-Null
foreach($row in $rows){
    if ($row.run -cnotmatch '^[0-9]+$' -or $row.artifact -cnotmatch '^[0-9]+$' -or
        $row.commit -cnotmatch '^[0-9a-f]{40}$' -or $row.version -cnotmatch '^1\.13\.[12]$' -or
        $row.artifactSha -cnotmatch '^[0-9a-f]{64}$' -or $row.setupSha -cnotmatch '^[0-9a-f]{64}$' -or
        $row.windowsSha -cnotmatch '^[0-9a-f]{64}$') {throw 'Missing immutable receipt; no download or execution.'}
    $r=gh api "repos/frozumi/Nullora/actions/runs/$($row.run)" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $r.path -cne ".github/workflows/$($row.workflow)") {throw 'Wrong release run.'}
    if ($row.workflow -ceq 'candidate-build.yml') {
        if($r.head_branch -cne 'main' -or $r.event -cne 'workflow_dispatch' -or $r.conclusion -cne 'success'){throw 'Old packaging run was not successful.'}
    } elseif ($row.workflow -ceq 'maintenance-batch.yml') {
        if ($r.head_branch -cne 'qa/installer-entry-20261225' -or $r.event -cne 'push'){throw 'Unexpected maintenance source.'}
        if($row.job -cnotmatch '^[0-9]+$'){throw 'Missing exact package job identity.'}
        $job=gh api "repos/frozumi/Nullora/actions/jobs/$($row.job)" | ConvertFrom-Json
        if($LASTEXITCODE -ne 0 -or $job.id -ne [long]$row.job -or $job.run_id -ne [long]$row.run -or $job.conclusion -cne 'success' -or $job.name -notlike "package (*$($row.version)*"){throw 'Exact maintenance package job did not succeed.'}
    } else {throw 'Unknown build workflow.'}
    $a=gh api "repos/frozumi/Nullora/actions/artifacts/$($row.artifact)" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $a.name -cne "nullora-candidate-$($row.version)-$($row.commit)" -or
        $a.workflow_run.id -ne [long]$row.run -or $a.digest -cne "sha256:$($row.artifactSha)" -or
        $a.expired -or $a.size_in_bytes -gt 500MB){throw 'Artifact metadata differs from frozen receipt.'}
    $zip=Join-Path $dir "$($row.version).zip"
    Invoke-WebRequest -Uri "https://api.github.com/repos/frozumi/Nullora/actions/artifacts/$($row.artifact)/zip" -Headers @{Authorization="Bearer $env:GH_TOKEN";Accept='application/vnd.github+json'} -OutFile $zip -TimeoutSec 180
    if((Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant() -cne $row.artifactSha){throw 'Artifact SHA mismatch.'}
    $receiptFile=Join-Path $dir "$($row.version).target.json"
    $row |ConvertTo-Json -Depth 4|Set-Content -LiteralPath $receiptFile -Encoding utf8
    python "$PSScriptRoot/verify-artifact.py" $zip (Join-Path $dir $row.version) $receiptFile
    if ($LASTEXITCODE -ne 0){throw 'Package verification failed.'}
}
