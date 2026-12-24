# Nullora 1.5.0

**Новый центр обновлений, более точная диагностика и удобный журнал событий.**

Windows 10/11 x64 · GPL-3.0-or-later · **локальный кандидат, не стабильный публичный выпуск**.

[English](#english) · [Официальные выпуски](https://github.com/frozumi/Nullora/releases)

## Что нового

### Центр обновлений

- Откройте «О программе» → «Центр обновлений» (или через «Настройки» → «Общие»). В одном месте видны установленная версия, последний опубликованный стабильный выпуск, время последней попытки проверки и доступное описание изменений.
- Ручная проверка обращается к официальным метаданным GitHub Releases. Центр различает наличие обновления, отсутствие новой версии, сборку новее опубликованной, недоступность GitHub, ограничения запроса и неподходящие сведения. Черновики и предварительные выпуски не считаются стабильными.
- Описание выпуска отображается как текст; если оно сокращено, полный вариант доступен на GitHub. Кнопка открытия ведёт на официальную страницу выбранного стабильного выпуска. Автоматической загрузки, установки и проверки подлинности файла нет.

### Интерфейс и доступность

- В компактном и мини-окне улучшены диалоги подтверждения, первый запуск, нижние действия и вкладки настроек. Устранены воспроизведённые перекрытия при масштабе текста 130%.
- Меню и диалоги корректнее возвращают фокус. Обновление списка программ и смена страниц учитывают запоздавшие ответы; при недоступном состоянии опасные действия не предлагаются преждевременно.
- Выбор программ учитывает полный путь к исполняемому файлу. Одинаковые имена файлов не должны смешивать выбранные записи.

### Журнал и диагностика

- Фильтруйте историю по периоду: сегодня, вчера, последние 7 или 30 дней либо за всё время.
- Близкие повторения и связанные изменения VPN объединяются в раскрываемые группы с количеством, временем и уровнем каждого события. Отдельные ручные проверки и действия восстановления остаются отдельными.
- Копирование видимых записей сохраняет обезличенную сводку без IP-адресов, абсолютных путей или имён программ.
- При изменении состояния или настроек прежняя диагностика помечается как устаревшая. Если результат по-прежнему относится к текущему контексту, рядом показано время проверки.

### Настройки и установка

- Чрезмерно большой новый профиль отклоняется до сохранения, не заменяя прежние настройки. Форма адресов внешней проверки отклоняет некорректный HTTPS URL вместо частичного сохранения списка.
- Установщик сохраняет явно выбранный язык при запоздалой загрузке сведений, предотвращает повторный запуск приложения двойным нажатием и позволяет повторить закрытие окна отдельно.
- Справка точнее объясняет повторное открытие программ после подтверждения защиты, аварийное отключение и ограничения привязки пузыря к VPN-серверу.
- Подготовка ZIP проверяет несовместимые имена и конфликты путей Windows, исключает включение архива в самого себя и поддерживает крупные ZIP64-элементы. Проверка комплекта сверяет версию исходников, компонентов, SBOM, сведения о сборке и тег, если он задан; также проверяется наличие необходимых исполняемых файлов в архиве.

## Если обновляетесь с ранней версии

В кандидат также входят инженерные изменения 1.3.2–1.4.1: усиленная сверка правил и переходов состояния, предотвращение устаревшего подтверждения, более точный учёт вспомогательных процессов, уточнённые состояния восстановления и локальная справка. Их полный перечень и исторические результаты находятся в `CHANGELOG.md` и `TEST_RESULTS.md`.

## Подготовка к установке

> [!IMPORTANT]
> Кандидат 1.5.0 без цифровой подписи Windows. Он ещё не прошёл полноценную приёмку установленного приложения на отдельной Windows. Не обходите SmartScreen или политику безопасности организации. Если контрольная сумма не совпадает либо происхождение файла не удалось проверить, не запускайте его.

1. Получайте файлы только из [официальных GitHub Releases](https://github.com/frozumi/Nullora/releases), когда появится соответствующий выпуск, а не из сторонних зеркал.
2. Убедитесь, что у вас Windows x64 и зарегистрированная для текущего пользователя или системы среда **Microsoft Edge WebView2 Runtime**. Наличие Microsoft Edge или папки runtime само по себе этого не подтверждает. При необходимости используйте [официальный Evergreen Standalone Installer x64](https://developer.microsoft.com/microsoft-edge/webview2/); Nullora не загружает его автоматически.
3. Скачайте установщик и `SHA256SUMS.txt` из одного выпуска. В PowerShell получите хеш файла:

   ```powershell
   Get-FileHash -LiteralPath '.\Nullora-1.5.0-Setup-x64.exe' -Algorithm SHA256
   ```

   Сравните результат со строкой установщика в `SHA256SUMS.txt`. Совпадение означает только соответствие опубликованной сумме и не доказывает безопасность или наличие подписи.
4. Ознакомьтесь с информацией о сборке, отчётом и инструкцией восстановления до установки. Для экспериментального кандидата используйте отдельную Windows или виртуальную машину. Программа не заменяет VPN: нужен совместимый системный туннель.

### Файлы подготовляемого пакета

| Файл | Назначение |
| --- | --- |
| `Nullora-1.5.0-Setup-x64.exe` | Установщик для Windows x64 |
| `Nullora-1.5.0-windows-x64.zip` | Комплект программы и локальная документация |
| `Nullora-1.5.0-source.zip` | Исходный код версии |
| `Nullora-1.5.0-LICENSES.zip`, `Nullora-1.5.0-SBOM.cdx.json` | Лицензии и состав компонентов |
| `SHA256SUMS.txt`, `RELEASE-MANIFEST.json`, `BUILD-INFO.json` | Суммы файлов, связь с источниками, сведения о сборке и подписи |
| `TEST_RESULTS.md` | Результаты испытаний и остающиеся ограничения |

## Что проверено и что ещё предстоит

Автотесты проверили изменённую логику приложения, проверки профиля, упаковку и модельные сценарии установщика. Пройдены 48/48 Node-тестов приложения, 4/4 функциональных браузерных сценария центра обновлений и 6 групп чистых Rust-тестов разбора метаданных. Независимый прогон 20/20 Python-тестов архива, автономной справки, состава и проверки выпуска на фикстурах пройден; расширенный набор — 21/21. Это не испытания настоящего установщика. В изолированном headless Edge с тестовыми данными проверялись обе локализации, адаптивность, масштаб, журнал и взаимодействия. Это браузерная проверка исходников, **не** испытание установленного WebView2.

Реальное применение правил WFP, обрыв и восстановление VPN, DNS/UDP/IPv6, чистая установка, перезагрузка, удаление и независимое измерение трафика для 1.5.0 пока не подтверждены. Исторический результат Happ/IPv4 в 1.3.0 не переносится на новый кандидат. Перед приёмкой сверяйте точные версию, Git-коммит и хеш файла в материалах соответствующей сборки.

---

## English

**A new update center, more reliable diagnostics and a more useful event journal.**

Windows 10/11 x64 · GPL-3.0-or-later · **local candidate, not a stable public release**.

[Official releases](https://github.com/frozumi/Nullora/releases)

### What changed

**Update center**

- Open About → Update center, or Settings → General. It brings the installed version, latest published stable release, last check attempt and available release description into one place.
- A manual check reads official GitHub Releases metadata. The center distinguishes an available update, no newer release, a build newer than the published release, GitHub connectivity or request restrictions, and invalid metadata. Drafts and prereleases do not count as stable releases.
- Release notes are displayed as text; when shortened, the full description is available on GitHub. Opening a release takes you to its official page. There is no automatic downloading, installation or binary verification.

**Interface and accessibility**

- Improved confirmation dialogs, first-run actions and the settings navigation in compact and mini windows. Fixed reproduced overlap at 130% text scale.
- Menus and dialogs restore focus more reliably. App discovery and navigation account for delayed responses; unavailable states do not expose premature actions.
- App selection distinguishes executable paths rather than only matching filenames.

**Journal and diagnostics**

- Filter the journal by today, yesterday, the last 7 or 30 days, or all time.
- Nearby repeated events and related VPN changes form expandable groups that retain individual times and severities. Manual checks and recovery actions remain separate.
- Copy visible events as a redacted summary without IP addresses, absolute file paths or app names.
- A diagnosis that no longer matches the current state or settings is marked stale. A valid cached diagnosis displays its check time.

**Settings, setup and packaging**

- Oversized new profile submissions are rejected before saving, preserving previous settings. Invalid new HTTPS probe URLs are rejected instead of partially saving the list.
- Setup preserves an explicit language choice during delayed initialization, prevents a duplicate application launch and allows Close to be retried separately.
- Updated help explains the confirmed-protection gate for reopening apps, emergency release and the limitations of VPN server binding.
- ZIP preparation rejects incompatible Windows names and path conflicts, prevents archive self-inclusion and supports large ZIP64 entries. Package verification cross-checks source and component versions, the SBOM, build metadata and the Git tag if present, and checks for required executables in the archive.

If upgrading from an earlier version, this candidate also incorporates the 1.3.2–1.4.1 engineering changes to filter readback, state transitions, helper-process attribution, recovery and offline help. See `CHANGELOG.md` and `TEST_RESULTS.md`.

### Before installing

> [!IMPORTANT]
> The 1.5.0 candidate is unsigned on Windows and has not completed installed-app acceptance on a separate Windows system. Do not bypass SmartScreen or organizational security policies. Do not run a file with a mismatched checksum or unverified origin.

1. Obtain the files from the corresponding release in the [official GitHub repository](https://github.com/frozumi/Nullora/releases) when that release is available.
2. Use Windows x64 with Microsoft Edge WebView2 Runtime installed and registered for the current Windows user or the machine. Microsoft Edge or a runtime folder alone is insufficient. The [official Evergreen Standalone Installer x64](https://developer.microsoft.com/microsoft-edge/webview2/) is available separately. Nullora does not download the runtime automatically.
3. Download setup and `SHA256SUMS.txt` from the same release. Use the PowerShell command above to compare the checksum of `Nullora-1.5.0-Setup-x64.exe` with its entry. Matching the published checksum does not establish safety or a valid signature.
4. Review the build information, test report and recovery guide before installation. Use a separate Windows test system for this candidate. Nullora is not a VPN, and requires a compatible system tunnel.

The expected release package filenames are listed in the table above. Consult its manifest, checksums and test results for the exact build rather than relying on an earlier release.

### Verification and limitations

Automated tests exercised changed application logic, profile validation, packaging and modelled setup flows. All 48 Node application tests, four browser update-center scenarios and six groups of pure Rust metadata parser tests passed. An independent run passed 20/20 Python archive, offline help, inventory and release-verification fixture tests; the expanded suite passed 21/21. These were not trials of the real installer. Isolated headless Edge rendering used synthetic data to check both languages, layouts, scaling, the journal and interactions. It was not the installed application's WebView2.

Live WFP application, VPN disconnect/reconnect, DNS/UDP/IPv6, clean installation, reboot, uninstall and independent traffic acceptance for 1.5.0 remain unconfirmed. The historical Happ/IPv4 test on 1.3.0 does not establish these results for this candidate. Match acceptance evidence to the exact version, source commit and artifact checksum.
