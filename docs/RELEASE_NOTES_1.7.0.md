# Nullora 1.7.0 · Release candidate

## Что нового

### Импорт профилей
- Открытие локального файла или вставка JSON, проверка и понятный предварительный просмотр.
- Выбор пузырей, защиты, интерфейса и внешнего вида независимо; при конфликте сохранить существующий пузырь по умолчанию, заменить отдельные или все по явному выбору.
- Старый полный JSON требует отдельного явного подтверждения замены; исправлен круговой экспорт/импорт значений по умолчанию.
- Отмена, отказ или неподтверждённый результат не меняют локальные параметры автоматически.

### Главная и точные причины
- Из конкретного подтверждённого наблюдения можно перейти прямо к нужному пузырю/программе, даже если имена файлов совпадают.
- Устаревший или противоречивый результат не выдаётся за точную причину; никаких действий без пользователя.
- Полностью видимая компактная Главная и действия в узком окне; сохранён клавиатурный фокус.

## Проверки

122/122 Node приложения, 6/6 установщика, 16/16 независимых browser acceptance сценариев, проверки компактного вида EN/RU 130%. Подробнее: [TEST_RESULTS.md](../security/TEST_RESULTS.md).

Source candidate; hosted CI, нативная сборка и приёмка установки/VPN ещё впереди.

## English summary

Profile import now supports file/paste validation, selective categories, explicit collision choices, legacy full replacement and truthful confirmation/reconciliation. Home links a specific current coverage issue to the exact app/bubble row; ambiguous or stale evidence stays neutral. No service authorization gate or real network enforcement change.

122 UI Node and 6 setup Node tests passed, with 16 independent isolated browser acceptance scenarios and compact geometry checks. Source candidate; hosted CI and native release acceptance pending.
