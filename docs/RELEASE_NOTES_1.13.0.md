# Nullora 1.13.0 · Process Inspector

## Что нового
- В разделе **Пузыри → Посмотреть процессы** настройки приложения можно сверить с наблюдениями службы. Отдельно видны совпадения с настройкой, дочерние процессы и общие приложения.
- **Обновить из кэша** читает уже собранные данные. Для двух совместимых полных снимков доступно сравнение строк. Старые или неполные наблюдения обозначены явно.
- **Посмотреть сводку** показывает, что именно будет скопировано: только счётчики и состояния выбранного пузыря, без путей, PID и других идентификаторов.

## English
- Inspect configured, descendant and shared processes for a selected bubble. Local details and path rule observations are separate from proof of traffic routing.
- Refresh the service’s existing cache and compare compatible complete samples without launching new process or network probes.
- Preview a count-only summary before copying. The inspector does not change policy.

[Руководство / Guide](PROCESS_INSPECTOR.md) · [Проверки / Checks](../security/TEST_RESULTS.md).
