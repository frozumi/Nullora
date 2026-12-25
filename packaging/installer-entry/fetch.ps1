# Only official, successful candidate-build outputs; credentials live in this step only.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora') { throw 'Requires the official repository and an ephemeral hosted runner.' }
$t = Get-Content -Raw "$PSScriptRoot/target.json" | ConvertFrom-Json
if ($t.run -cnotmatch '^[0-9]+$' -or $t.artifact -cnotmatch '^[0-9]+$' -or $t.version -cnotmatch '^\d+\.\d+\.\d+$' -or $t.commit -cnotmatch '^[a-f0-9]{40}$' -or $t.setupSha -cnotmatch '^[a-f0-9]{64}$' -or $t.artifactSha -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid pinned receipt.' }
$r = gh api "repos/frozumi/Nullora/actions/runs/$($t.run)" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $r.path -cne '.github/workflows/candidate-build.yml' -or $r.head_branch -cne 'main' -or $r.event -cne 'workflow_dispatch' -or $r.conclusion -cne 'success') { throw 'Not a successful trusted packaging run.' }
$a = gh api "repos/frozumi/Nullora/actions/artifacts/$($t.artifact)" | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $a.name -cne "nullora-candidate-$($t.version)-$($t.commit)" -or $a.workflow_run.id -ne [long]$t.run -or $a.digest -cne "sha256:$($t.artifactSha)" -or $a.expired -or $a.size_in_bytes -gt 500MB) { throw 'Artifact does not match pinned run/receipt.' }
$zip = Join-Path $env:RUNNER_TEMP 'nullora-entry.zip'
$h = @{Authorization="Bearer $env:GH_TOKEN";Accept='application/vnd.github+json'}
Invoke-WebRequest -Uri "https://api.github.com/repos/frozumi/Nullora/actions/artifacts/$($t.artifact)/zip" -Headers $h -OutFile $zip
if ((Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant() -cne $t.artifactSha) { throw 'Artifact SHA mismatch.' }
$z=[IO.Compression.ZipFile]::OpenRead($zip)
try {
  $name="Nullora-$($t.version)-Setup-x64.exe"
  $e=@($z.Entries | Where-Object FullName -ceq $name)
  if ($e.Count -ne 1 -or $e[0].Length -lt 1MB -or $e[0].Length -gt 128MB) { throw 'Missing, ambiguous or unexpected installer.' }
  $path=Join-Path $env:RUNNER_TEMP $name
  [IO.Compression.ZipFileExtensions]::ExtractToFile($e[0],$path,$false)
  if ((Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant() -cne $t.setupSha) { throw 'Installer SHA mismatch.' }
  Write-Host "Verified $name, $($e[0].Length) bytes, SHA-256 $($t.setupSha)"
} finally { $z.Dispose() }
