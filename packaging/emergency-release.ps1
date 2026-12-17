param([switch]$Confirmed)

$russian = (Get-UICulture).TwoLetterISOLanguageName -eq 'ru'
if (-not $Confirmed) {
    if ($russian) {
        Write-Host 'Снять сетевые ограничения?'
        Write-Host 'Программы из пузырей смогут использовать обычное подключение Windows. Возможен прямой выход в интернет, и сторонние сервисы могут увидеть ваш реальный IP-адрес. Чтобы снизить риск, сначала закройте защищаемые приложения.'
        $answer = Read-Host 'Для снятия ограничений введите Д. Enter отменяет действие'
    } else {
        Write-Host 'Remove network restrictions?'
        Write-Host 'Apps in bubbles can use the regular Windows connection. They may connect directly, and other services may see your real IP address. Close protected apps first to reduce this risk.'
        $answer = Read-Host 'Enter Y to remove restrictions. Press Enter to cancel'
    }
    if (([string]$answer).Trim() -notin 'Д', 'Y') { exit 0 }
}

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $powershell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
    Start-Process -FilePath $powershell -Verb RunAs -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-Confirmed'
    exit
}

if ($russian) { Write-Host 'Снимаем сетевые ограничения Nullora.' }
else { Write-Host 'Removing Nullora network restrictions.' }
& (Join-Path $PSScriptRoot 'nlr.exe') panic-release --confirm
$result = $LASTEXITCODE
if ($result -ne 0) {
    if ($russian) { Write-Host 'Правила снять не удалось. См. инструкцию по аварийному восстановлению.' -ForegroundColor Red }
    else { Write-Host 'The rules could not be removed. See the emergency recovery guide.' -ForegroundColor Red }
}
Write-Host ''
if ($russian) { Read-Host 'Нажмите Enter, чтобы закрыть окно' }
else { Read-Host 'Press Enter to close this window' }
exit $result
