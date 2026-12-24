# Nullora 1.8.0 · Release candidate

## Что нового

### Диагностика, которая помогает разобраться

- Причина определяется свежими результатами самой проверки, а не только старым статусом на главном экране.
- Один понятный следующий шаг: открыть нужный раздел или конкретное приложение, повторить проверку. Аварийное снятие защиты остаётся отдельным ручным действием.
- Можно сравнить два сопоставимых снимка и увидеть, какие конкретные проверки улучшились, ухудшились или остаются неизвестными.

### Инциденты и помощь

- Отдельные записанные инциденты в журнале, с последовательностью событий, границами и длительностью при наличии достоверных временных данных.
- Короткий и подробный отчёт по выбранному инциденту и диагностике. Адреса, пути и названия приложений не включаются; текст можно просмотреть перед отдельным копированием.
- Проверены компактные окна, масштаб 130%, доступность кнопок и прокрутки.

### SVG-аватарки приложений

- Монохромные SVG-аватарки в пузырях без загрузки чужих логотипов: инициалы и геометрические метки. Одноимённые приложения с разными путями остаются различимыми; прежние действия и точный фокус сохранены.

## Проверки

147/147 Node UI, 6/6 setup, 12/12 независимых сценариев и 21/21 визуальных проверок; SVG: 4/4 браузерных сценария. Подробности: [TEST_RESULTS.md](../security/TEST_RESULTS.md).

Кандидат исходного кода; установка и живой VPN/WFP-тест не проведены.

## English summary

Fresh, validated diagnosis guides a deliberate next step and compares compatible check attempts. Incident History groups recorded episodes with explicit uncertain boundaries and a selected, redacted short/full report. Generated monochrome SVG monograms distinguish Bubble app rows without external icon lookup. No automatic emergency release or network policy change is introduced.

See [test results](../security/TEST_RESULTS.md). Source candidate; native installation and live VPN/WFP acceptance have not been performed.
