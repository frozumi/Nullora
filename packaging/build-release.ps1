param(
    [switch]$Public,
    [string]$CertificateThumbprint,
    [string]$TimestampServer = 'http://timestamp.digicert.com',
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$version = (Select-String -Path (Join-Path $root 'Cargo.toml') -Pattern '^version = "(.+)"').Matches[0].Groups[1].Value
foreach ($config in 'crates\nullora-ui\tauri.conf.json', 'crates\nullora-setup\tauri.conf.json') {
    $component = Get-Content -Raw -LiteralPath (Join-Path $root $config) | ConvertFrom-Json
    if ($component.version -ne $version) {
        throw "The version in $config must match $version in Cargo.toml."
    }
}
$name = "Nullora-$version-windows-x64"
$setupName = "Nullora-$version-Setup-x64.exe"
$sourceName = "Nullora-$version-source.zip"
$licensesName = "Nullora-$version-LICENSES.zip"
$sbomName = "Nullora-$version-SBOM.cdx.json"
$out = if ($OutputDirectory) {
    $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
} else {
    Join-Path $root 'dist'
}
$target = Join-Path $root 'target'
$stage = Join-Path $target ('package-' + [Guid]::NewGuid().ToString('N'))
$app = Join-Path $stage $name
$src = Join-Path $stage 'source'

$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
$rustupHome = if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $env:USERPROFILE '.rustup' }
$remap = @("--remap-path-prefix=$root=.", "--remap-path-prefix=$cargoHome=cargo", "--remap-path-prefix=$rustupHome=rustup", '-Clink-arg=/Brepro')
$previousRustFlags = $env:CARGO_ENCODED_RUSTFLAGS
$previousPayload = $env:NULLORA_SETUP_PAYLOAD_DIR
$previousBuildDate = $env:NULLORA_BUILD_DATE
$previousBuildCommit = $env:NULLORA_BUILD_COMMIT
$previousBuildDirty = $env:NULLORA_BUILD_DIRTY
$assetsTool = Join-Path $PSScriptRoot 'release-assets.py'
$tool = $null
$docs = 'BUILD.md', 'COMPATIBILITY.md', 'DATA_FLOW.md', 'FAQ.md', 'KNOWN_ISSUES.md', 'RECOVERY.md',
    'RELEASE.md', 'TESTING.md', 'THREAT_MODEL.md'
$execs = 'Nullora.exe', 'nullora-svc.exe', 'nlr.exe'

if ($CertificateThumbprint) {
    if ($CertificateThumbprint -notmatch '^[a-fA-F0-9]{40}$') { throw 'Invalid signing certificate thumbprint.' }
    $tool = (Get-Command signtool.exe -ErrorAction SilentlyContinue).Source
    if (-not $tool) {
        $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
        $tool = Get-ChildItem -LiteralPath $sdk -Directory | Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName 'x64\signtool.exe' } |
            Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    }
    if (-not $tool) { throw 'Windows SDK SignTool was not found.' }
}

function Build-Packages([string[]]$Packages, [string]$Features) {
    $buildArgs = @('build', '--locked', '--release', '--target-dir', $target, '--features', $Features)
    foreach ($package in $Packages) { $buildArgs += '-p', $package }
    & cargo @buildArgs
    if ($LASTEXITCODE -ne 0) { throw "Cargo build failed for $($Packages -join ', ')" }
}

function Make-Assets([string[]]$Parameters) {
    & python $assetsTool @Parameters
    if ($LASTEXITCODE -ne 0) { throw 'Release assets could not be prepared.' }
}

function Sign-Binary([string]$Path) {
    if (-not $tool) { return }
    & $tool sign /sha1 $CertificateThumbprint /fd SHA256 /tr $TimestampServer /td SHA256 $Path
    if ($LASTEXITCODE -ne 0) { throw "Signing failed for $Path" }
    & $tool verify /pa $Path
    if ($LASTEXITCODE -ne 0) { throw "Signature verification failed for $Path" }
}

function Set-BuildProvenance {
    $archiveMetadata = Join-Path $root 'BUILD-INFO.json'
    $metadata = if (Test-Path -LiteralPath $archiveMetadata) {
        Get-Content -Raw -LiteralPath $archiveMetadata | ConvertFrom-Json
    }
    if ($env:SOURCE_DATE_EPOCH) {
        $env:NULLORA_BUILD_DATE = [DateTimeOffset]::FromUnixTimeSeconds([long]$env:SOURCE_DATE_EPOCH).ToString('yyyy-MM-dd')
    } elseif ($metadata.buildDate -match '^\d{4}-\d{2}-\d{2}$') {
        $env:NULLORA_BUILD_DATE = $metadata.buildDate
    } else {
        $env:NULLORA_BUILD_DATE = [DateTime]::UtcNow.ToString('yyyy-MM-dd')
    }

    $env:NULLORA_BUILD_COMMIT = if ($metadata.gitCommit -match '^[a-f0-9]{40}(?:[a-f0-9]{24})?$') { $metadata.gitCommit }
    $env:NULLORA_BUILD_DIRTY = if ($metadata.sourceModified -eq $true) { 'true' } else { 'false' }
    if ((Test-Path -LiteralPath (Join-Path $root '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
        $env:NULLORA_BUILD_COMMIT = $null
        $env:NULLORA_BUILD_DIRTY = 'false'
        $commit = & git rev-parse --verify --quiet HEAD
        if ($LASTEXITCODE -eq 0 -and $commit -match '^[a-f0-9]{40}(?:[a-f0-9]{24})?$') {
            $env:NULLORA_BUILD_COMMIT = $commit
            $changes = & git status --porcelain --untracked-files=normal
            if ($LASTEXITCODE -ne 0) { throw 'Could not verify the Git working tree.' }
            if ($changes) { $env:NULLORA_BUILD_DIRTY = 'true' }
        }
    }
}

Push-Location -LiteralPath $root
try {
    $env:CARGO_ENCODED_RUSTFLAGS = $remap -join [char]0x1f
    Set-BuildProvenance
    $graph = & cargo metadata --locked --format-version 1 --filter-platform x86_64-pc-windows-msvc
    if ($LASTEXITCODE -ne 0) { throw 'Could not identify the locked Windows dependencies.' }
    $sourceFolders = ($graph | ConvertFrom-Json).packages |
        Where-Object { $_.source -like 'registry+*' } |
        ForEach-Object { Split-Path -Parent (Split-Path -Parent $_.manifest_path) } |
        Sort-Object -Unique
    foreach ($folder in $sourceFolders) { $remap += "--remap-path-prefix=$folder=vendor" }
    $env:CARGO_ENCODED_RUSTFLAGS = $remap -join [char]0x1f
    Build-Packages @('nullora-ui', 'nullora-svc', 'nlr') 'nullora-ui/custom-protocol'
    New-Item -ItemType Directory -Path $stage | Out-Null
    New-Item -ItemType Directory -Path $app, $src | Out-Null

    $binaryPaths = foreach ($exe in $execs) { Join-Path $target "release\$exe" }
    Make-Assets (@('check-paths', $root) + $binaryPaths)
    foreach ($exe in $execs) {
        Copy-Item -LiteralPath (Join-Path $target "release\$exe") -Destination $app
        Sign-Binary (Join-Path $app $exe)
    }
    foreach ($doc in 'LICENSE', 'DISCLAIMER.md', 'PRIVACY.md', 'THIRD_PARTY_NOTICES.md',
        'TRADEMARK.md', 'SECURITY.md', 'README.md', 'AUTHORS.md') {
        Copy-Item -LiteralPath (Join-Path $root $doc) -Destination $app
    }
    foreach ($doc in 'RECOVERY.md', 'THREAT_MODEL.md', 'DATA_FLOW.md', 'COMPATIBILITY.md', 'KNOWN_ISSUES.md') {
        Copy-Item -LiteralPath (Join-Path $root "docs\$doc") -Destination $app
    }

    $utf8Bom = New-Object System.Text.UTF8Encoding($true)
    foreach ($script in 'install.ps1', 'uninstall.ps1', 'emergency-release.ps1') {
        $text = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $script))
        [IO.File]::WriteAllText((Join-Path $app $script), $text, $utf8Bom)
    }

    $items = 'Cargo.toml', 'Cargo.lock', 'deny.toml', 'LICENSE', 'README.md', 'DISCLAIMER.md', 'PRIVACY.md',
        'THIRD_PARTY_NOTICES.md', 'TRADEMARK.md', 'SECURITY.md', 'CONTRIBUTING.md', '.gitignore',
        'AUTHORS.md', 'CHANGELOG.md', 'CODE_OF_CONDUCT.md', 'ROADMAP.md', 'SUPPORT.md',
        'assets', 'packaging', '.github'
    foreach ($item in $items) {
        Copy-Item -Recurse -LiteralPath (Join-Path $root $item) -Destination $src
    }
    foreach ($crate in (Get-ChildItem -LiteralPath (Join-Path $root 'crates') -Directory)) {
        $dest = Join-Path $src "crates\$($crate.Name)"
        New-Item -ItemType Directory -Force -Path $dest | Out-Null
        Get-ChildItem -LiteralPath $crate.FullName -Force |
            Where-Object { $_.Name -notin 'dist', 'gen', 'target' } |
            Copy-Item -Recurse -Destination $dest
    }
    foreach ($section in 'docs', 'security') {
        $dest = Join-Path $src $section
        New-Item -ItemType Directory -Path $dest | Out-Null
        $names = if ($section -eq 'docs') { $docs } else { 'TEST_RESULTS.md', 'SECURITY_AUDIT.md' }
        foreach ($doc in $names) { Copy-Item -LiteralPath (Join-Path $root "$section\$doc") -Destination $dest }
    }
    if ($Public) {
        & cargo deny --locked check advisories bans licenses sources --hide-inclusion-graph
        if ($LASTEXITCODE -ne 0) { throw 'Dependency review failed.' }
        & gitleaks dir --redact=100 --no-banner $src
        if ($LASTEXITCODE -ne 0) { throw 'Source secret scan failed.' }
    }

    $prepare = @('prepare', $root, $stage, $src, $app, $version)
    if ($tool) { $prepare += '--signed' }
    Make-Assets $prepare
    $env:NULLORA_SETUP_PAYLOAD_DIR = $app
    Build-Packages @('nullora-setup') 'nullora-setup/custom-protocol'
    $setup = Join-Path $stage $setupName
    Copy-Item -LiteralPath (Join-Path $target 'release\NulloraSetup.exe') -Destination $setup
    Make-Assets @('check-paths', $root, $setup)
    Sign-Binary $setup
    $verify = Start-Process -FilePath $setup -ArgumentList '--verify-package' -Wait -PassThru -WindowStyle Hidden
    if ($verify.ExitCode -ne 0) { throw 'The packaged Nullora setup payload could not be verified' }
    Copy-Item -LiteralPath $setup -Destination (Join-Path $app 'NulloraSetup.exe')
    Copy-Item -LiteralPath (Join-Path $app 'LICENSES.zip') -Destination (Join-Path $stage $licensesName)
    Copy-Item -LiteralPath (Join-Path $app 'SBOM.cdx.json') -Destination (Join-Path $stage $sbomName)
    Copy-Item -LiteralPath (Join-Path $app 'BUILD-INFO.json') -Destination $stage
    Copy-Item -LiteralPath (Join-Path $src 'security\TEST_RESULTS.md') -Destination $stage
    Copy-Item -Recurse -LiteralPath (Join-Path $src 'docs') -Destination $app
    Copy-Item -Recurse -LiteralPath (Join-Path $src 'security') -Destination $app
    foreach ($doc in 'CHANGELOG.md', 'SUPPORT.md', 'CODE_OF_CONDUCT.md', 'ROADMAP.md', 'CONTRIBUTING.md') {
        Copy-Item -LiteralPath (Join-Path $src $doc) -Destination $app
    }

    $appZip = Join-Path $stage "$name.zip"
    $sourceZip = Join-Path $stage $sourceName
    Make-Assets @('zip', $app, $appZip)
    Make-Assets @('zip', $src, $sourceZip)

    $files = $setupName, "$name.zip", $sourceName, $licensesName, $sbomName, 'BUILD-INFO.json', 'TEST_RESULTS.md'
    $checksums = foreach ($artifact in $files) {
        $hash = (Get-FileHash -LiteralPath (Join-Path $stage $artifact) -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $artifact"
    }
    [IO.File]::WriteAllLines((Join-Path $stage 'SHA256SUMS.txt'), $checksums, [Text.UTF8Encoding]::new($false))

    $appOut = Join-Path $out $name
    New-Item -ItemType Directory -Force -Path $appOut | Out-Null
    Get-ChildItem -LiteralPath $app -Force | Copy-Item -Recurse -Force -Destination $appOut
    foreach ($artifact in ($files + 'SHA256SUMS.txt')) {
        Copy-Item -Force -LiteralPath (Join-Path $stage $artifact) -Destination $out
        $file = Get-Item -LiteralPath (Join-Path $out $artifact)
        '{0,-40} {1,10:N0} KB' -f $file.Name, ($file.Length / 1KB)
    }
}
finally {
    $env:CARGO_ENCODED_RUSTFLAGS = $previousRustFlags
    $env:NULLORA_SETUP_PAYLOAD_DIR = $previousPayload
    $env:NULLORA_BUILD_DATE = $previousBuildDate
    $env:NULLORA_BUILD_COMMIT = $previousBuildCommit
    $env:NULLORA_BUILD_DIRTY = $previousBuildDirty
    Pop-Location
    if (Test-Path -LiteralPath $stage) {
        $resolvedStage = (Resolve-Path -LiteralPath $stage).ProviderPath
        $resolvedTarget = (Resolve-Path -LiteralPath $target).ProviderPath
        if ($resolvedStage.StartsWith($resolvedTarget.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
            Remove-Item -LiteralPath $resolvedStage -Recurse -Force
        }
    }
}
