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
| `RELEASE-MANIFEST.json` | Чтобы сверить весь комплект, увидеть коммит сборки и проверить привязку к тегу, если он есть |
| Архив исходников, перечень компонентов и архив лицензий | Чтобы изучить состав, собрать версию и соблюдать условия распространения |

Если сумма файла отличается, сохраните его имя и проверьте версию архива. Для сообщения об отличии укажите источник и результат проверки. [Поддержка](../SUPPORT.md).

## Подготовка сопровождающим

Центр обновлений в разделе «О программе» по явной команде пользователя получает метаданные последнего стабильного выпуска из закреплённого официального репозитория `frozumi/Nullora`. Предрелизы и черновики не считаются доступным обновлением. Программа не скачивает и не запускает установщик; переход ведёт только на официальный выпуск GitHub. Сверьте SHA-256 и сведения о подписи вручную перед установкой. Для локального кандидата, версия которого новее опубликованной стабильной, отображается отдельный статус. [Документация GitHub](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)

1. Зафиксируйте проверенный коммит и выполните [проверки сборки](BUILD.md). Для выпуска привяжите к коммиту соответствующий тег версии. Соберите пакет командой `./packaging/build-release.ps1 -Public -OutputDirectory ./dist/<версия>`. Ключ `-Public` проверяет зависимости, исходное состояние Git и публикуемые материалы. Укажите новую папку для каждого прогона.
2. Сверьте SHA-256 и результат сценариев из [TESTING.md](TESTING.md). В описании выпуска укажите, какие Windows, режимы подключения и VPN-клиенты проверены.
3. Проверьте комплект командой `python packaging/release-assets.py verify ./dist/<версия> <версия>`. Сравните артефакты двух чистых сборок при совпадающем наборе инструментов. При публикации приложите манифест вместе с архивами, SHA-256, сведениями о сборке и отчётом по точной версии.

Если для файла опубликовано подтверждение происхождения GitHub, его можно проверить через `gh attestation verify <файл> --repo frozumi/Nullora`. Подлинность издателя Windows проверяется отдельно через Authenticode. [Документация GitHub](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations).

Вручную запущенный workflow **Prepare release files** требует тег версии и успешный CI для этого коммита. Он собирает и проверяет пакет на Windows и оставляет файлы в результатах GitHub Actions для приёмки. Публикация через Releases проходит отдельным действием владельца после испытаний.

### Версии и кандидаты

Развитие линейки 1.x продолжается минорными выпусками: 1.9.0 → 1.10.0 → 1.11.0. Смена major требует отдельного решения; исправления без новой большой функции повышают patch. Компоненты SemVer сравниваются как числа, не как строки.

Для публичного предварительного выпуска workflow **Prepare candidate files** принимает существующую ветку `release-candidate/X.Y.Z`, точный SHA и успешный push CI этого коммита. После независимой проверки всех файлов можно опубликовать `vX.Y.Z-rc.N` как prerelease в Releases, без отметки Latest. Кандидат не является стабильным выпуском и не предлагается центром обновлений как стабильный. Фактическую проверку установки и VPN/WFP указывают отдельно; сборка и CI не заменяют её.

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
| `RELEASE-MANIFEST.json` | Verify the whole bundle, see its source commit and check the matching tag when available |
| Source archive, component inventory and notices archive | Inspect contents, rebuild the version and meet redistribution requirements |

If a file's hash differs, keep its name and check the archive version. For a report, include the source of the download and the result of your check. [Support](../SUPPORT.md).

## Maintainer release steps

The Update Center in About fetches metadata about the latest stable release from the pinned official repository `frozumi/Nullora` only after a deliberate user check. Drafts and prereleases do not count as updates. Nullora does not download or run setup; the link leads only to the official GitHub release. Compare SHA-256 and signature information manually before installing. A local candidate newer than the published stable release is shown separately. [GitHub release API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)

1. Record the verified commit and run the [build checks](BUILD.md). For a release, tag that commit with the corresponding version. Run `./packaging/build-release.ps1 -Public -OutputDirectory ./dist/<version>`. The `-Public` switch checks dependencies, source tree state and the materials intended for publication. Use a fresh directory for each run.
2. Verify the SHA-256 checksums and the scenarios in [TESTING.md](TESTING.md). List the Windows versions, connection modes and VPN clients covered in the release notes.
3. Verify the bundle with `python packaging/release-assets.py verify ./dist/<version> <version>`. Compare two clean builds with the same tools. When publishing, include the manifest alongside the archives, SHA-256 checksums, build metadata and test results for that exact version.

If GitHub provenance is available for a file, check it with `gh attestation verify <file> --repo frozumi/Nullora`. Verify the Windows publisher separately with Authenticode. [GitHub documentation](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations).

Run **Prepare release files** manually for a version tag with successful CI. The workflow builds and verifies the Windows bundle and keeps the files as GitHub Actions artifacts for acceptance testing. The owner publishes through Releases separately after acceptance.

### Versions and candidates

The 1.x line continues with minor releases: 1.9.0 → 1.10.0 → 1.11.0. A major-version change requires a separate release decision; fixes without a substantial new feature increment the patch. SemVer components are compared numerically, not lexically.

The **Prepare candidate files** workflow accepts an existing `release-candidate/X.Y.Z` branch, its exact commit SHA, and successful push CI for that commit. After independent file verification, a public `vX.Y.Z-rc.N` prerelease may be published in Releases without promoting Latest. The Update Center still selects stable releases only. Actual installation and VPN/WFP acceptance are recorded separately; a successful build and CI are not a substitute.
