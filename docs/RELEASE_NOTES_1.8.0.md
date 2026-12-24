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

- Узнаваемые цветные SVG-значки Discord, Chrome, Telegram, Visual Studio Code и Firefox уже входят в приложение. Неизвестные программы получают нейтральный значок. Нет фоновой загрузки, а значок не подтверждает подлинность EXE. Одноимённые строки, действия и точный фокус сохранены.

## Проверки

148/148 Node UI, 6/6 setup, 12/12 независимых сценариев и 21/21 визуальных проверок; SVG: 4/4 браузерных сценария. Подробности: [TEST_RESULTS.md](../security/TEST_RESULTS.md).

Кандидат исходного кода; установка и живой VPN/WFP-тест не проведены.

## English summary

Fresh, validated diagnosis guides a deliberate next step and compares compatible check attempts. Incident History groups recorded episodes with explicit uncertain boundaries and a selected, redacted short/full report. Recognizable bundled brand SVG icons and a neutral fallback identify Bubble app rows visually, without external icon lookup or claims about executable authenticity. No automatic emergency release or network policy change is introduced.

See [test results](../security/TEST_RESULTS.md). Source candidate; native installation and live VPN/WFP acceptance have not been performed.
