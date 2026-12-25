# Nullora 1.13.2 for Windows x64

## Что изменилось

- После сбоя соединения видно, какие именно программы предлагается открыть. Перед каждым запуском Nullora повторно сверяет выбранную запись и состояние службы. Изменившаяся запись пропускается.
- Для каждой программы показан свой результат: запрос отправлен, уже работала, пропущена или запустить не удалось. Потеря ответа не выдаётся за успех. Новая запись о сбое не снимается по старому подтверждению.
- При неполном или устаревшем ответе службы главная страница и карточки приложений не показывают подтверждённую защиту. Сохранено исправление пустого экрана установщика из 1.13.1.

## Changes

- Reviewed recovery entries are pinned to their exact local path, closure revision and service configuration. Selection is rechecked immediately before requesting each launch.
- Results distinguish a launch request from an already-running process, a skipped program, a failed request and missing acknowledgement.
- Incomplete, stale or malformed service evidence no longer yields a positive status. The 1.13.1 installer startup fix is included.

Download **Nullora-1.13.2-Setup-x64.exe** and verify it using **SHA256SUMS.txt**. An accepted launch request is not proof that the app stayed running or used a particular network route.
