# This guard intentionally refuses all nonofficial, non-disposable runs.
function Assert-Hosted {
    if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or
        $env:GITHUB_REPOSITORY -cne 'frozumi/Nullora' -or $env:GITHUB_REF -cne 'refs/heads/qa/installer-lifecycle-20261225' -or
        $env:RUNNER_OS -cne 'Windows' -or $env:RUNNER_ARCH -cne 'X64' -or !$env:RUNNER_TEMP) {throw 'Refused: only the dedicated official disposable Windows workflow is authorized.'}
    # The first two hosted jobs identified image windows-2025-vs2026, build 26100.
    # A hosted runner context and the exact Windows Server product/build are both required.
    $os=Get-CimInstance Win32_OperatingSystem -OperationTimeoutSec 8
    if ($os.ProductType -ne 3 -or $os.BuildNumber -cne '26100' -or $os.Caption -cnotmatch '^Microsoft Windows Server 2025 Datacenter(?: Edition)?$') {throw 'Refused: not the reviewed Windows Server 2025 Datacenter guest.'}
    if ($env:ImageOS -and $env:ImageOS -cnotin @('win25','win2025','windows2025','win25-vs2026','win2025-vs2026','windows-2025-vs2026')) {throw "Unrecognized GitHub image OS: $env:ImageOS"}
    $admin=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if (!$admin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {throw 'Requires existing hosted administrator context; no UAC override.'}
}
