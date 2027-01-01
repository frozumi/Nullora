# Выпуски Nullora / Release index

Выберите канал или найдите конкретный выпуск ниже. Ветки отсортированы по номеру версии, а не по дате загрузки. / Choose a channel, or find a specific release below. Versions are sorted numerically, not by upload date.

## Каналы / Channels

| Канал / Channel | Windows x64 | Для чего / Use it for |
|:---|:---|:---|
| Stable | [v1.3.1](https://github.com/frozumi/Nullora/releases/tag/v1.3.1) | Стабильный канал GitHub. Перед установкой прочитайте примечание об индикаторе защиты. / Stable channel; see its protection-status advisory. |
| 1.x RC | [v1.13.2-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1) | Последний кандидат 1.x: исправления статуса и восстановления приложений. / Latest 1.x candidate: status and app recovery fixes. |
| 2.0 Beta | [v2.0.0-beta.2](https://github.com/frozumi/Nullora/releases/tag/v2.0.0-beta.2) | Нижняя стеклянная панель, тема Obsidian и прежняя компоновка Classic. / Glass dock, Obsidian dark theme and the previous Classic layout. |

На странице выпуска раскройте **Assets**: выберите установщик для Windows x64 и сверяйте его с `SHA256SUMS.txt` из того же выпуска. / Open **Assets** on the release page and check the installer against that release’s checksum file. [Как проверить / Verification guide](RELEASE.md).

> **2.0 Beta:** импорт профиля не запускает VPN. Встроенное подключение и отдельный VPN для каждого пузыря пока недоступны. / Importing a profile does not start a VPN. Managed connections and per-bubble VPN routing are unavailable in this build.

**1.13.2:** [две проверки на Windows / two Windows lifecycle scenarios](https://github.com/frozumi/Nullora/actions/runs/51954105880) прошли: установка, запуск, обновление с 1.13.1 с сохранением настроек и удаление. VPN и утечки IP/DNS не проверялись. / Clean install, launch, update from 1.13.1 with preserved settings and removal passed. VPN routing and IP/DNS leak protection were not tested.

## Все выпуски / All releases

Слева последний опубликованный выпуск ветки, справа предыдущие. Каждая ссылка ведёт к примечаниям и файлам именно этой версии. / Each row starts with the newest release in that line; older builds remain accessible on the right.

| Ветка / Line | Последний в ветке / Newest in line | Предыдущие / Earlier versions |
|:---|:---|:---|
| **2.0** | [v2.0.0-beta.2](https://github.com/frozumi/Nullora/releases/tag/v2.0.0-beta.2) | [v2.0.0-beta.1](https://github.com/frozumi/Nullora/releases/tag/v2.0.0-beta.1) |
| **1.13** | [v1.13.2-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1) | [v1.13.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.13.1-rc.1) · [v1.13.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.13.0-rc.1) |
| **1.12** | [v1.12.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.12.1-rc.1) | [v1.12.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.12.0-rc.1) |
| **1.11** | [v1.11.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.11.1-rc.1) | [v1.11.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.11.0-rc.1) |
| **1.10** | [v1.10.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.10.1-rc.1) | [v1.10.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.10.0-rc.1) |
| **1.9** | [v1.9.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.9.1-rc.1) | [v1.9.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.9.0-rc.1) |
| **1.8** | [v1.8.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.8.1-rc.1) | [v1.8.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.8.0-rc.1) |
| **1.7** | [v1.7.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.7.1-rc.1) | [v1.7.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.7.0-rc.1) |
| **1.6** | [v1.6.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.6.1-rc.1) | [v1.6.0-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.6.0-rc.1) |
| **1.5** | [v1.5.1-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.5.1-rc.1) | — |
| **1.4** | [v1.4.2-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.4.2-rc.1) | — |
| **1.3** | [v1.3.5-rc.1](https://github.com/frozumi/Nullora/releases/tag/v1.3.5-rc.1) | [v1.3.1](https://github.com/frozumi/Nullora/releases/tag/v1.3.1) |

**Архивные установщики / Archived installers.** Установщики 1.10.0, 1.11.0, 1.12.0 и 1.13.0 могут открыться пустыми. Не продолжайте установку из такого окна. / Setup in the four original RCs listed above may open blank. Close it and use the corrected installer in the [1.x candidate](https://github.com/frozumi/Nullora/releases/tag/v1.13.2-rc.1).
