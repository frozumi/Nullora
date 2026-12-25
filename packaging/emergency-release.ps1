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

$installDirectory = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Nullora'
$installedHelper = Join-Path $installDirectory 'nlr.exe'
try {
    $folder = Get-Item -LiteralPath $installDirectory -ErrorAction Stop
    $helper = Get-Item -LiteralPath $installedHelper -ErrorAction Stop
    if (!$folder.PSIsContainer -or $helper.PSIsContainer -or
        ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ($helper.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected installation path.'
    }
} catch {
    if ($russian) { Write-Host 'Установленная программа восстановления недоступна. См. инструкцию по восстановлению.' -ForegroundColor Red }
    else { Write-Host 'The installed recovery tool is unavailable. See the recovery guide.' -ForegroundColor Red }
    exit 1
}

if ($russian) { Write-Host 'Снимаем сетевые ограничения Nullora.' }
else { Write-Host 'Removing Nullora network restrictions.' }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    & $installedHelper panic-release --confirm
    $result = $LASTEXITCODE
} else {
    try {
        $process = Start-Process -FilePath $installedHelper -Verb RunAs -ArgumentList 'panic-release', '--confirm' -WorkingDirectory $installDirectory -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
        $result = $process.ExitCode
    } catch {
        $result = 1
    }
}
if ($result -ne 0) {
    if ($russian) { Write-Host 'Правила снять не удалось. См. инструкцию по аварийному восстановлению.' -ForegroundColor Red }
    else { Write-Host 'The rules could not be removed. See the emergency recovery guide.' -ForegroundColor Red }
}
Write-Host ''
if ($russian) { Read-Host 'Нажмите Enter, чтобы закрыть окно' }
else { Read-Host 'Press Enter to close this window' }
exit $result
