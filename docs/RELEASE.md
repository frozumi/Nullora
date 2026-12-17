# Проверка и подготовка выпусков

## Проверка загрузки

Скачайте установщик и `SHA256SUMS.txt` из одного выпуска в [официальном репозитории Nullora](https://github.com/frozumi/Nullora/releases). Сравните SHA-256 установщика со строкой для этого файла.

```powershell
Get-FileHash -LiteralPath '.\Nullora-1.3.1-Setup-x64.exe' -Algorithm SHA256
```

Совпадение SHA-256 подтверждает совпадение файла с опубликованной контрольной суммой. Официальные сборки Nullora для GitHub выпускаются без подписи Windows. SmartScreen может показать предупреждение, а настройки Windows или организации могут запретить запуск. Статус подписи указан в `BUILD-INFO.json`. [Репутация приложений в SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)

В разделе «Безопасность» отображается SHA-256 установленного `Nullora.exe`, отдельный от суммы установщика. Его можно сравнить с файлом программы из архива этой версии.

### Какой файл для чего нужен

| Материал | Когда он нужен |
| --- | --- |
| Файл с суффиксом `Setup-x64.exe` | Для установки и обновления на Windows x64 |
| Архив `windows-x64.zip` | Для просмотра полного комплекта программы и руководств до установки |
| `SHA256SUMS.txt` и `BUILD-INFO.json` | Чтобы сверить загрузку и узнать, какими инструментами собрана версия |
| Архив исходников, перечень компонентов и архив лицензий | Чтобы изучить состав, собрать версию и соблюдать условия распространения |

Если сумма файла отличается, сохраните его имя и проверьте версию архива. Для сообщения об отличии укажите источник и результат проверки. [Поддержка](../SUPPORT.md).

## Подготовка сопровождающим

Для кнопки проверки обновлений задайте `NULLORA_RELEASE_REPO=frozumi/Nullora` перед сборкой. Ручная проверка читает сведения о последнем стабильном выпуске. [Документация GitHub](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)

1. Запишите изменения и выполните [проверки сборки](BUILD.md). Соберите пакет командой `./packaging/build-release.ps1 -Public -OutputDirectory ./dist/1.3.1`. Ключ `-Public` запускает проверку зависимостей и поиск секретов в публикуемых материалах. Для сборки без подписи сертификат и SignTool не требуются.
2. Сверьте SHA-256 и результат сценариев из [TESTING.md](TESTING.md). В описании выпуска укажите, какие Windows, режимы подключения и VPN-клиенты проверены.
3. Привяжите Git-тег версии, например `v1.3.1`, к исходникам сборки. В GitHub Releases разместите установщик, архив программы, соответствующие исходники, лицензии, список компонентов, `SHA256SUMS.txt`, `BUILD-INFO.json` и результаты испытаний. Включите приватные сообщения об уязвимостях в настройках репозитория.

---

# Verifying and preparing releases

## Verify a download

Download setup and `SHA256SUMS.txt` from the same release in the [official Nullora repository](https://github.com/frozumi/Nullora/releases). Compare the setup SHA-256 with its entry in that file.

```powershell
Get-FileHash -LiteralPath '.\Nullora-1.3.1-Setup-x64.exe' -Algorithm SHA256
```

A matching SHA-256 confirms that the file matches the published checksum. Official Nullora builds on GitHub are distributed without a Windows signature. SmartScreen may show a warning, and Windows or your organization's policies may block execution. The signature status is recorded in `BUILD-INFO.json`. [SmartScreen app reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)

The Safety page shows the SHA-256 of installed `Nullora.exe`, which is separate from the setup checksum. Compare it with the program file in the corresponding archive.

### Choosing a release file

| File | When you need it |
| --- | --- |
| Filename ending in `Setup-x64.exe` | Install or update on Windows x64 |
| `windows-x64.zip` archive | Inspect the full set of program files and guides before installation |
| `SHA256SUMS.txt` and `BUILD-INFO.json` | Verify a download and see the tools used to build the version |
| Source archive, component inventory and notices archive | Inspect contents, rebuild the version and meet redistribution requirements |

If a file's hash differs, keep its name and check the archive version. For a report, include the source of the download and the result of your check. [Support](../SUPPORT.md).

## Maintainer release steps

Set `NULLORA_RELEASE_REPO=frozumi/Nullora` before building to enable Check for updates. The manual check reads the latest stable release metadata. [GitHub release API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)

1. Record changes and run the [build checks](BUILD.md). Run `./packaging/build-release.ps1 -Public -OutputDirectory ./dist/1.3.1` to package the release. The `-Public` switch checks dependencies and scans the published materials for secrets. An unsigned build needs neither a certificate nor SignTool.
2. Verify the SHA-256 checksums and the scenarios in [TESTING.md](TESTING.md). List the Windows versions, connection modes and VPN clients covered in the release notes.
3. Tag the exact source used for the build, for example `v1.3.1`. Attach setup, the app archive, corresponding source, licenses, the component inventory, `SHA256SUMS.txt`, `BUILD-INFO.json` and test results in GitHub Releases. Enable private vulnerability reporting in the repository settings.
