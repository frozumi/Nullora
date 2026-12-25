# This guard intentionally refuses all nonofficial, non-disposable runs.
function Assert-Hosted {
    if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or
        $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora' -or $env:GITHUB_REF -cne 'refs/heads/qa/installer-lifecycle-20261225' -or
        $env:RUNNER_OS -cne 'Windows' -or $env:RUNNER_ARCH -cne 'X64' -or !$env:RUNNER_TEMP) {throw 'Refused: only the dedicated official disposable Windows workflow is authorized.'}
    if ($env:ImageOS -cnotmatch '^(?:win25|win2025|windows2025)$'){throw 'Expected a stock Windows 2025 runner.'}
    $admin=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if (!$admin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {throw 'Requires existing hosted administrator context; no UAC override.'}
}
