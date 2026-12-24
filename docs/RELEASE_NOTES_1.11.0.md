# Nullora 1.11.0 — Release candidate

## Что нового

### Typography Lab
- 12 реальных открытых семейств шрифтов и системный вариант. 7 семейств встроены; 5 можно дополнительно загрузить.
- Прямо в «Внешнем виде»: поиск, фильтры, настоящие образцы кириллицы и латиницы, сравнение текущего и нового вида. Четыре роли текста, допустимые веса, масштаб и отдельное применение.
- Новые встроенные: **Source Sans 3, Rubik, Exo 2**. Дополнительные: **IBM Plex Sans, Nunito Sans, Montserrat, Literata, JetBrains Mono**.
- Явная загрузка известного файла с проверкой размера, SHA-256 и формата. Только кэш приложения, без установки шрифтов в Windows и без автоматического скачивания.
- Отмена, возврат к прежнему виду и безопасные запасные шрифты; критические элементы и сетевые правила не изменяются.

[Происхождение, контрольные суммы и лицензии шрифтов](FONTS.md). [Подробности проверки](../security/TEST_RESULTS.md).

## Проверки

217/217 Node UI, 6/6 setup, 27/27 упаковка; 192/192 реальных браузерных наблюдений глифов, 9/9 независимых сценариев и 3/3 визуальных проверки, 20/20 прежних сценариев компоновки. Все восемь новых исходных семейств проверены на размер, SHA-256, лицензию и кириллицу/латиницу. [Подробности проверки](../security/TEST_RESULTS.md).

Предварительный кандидат исходного кода; нативная сборка ожидается. Реальная установка, сетевой запрос приложения за шрифтом и живой VPN/WFP-среды не проверялись.

## English summary

Typography Lab adds a 12-family licensed catalog plus system, seven bundled and five optional manually downloaded fonts, actual bilingual specimens, before/after, independent roles, supported weights and scale. Optional files are pinned, size/hash/format checked and kept in the app-only cache. No automatic download, system font installation or policy change. Source candidate; native installation/live acceptance pending.
