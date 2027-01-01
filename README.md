<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/avatar/nullora-avatar-ink-1024.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/avatar/nullora-avatar-paper-1024.png">
    <img src="assets/brand/avatar/nullora-avatar-ink-1024.png" width="112" alt="Nullora shield and ghost logo">
  </picture>
</p>

<h1 align="center">Nullora</h1>

<p align="center"><strong>Set VPN access rules for the Windows apps you choose.</strong></p>
<p align="center">Group apps into bubbles and see what happens to their network access when the VPN drops.</p>

<p align="center"><sub>Requires an existing VPN in system tunnel mode. Nullora does not provide a VPN.</sub></p>

<p align="center">
  <a href="https://github.com/frozumi/Nullora/releases/latest"><img src="https://img.shields.io/badge/Get%20Nullora-Windows%20x64-292929?style=for-the-badge&amp;labelColor=111111&amp;logo=github&amp;logoColor=white" alt="Get Nullora for Windows x64 on the official latest release page"></a>
  <a href="https://github.com/frozumi/Nullora/releases/latest"><img src="https://img.shields.io/github/v/release/frozumi/Nullora?style=for-the-badge&amp;label=Stable&amp;labelColor=3b3b3b&amp;color=111111" alt="Latest published stable release"></a>
  <a href="https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1"><img src="https://img.shields.io/badge/Preview-v1.13.2%20RC-535353?style=for-the-badge&amp;labelColor=111111" alt="Download the 1.13.2 release candidate with recovery and status fixes"></a>
  <a href="https://github.com/frozumi/Nullora/releases/tag/v2.0.0-beta.2"><img src="https://img.shields.io/badge/Experimental-2.0%20Beta%202-535353?style=for-the-badge&amp;labelColor=111111" alt="Download Nullora 2.0 Beta 2 for Windows x64"></a>
</p>

<p align="center"><sub><strong>Source: 1.13.2</strong> · <a href="https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1">1.13.2 preview · status and recovery fixes</a> · stable releases are a separate channel.</sub></p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-333333?style=flat-square&amp;labelColor=555555" alt="Platform: Windows 10 and 11 x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--or--later-333333?style=flat-square&amp;labelColor=555555" alt="Licensed under GPL-3.0-or-later"></a>
  <a href="docs/BUILD.md"><img src="https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri-333333?style=flat-square&amp;labelColor=555555" alt="Built with Rust and Tauri"></a>
</p>

<p align="center">
  <a href="#installation-and-first-launch"><strong>Quick start</strong></a> ·
  <a href="docs/RELEASE.md">Verify download</a> ·
  <a href="https://github.com/frozumi/Nullora/blob/main/docs/RELEASE_INDEX.md">Versions / Все выпуски</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#nullora-на-русском"><strong>Русский</strong></a>
  <br>
  <a href="docs/RECOVERY.md">Recovery guide</a> ·
  <a href="https://github.com/frozumi/Nullora/issues">Issues</a> ·
  <a href="SECURITY.md">Report a vulnerability</a>
</p>

---

<!-- nullora:web-gallery:home -->
<p align="center">
  <a href="https://github.com/frozumi/Nullora/blob/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-home-ru.png"><img src="https://raw.githubusercontent.com/frozumi/Nullora/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-home-ru.png" width="880" alt="Nullora 2.0 Beta 2 Home: the bottom dock exposes all ten sections."></a>
  <br><sub>Beta 2 · Home in Liquid Glass, Russian UI. Rendered from the beta with example data, not a live VPN session.</sub>
</p>

<details>
<summary><strong>Obsidian · dark appearance</strong></summary>

<p align="center">
  <a href="https://github.com/frozumi/Nullora/blob/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-settings-en.png"><img src="https://raw.githubusercontent.com/frozumi/Nullora/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-settings-en.png" width="880" alt="Nullora 2.0 Beta 2 Settings: silver dock and labels on neutral graphite."></a>
  <br><sub>Beta 2 · Settings in Obsidian, English UI. The previous Classic layout is still available.</sub>
</p>
</details>

<details>
<summary>Earlier interface · 1.13 maintenance preview</summary>

<p align="center">
  <a href="assets/brand/screenshot-home.png">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/brand/screenshot-home.png">
      <source media="(prefers-color-scheme: light)" srcset="assets/brand/screenshot-home-light.png">
      <img src="assets/brand/screenshot-home.png" width="880" alt="Nullora 1.13 overview with the shield, app avatars, quick check, Whole PC and Emergency release">
    </picture>
  </a>
  <br><sub>Overview · actual 1.13.0 interface, rendered with example data. A displayed status is not an independent network test.</sub>
</p>

<details>
  <summary><strong>See the compact window</strong></summary>
  <p align="center">
    <a href="assets/brand/screenshot-home-compact.png"><img src="assets/brand/screenshot-home-compact.png" width="340" alt="Nullora 1.13 in a compact Windows window with quick protection and recovery controls"></a>
    <br><sub>Compact mode · the same core controls in a smaller window.</sub>
  </p>
</details>
</details>
<!-- /nullora:web-gallery -->

## At a glance

| Feature | What it lets you do |
| :--- | :--- |
| **Bubbles** | Choose the executables you want to cover, group them and inspect their running processes. |
| **Whole PC** | Configure restrictions for the wider system, with exceptions for your VPN connection. |
| **Check** | See what Windows reports about the tunnel, the service and the applied rules. |
| **Emergency release** | Use a hold-to-confirm recovery path when the VPN cannot reconnect. |
| **Journal & reports** | Search, filter and expand events. Preview a support report before sharing. |
| **Personalisation** | Adjust theme, accent, text scale, motion and window size. |

> [!IMPORTANT]
> Nullora is **not a VPN**. It configures network rules through Windows Filtering Platform; the tunnel, encryption and external IP come from your VPN. A displayed status is not proof against leaks. Check your own configuration and the [version-specific test results](security/TEST_RESULTS.md) before relying on protection.

### In the 1.13 preview: Process Inspector

Find out which running processes the service observed for one bubble. Compare the configured list with its observed helpers and shared executables, then compare complete samples or preview a count-only summary before copying. **Refresh cached status** reads existing observations; it does not start a scan or change your network rules. [Process Inspector guide](docs/PROCESS_INSPECTOR.md).

<!-- nullora:web-gallery:inspector -->
<p align="center">
  <a href="assets/brand/screenshot-inspector.png">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/brand/screenshot-inspector.png">
      <source media="(prefers-color-scheme: light)" srcset="assets/brand/screenshot-inspector-light.png">
      <img src="assets/brand/screenshot-inspector.png" width="880" alt="Process Inspector in Nullora 1.13 showing configured matches, shared child processes, sample freshness and unconfirmed path rules">
    </picture>
  </a>
  <br><sub>Process Inspector · one simulated bubble, with local identifiers collapsed. Path-rule evidence is distinct from traffic routing.</sub>
</p>
<!-- /nullora:web-gallery -->

#### Organizing apps across bubbles

Move or copy selected apps between bubbles in one reviewed change. The preview shows what stays, what moves and which duplicates it will skip before anything is saved. In a bubble’s connection settings, the saved Auto or pinned choice stays separate from recently observed connections. [Open the workflow guide](docs/BUBBLE_ORGANIZER.md).

## Published releases

| Channel | Windows x64 | What you get |
| :--- | :--- | :--- |
| Stable | [v1.3.1](https://github.com/frozumi/Nullora/releases/tag/v1.3.1) | GitHub’s stable channel. Read the note on protection status in its release notes. |
| Maintenance preview | [v1.13.2-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1) | The newest 1.x candidate. Protection status uses fresh evidence; recovery checks each selected app before opening it. |
| Experimental beta | [v2.0.0-beta.2](https://github.com/frozumi/Nullora/releases/tag/v2.0.0-beta.2) | All ten sections in a bottom dock, a neutral Obsidian dark theme and optional extended motion. Classic is still available. Managed connections and per-bubble VPN routing are not available. |

[Browse every version, sorted by number](https://github.com/frozumi/Nullora/blob/main/docs/RELEASE_INDEX.md).

If an older installer opens with only the logo and the language menu, close it. The [1.13.2 installer](https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1) includes the missing setup files; [independent Windows lifecycle tests](https://github.com/frozumi/Nullora/actions/runs/51954105880) passed both scenarios: clean installation, launch and removal, and upgrade from 1.13.1 with settings preserved followed by removal. VPN routing and IP/DNS leak protection were not tested in those scenarios.

Before running setup, obtain its `SHA256SUMS.txt` from the same official release, compare the SHA-256 and read `BUILD-INFO.json` for the file's signature status. Published builds are unsigned on Windows; SmartScreen may show a warning or block execution. A matching checksum does not establish safety. Do not bypass Windows security protections or organizational policies. [Detailed verification guide](docs/RELEASE.md).

## When to use Nullora

Suppose a work app should connect only through your VPN while other Windows apps can use the network as usual. Put the work app in its own bubble. Home shows whether a tunnel is available and the rules are applied. Check helps you unpack the results behind that status.

If the app has several components, check which ones open connections. After the app updates, review its bubble and compare the list with what runs now. The connectivity result covers the probe request, so verify an app you depend on separately.

## Installation and first launch

Nullora targets Windows 10 and 11 x64. Both setup and the application require the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) to be installed and registered for the current Windows user or the machine **before either is opened**. A runtime folder or Microsoft Edge alone does not establish that the runtime is available. If Windows lacks it, obtain Microsoft’s free Evergreen Standalone Installer (x64) for offline installation; Nullora does not download or install the runtime automatically. See [compatibility](docs/COMPATIBILITY.md) for the scope of testing.

1. Download `Nullora-<version>-Setup-x64.exe` from **Releases** in the official repository and check its SHA-256 using the [verification guide](docs/RELEASE.md).
2. Open setup and read the GNU GPL license. Check the box if you want to continue. Choose whether to add a desktop shortcut and start with Windows. Review your choices and select Install. Approve the Windows permission prompt if it appears. Updates keep your authorized Windows account, settings and history.
3. Connect your VPN in system tunnel mode. Open Nullora and run its wizard to select apps and inspect your connection.
4. Read the [emergency recovery guide](docs/RECOVERY.md). Start with a single test program that has no unsaved work on your first device.

Start with one bubble and one app. Search the selection screen by app name or executable. When setup finishes, open Check and see which adapter was found. If connectivity is missing, use the displayed result to find the section that matches your setup. [Frequently asked questions](docs/FAQ.md).

You can open the license and privacy policy in setup before confirming installation. Both texts are also included in the distribution.

If you enable startup, the Nullora icon appears in the notification area after you sign in to Windows. You can turn it off under Settings → General.

The app and installer open in English and match the Windows light or dark theme on first launch. You can pick another language or theme in setup. In the app, use General for language and Appearance for the theme.

## Whole PC protection

Open Whole PC in the action panel at the bottom of Home. Enter the path to your VPN client, the server IP address, port and protocol. If the VPN is already connected, Nullora can show active TCP connections. Compare suggestions with your VPN settings and add any other servers manually. Use Check settings before enabling protection to see whether Nullora detects the tunnel and can find the executables you entered.

Whole PC mode asks Windows to block direct IPv4 and IPv6 connections outside the tunnel, except for the configured VPN endpoints and local control traffic. It can also restrict access to local devices and internet sharing. A tunnel indicator is not proof that the block held during a disconnect. Check the [tested configurations](docs/COMPATIBILITY.md) before relying on it; use [emergency recovery](docs/RECOVERY.md) to release Nullora’s rules.

## Understanding Home

| Status | What you can check |
| --- | --- |
| Protection is on | Rules are in place for the selected scope. Check when the last probe ran and which tunnel was detected |
| Rules are applied or partially verified | Information may be missing, probes may be off or behavior during a VPN drop may still need testing |
| Paused or quarantined | A pause temporarily relaxes restrictions. Quarantine blocks network access in the selected scope until you lift it |
| Status unavailable | Confirm that Nullora is running and that you are signed in with the account granted access |
| Test mode | Explore the interface and check settings without applying protection rules |

Select Check on Home to detect an active VPN tunnel in Windows and see the result next to the protection status. For service status, network rules and connectivity through the tunnel, open the Check page and run the full check.

A successful connectivity check confirms a response from the check site. Verifying each protected app requires separate testing. See [protection limits](docs/THREAT_MODEL.md) and [known limitations](docs/KNOWN_ISSUES.md).


<p align="center">
  <a href="assets/brand/screenshot-bubbles.png"><img src="assets/brand/screenshot-bubbles.png" width="880" alt="Nullora 1.13 Bubbles page in the light theme with real app avatars, example paths and an Inspect processes button"></a>
  <br><sub>Bubbles · example configuration, with local app icons and the new inspector entry point.</sub>
</p>

## Settings and data

The Bubbles page lists your selected programs and can expand to show running processes. The status next to each process shows whether its rules were confirmed. If the VPN drops, run the full check to see what needs attention and where to go for help. When you need the internet back urgently and the VPN cannot reconnect, Home offers Emergency release with hold-to-confirm.

Use Journal to search events or filter them by VPN, apps or protection. Expand an entry to see what happened and how the status changed. You can build and preview a short or full support report from History or Safety. Safety also shows the installed file version, signature and SHA-256.

Connectivity checks send HTTPS requests to configured addresses. Turn them off in connection settings. Windows and WebView2 have their own diagnostics settings. Read the [privacy policy](PRIVACY.md) and the [data overview](docs/DATA_FLOW.md).

Change the window size in Appearance settings or from the title bar. In Appearance you can also pick an accent color and background tint. The stable version offers Golos Text, Onest and the Windows font. In the preview, [Typography Lab](docs/FONTS.md) lets you compare 12 font families, choose fonts for different parts of the interface and download five optional families. Increase the interface scale if you need more room to read instructions. The mini window keeps status and quick actions visible. Its title bar restores the previous size. Use animation settings to reduce or turn off particle motion. Save your appearance to a separate file to use it on another computer.

## Updating and removal

In the 1.5+ preview/source versions, open About → Update Center and select Check for updates. Nullora compares the installed version with the latest stable release from the official GitHub repository. To upgrade, open the official release page, manually verify its installer hash and signature status, and save your work before installing. The app does not download or install updates automatically. Check status and the bubble list after upgrading. To remove Nullora, select it under Installed apps in Windows. The removal wizard offers to keep or erase service settings and history.

If connectivity is unavailable and the Nullora window cannot open, follow [emergency recovery](docs/RECOVERY.md). Releasing Nullora’s own rules is intended to remove its restrictions; other VPN or Windows networking issues may still need attention.

## Documentation

Start with the guide that fits what you need. The [release history](https://github.com/frozumi/Nullora/releases) describes published files; the [source changelog](CHANGELOG.md) covers development changes as well.

| Document | What it covers |
| --- | --- |
| [FAQ](docs/FAQ.md) and [support](SUPPORT.md) | Common questions and preparing a support request |
| [Protection limits](docs/THREAT_MODEL.md) and [testing](docs/TESTING.md) | How protection can be tested |
| [Building](docs/BUILD.md) and [releases](docs/RELEASE.md) | Source, dependencies, signatures and hashes |
| [Changes](CHANGELOG.md) and [roadmap](ROADMAP.md) | Release changes and work awaiting verification |
| [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md) | How to participate and report issues |
| [GPL](LICENSE), [limitations](DISCLAIMER.md), [privacy](PRIVACY.md), [component licenses](THIRD_PARTY_NOTICES.md) and [name and mark](TRADEMARK.md) | User rights, data and distribution |

## Project team

**Veyl Github** created Nullora. **foreveryoung** works on network protection and bubbles, and **west1k** works on design, animation and the logo. [Contributor credits](AUTHORS.md).

Nullora code is available under `GPL-3.0-or-later`, GNU GPL version 3 or later. References to Windows, Claude and VPN clients explain the independent project's purpose and compatibility. If you opened this file from the installed application folder, the main documents are under Safety in the app. The release archive contains the full set of guides.

---

## Nullora на русском

**Какую версию скачать:**

| Канал | Windows x64 | Отличие |
| :--- | :--- | :--- |
| Стабильный | [v1.3.1](https://github.com/frozumi/Nullora/releases/tag/v1.3.1) | Стабильный выпуск на GitHub. В описании есть примечание об индикаторе защиты. |
| Кандидат 1.x | [v1.13.2-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1) | Текущая версия исходного кода в `main`. Исправлены установщик, индикация защиты и восстановление выбранных приложений. |
| Экспериментальная бета | [v2.0.0-beta.2](https://github.com/frozumi/Nullora/releases/tag/v2.0.0-beta.2) | Все десять разделов на нижней панели, графитовая тема Obsidian и необязательные длинные анимации. Прежняя компоновка Classic доступна. Встроенного подключения к VPN и отдельной маршрутизации для пузырей пока нет. |

[Все выпуски по номеру версии](https://github.com/frozumi/Nullora/blob/main/docs/RELEASE_INDEX.md). Если в старом установщике видны только логотип и меню языка, закройте его: в 1.13.2 это исправлено.

[Две независимые проверки установки на Windows](https://github.com/frozumi/Nullora/actions/runs/51954105880) для 1.13.2 прошли: чистая установка, запуск и удаление, а также обновление с 1.13.1 с сохранением настроек и последующее удаление. Проверки маршрутизации VPN и утечек IP/DNS не проводились.

**Новое в 1.13: Инспектор процессов.** Откройте «Пузыри → Посмотреть процессы», чтобы сравнить настройки с наблюдениями службы. Можно отдельно посмотреть дочерние и общие процессы, сравнить два снимка или скопировать сводку без имён, путей и PID. [Руководство](docs/PROCESS_INSPECTOR.md).

<!-- nullora:web-gallery:ru -->
<p align="center">
  <a href="https://github.com/frozumi/Nullora/blob/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-settings-en.png"><img src="https://raw.githubusercontent.com/frozumi/Nullora/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-settings-en.png" width="880" alt="Настройки Nullora 2.0 Beta 2: нейтральная тёмная тема Obsidian и нижняя панель из десяти разделов."></a>
  <br><sub>Beta 2 · настройки в тёмной теме Obsidian. Снимок интерфейса с демонстрационными данными, не проверка VPN.</sub>
</p>
<details>
<summary><strong>Beta 2 · главная на русском</strong></summary>

<p align="center">
  <a href="https://github.com/frozumi/Nullora/blob/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-home-ru.png"><img src="https://raw.githubusercontent.com/frozumi/Nullora/5d21bb3881f1e45ba07cf40e834cf8f17c21d53f/assets/preview/glass-home-ru.png" width="880" alt="Главная Nullora 2.0 Beta 2 на русском: проверка, десять разделов, весь ПК и аварийное отключение."></a>
  <br><sub>Beta 2 · светлая тема, демонстрационные данные.</sub>
</p>
</details>

<details>
  <summary><strong>Скриншоты интерфейса 1.13.0 на русском · демонстрационные данные</strong></summary>
  <p align="center">
    <a href="assets/brand/screenshot-home-ru.png"><img src="assets/brand/screenshot-home-ru.png" width="880" alt="Главная Nullora 1.13 с аватарками приложений, быстрой проверкой и аварийным отключением"></a>
    <br><sub>Главная · пример состояния интерфейса.</sub>
  </p>
  <p align="center">
    <a href="assets/brand/screenshot-bubbles-ru.png"><img src="assets/brand/screenshot-bubbles-ru.png" width="880" alt="Пузыри в Nullora 1.13, приложения и кнопка инспектора процессов"></a>
    <br><sub>Пузыри · демонстрационная конфигурация.</sub>
  </p>
  <p align="center">
    <a href="assets/brand/screenshot-inspector-ru.png"><img src="assets/brand/screenshot-inspector-ru.png" width="880" alt="Инспектор процессов на русском: наблюдения службы и сведения о правилах пути"></a>
    <br><sub>Инспектор процессов · демонстрационные снимки, не результаты реальных сетевых испытаний.</sub>
  </p>
</details>
<!-- /nullora:web-gallery -->

**Организатор пузырей.** Теперь можно одним действием скопировать или перенести выбранные приложения. Перед сохранением видно, что переместится, что останется и какие дубликаты будут пропущены. В настройках подключения сохранённая привязка показана отдельно от недавно замеченных соединений. [Как это работает](docs/BUBBLE_ORGANIZER.md).

Nullora ограничивает сетевой доступ в Windows. Можно добавить выбранные программы в пузыри или включить защиту всего ПК. Когда связь меняется, в окне видно найденный туннель, последнюю проверку и состояние защиты. За VPN-подключение, шифрование и внешний IP-адрес отвечает ваш VPN-клиент.

[English](#when-to-use-nullora) · [Скачать стабильный выпуск](https://github.com/frozumi/Nullora/releases/latest) · [Проверить загрузку](docs/RELEASE.md) · [Документы](#документы)

**Возможности:**

- **Пузыри:** группируйте выбранные исполняемые файлы и проверяйте связанные процессы.
- **Весь ПК:** настройте правила для более широкой области с исключениями для подключения VPN.
- **Проверка и восстановление:** смотрите сведения о туннеле и правилах; при необходимости используйте аварийное отключение с удержанием.
- **Журнал и оформление:** поиск, фильтры, раскрываемые события, предпросмотр отчёта, светлая и тёмная темы, масштаб и анимации.

> [!IMPORTANT]
> Nullora не заменяет VPN: правила сети задаются через Windows Filtering Platform, а за туннель, шифрование и внешний IP отвечает ваш VPN-клиент. Индикатор защиты не доказывает отсутствие утечек. Сверяйте [совместимость](docs/COMPATIBILITY.md) и [испытания точной версии](security/TEST_RESULTS.md).

Актуальные файлы и примечания доступны на странице [последнего опубликованного стабильного выпуска](https://github.com/frozumi/Nullora/releases/latest). Ветки разработки и кандидаты могут содержать другой код. Скачивайте установщик и `SHA256SUMS.txt` из одного выпуска. У опубликованных сборок нет подписи Windows; SmartScreen может предупредить или заблокировать запуск. Совпадение хеша не доказывает безопасность. Не обходите настройки защиты Windows. [Подробная проверка загрузки](docs/RELEASE.md).

[Первый запуск](#установка-и-первый-запуск) · [Что видно в окне](#что-показывает-главный-экран) · [Вернуть доступ к сети](docs/RECOVERY.md) · [Поддержка](SUPPORT.md)

## Когда пригодится Nullora

Представьте, что рабочее приложение должно подключаться только через ваш VPN, а остальные программы Windows могут пользоваться сетью как обычно. Добавьте рабочее приложение в отдельный пузырь. На главной можно посмотреть, есть ли туннель и действуют ли правила, а в проверке — узнать, из каких результатов складывается этот статус.

Если у приложения несколько компонентов, проверьте, какие из них устанавливают соединения. После обновления программы откройте пузырь и сверяйте список с тем, что запускается сейчас. Результат проверки связи относится к контрольному запросу, поэтому поведение важного приложения стоит проверять отдельно.

## Установка и первый запуск

Приложение рассчитано на Windows 10 и 11 x64. **До запуска установщика или Nullora** [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) должен быть установлен и зарегистрирован для текущего пользователя Windows или всей системы. Наличие папки runtime или браузера Microsoft Edge ещё не означает, что среда доступна. При её отсутствии воспользуйтесь бесплатным автономным установщиком Microsoft Evergreen Standalone Installer (x64); Nullora сама не скачивает и не устанавливает runtime. Подходящие конфигурации и степень их проверки описаны в [таблице совместимости](docs/COMPATIBILITY.md).

1. Скачайте `Nullora-<версия>-Setup-x64.exe` из раздела **Releases** официального репозитория и сравните SHA-256 по [инструкции проверки](docs/RELEASE.md).
2. Откройте установщик и прочитайте лицензию GNU GPL. Отметьте галочку, если хотите продолжить. Выберите ярлык и автозапуск, проверьте параметры и нажмите «Установить». Подтвердите запрос Windows, если появится окно с разрешением. Обновление сохраняет вашу учётную запись для управления Nullora, настройки и журнал.
3. Подключите VPN в режиме системного туннеля. Откройте Nullora и пройдите мастер, чтобы выбрать программы и проверить состояние подключения.
4. Изучите [аварийный выход](docs/RECOVERY.md). На первом устройстве начните с одной тестовой программы, в которой нет несохранённой работы.

Для первого опыта удобно оставить один пузырь и одну программу. На шаге выбора найдите её по имени или файлу. После завершения мастера откройте «Проверку» и посмотрите, какой адаптер обнаружен. Если связь отсутствует, сопоставьте ответ в окне с разделом о вашей конфигурации. [Частые вопросы](docs/FAQ.md).

Лицензию и политику конфиденциальности можно открыть прямо в установщике перед подтверждением установки. Тексты также входят в комплект программы.

Если включить запуск вместе с Windows, после входа в свою учётную запись вы увидите значок Nullora в области уведомлений. Выключить запуск можно в разделе «Настройки → Общие».

При первом запуске приложение и установщик открываются на английском и используют светлую или тёмную тему Windows. Свой язык и тему можно выбрать в установщике. В приложении эти параметры доступны в разделах «Общие» и «Внешний вид».

## Режим «Весь ПК»

Откройте «Весь ПК» в блоке действий внизу главной. Добавьте полный путь к файлу VPN-клиента, IP-адрес его сервера, порт и протокол. Если VPN уже подключён, Nullora может показать текущие TCP-подключения. Сверьте предложенный адрес со своим VPN и при необходимости добавьте остальные серверы вручную. Перед включением нажмите «Проверить настройки», чтобы увидеть, найден ли туннель и доступны ли указанные файлы.

В режиме «Весь ПК» Nullora задаёт в Windows правила, которые должны блокировать прямые подключения IPv4 и IPv6 вне туннеля. Для заданных адресов VPN и локального служебного трафика предусмотрены исключения. Доступ к локальным устройствам и раздача интернета тоже могут быть ограничены. Индикатор туннеля не показывает, удержалась ли блокировка в момент обрыва. Сверьтесь с [проверенными конфигурациями](docs/COMPATIBILITY.md); чтобы снять правила Nullora, используйте [аварийное восстановление](docs/RECOVERY.md).

## Что показывает главный экран

| Состояние | Что можно проверить |
| --- | --- |
| Защита включена | Правила применены для выбранной области защиты. Посмотрите, когда выполнялась проверка и какой туннель найден |
| Правила применены или проверка частичная | Часть сведений недоступна, проверка отключена или совместимость VPN при обрыве не подтверждена |
| Пауза или карантин | Пауза временно ослабляет ограничения. Карантин перекрывает сеть в выбранной области защиты до его снятия |
| Статус недоступен | Проверьте запуск Nullora и выполнен ли вход под учётной записью, которой предоставили доступ |
| Тестовый режим | Можно посмотреть интерфейс и безопасно проверить настройки без применения правил защиты |

Кнопка «Проверить» на главной ищет активный туннель VPN средствами Windows и показывает результат рядом со статусом защиты. Для проверки службы, правил и связи через туннель откройте вкладку «Проверка» и запустите полную проверку.

Успешная проверка связи подтверждает ответ сайта проверки. Доказательство поведения каждой программы требует отдельного испытания. Оцените [границы защиты](docs/THREAT_MODEL.md) и [известные ограничения](docs/KNOWN_ISSUES.md).

## Настройки и данные

В «Пузырях» можно выбрать свои программы и раскрыть список запущенных процессов. Статус рядом с процессом показывает, удалось ли подтвердить правила для его файла. Если VPN пропал, откройте «Проверку». В результате полной проверки видно, что требует внимания и куда перейти за помощью. Если связь нужна срочно и VPN не восстанавливается, на главной есть «Аварийное отключение» с подтверждением удержанием.

В журнале можно найти событие по тексту или отфильтровать список по VPN, пузырям или защите. Нажмите на запись, чтобы посмотреть, что произошло и как изменился статус. Когда нужна помощь, соберите короткий или полный отчёт из журнала или раздела «Безопасность». Оба отчёта можно прочитать перед копированием. В «Безопасности» также можно сверить версию, подпись и SHA-256 установленного файла.

Проверки связи отправляют HTTPS-запросы к настроенным адресам. Их можно отключить в настройках подключения. Windows и WebView2 управляют собственной диагностикой отдельно. Подробнее в [политике конфиденциальности](PRIVACY.md) и [описании данных](docs/DATA_FLOW.md).

Размер окна можно изменить в настройках внешнего вида или кнопкой в заголовке. В настройках внешнего вида также можно выбрать акцентный цвет и оттенок фона. В стабильной версии доступны Golos Text, Onest и шрифт Windows. В предварительной версии [лаборатория шрифтов](docs/FONTS.md) позволяет сравнить 12 семейств, выбрать отдельные шрифты для разных частей интерфейса и скачать пять дополнительных семейств. Для чтения длинных инструкций увеличьте масштаб интерфейса. В мини-окне остаются статус и быстрые действия, а кнопка в заголовке возвращает предыдущий размер. Движение частиц можно уменьшить или выключить через настройки анимации. Свои параметры внешнего вида можно сохранить в отдельный файл и открыть на другом компьютере.

## Обновление и удаление

Откройте «О программе» → «Центр обновлений» и нажмите «Проверить обновления». Nullora сравнит установленную версию с последним стабильным выпуском официального репозитория GitHub. Чтобы обновиться, откройте страницу выпуска, вручную проверьте контрольную сумму установщика и сведения о подписи и сохраните свою работу. Приложение не скачивает и не устанавливает обновления автоматически. После установки проверьте статус Nullora и ваши пузыри. Для удаления откройте «Установленные приложения» в Windows и выберите Nullora. В мастере удаления можно сохранить журнал и настройки или убрать их.

Если интернет недоступен и окна Nullora нет, воспользуйтесь [аварийным снятием правил](docs/RECOVERY.md). Снятие правил убирает ограничения Nullora; другие проблемы VPN или сети Windows могут потребовать отдельного решения.

## Документы

Уязвимости сообщайте приватно по [инструкции](SECURITY.md). Для обычных вопросов есть [Issues](https://github.com/frozumi/Nullora/issues) и [руководство поддержки](SUPPORT.md).

| Документ | Для чего нужен |
| --- | --- |
| [FAQ](docs/FAQ.md) и [поддержка](SUPPORT.md) | Ответы на частые вопросы и подготовка обращения |
| [Границы защиты](docs/THREAT_MODEL.md) и [испытания](docs/TESTING.md) | Какие проверки нужны, чтобы судить о работе защиты |
| [Сборка](docs/BUILD.md) и [выпуск](docs/RELEASE.md) | Исходники, зависимости, подписи и контрольные суммы |
| [Изменения](CHANGELOG.md) и [планы](ROADMAP.md) | Что вошло в версию и что предстоит подтвердить |
| [Правила участия](CONTRIBUTING.md) и [сообщения об уязвимостях](SECURITY.md) | Как помочь проекту и куда сообщить о проблеме |
| [GPL](LICENSE), [ограничения](DISCLAIMER.md), [конфиденциальность](PRIVACY.md), [лицензии компонентов](THIRD_PARTY_NOTICES.md) и [название и знак](TRADEMARK.md) | Права пользователя, данные и условия распространения |

## Команда

Nullora создал **Veyl Github**. Над сетевой защитой и пузырями работает **foreveryoung**, над дизайном, анимацией и логотипом работает **west1k**. [Вклад авторов](AUTHORS.md).

Код Nullora выпускается на условиях `GPL-3.0-or-later`, GNU GPL версии 3 или более поздней. Упоминания Windows, Claude и VPN-клиентов описывают назначение и совместимость независимого проекта. Если вы читаете этот файл из папки после установки, основные документы доступны в окне «Безопасность», а полный комплект руководств входит в архив выпуска.
