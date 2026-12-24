# Инспектор процессов · Process Inspector

## Русский

Откройте **Пузыри**, выберите нужный пузырь и нажмите **Посмотреть процессы**. Записи приложений в настройках и наблюдения службы показаны отдельно: добавление файла в пузырь не означает, что он сейчас запущен.

1. В списке можно оставить совпадения с настройкой, дочерние или общие процессы. Пометка типового семейства (например, браузера) и наблюдение одного процесса в нескольких пузырях имеют разный смысл. Подробности строки, включая идентификатор процесса и доступный путь, раскрываются у вас на устройстве.
2. **Обновить из кэша** перечитывает статус службы, не запускает новое сканирование и не меняет правила. Повторное чтение того же снимка не создаёт изменений. Сравнение двух полных совместимых снимков показывает, сколько строк появилось или исчезло между наблюдениями, а не все запуски и завершения в системе.
3. Проверьте пометку состояния. Прошлый, неполный или устаревший снимок не подтверждает текущий состав. Кэш ограничен: если запись отсутствует в неполном списке, нельзя заключить, что процесс завершился. Одна строка в списке не доказывает маршрут её сетевых пакетов. **Перейти к проверке** открывает существующий раздел, но не запускает сетевую пробу автоматически.
4. **Посмотреть сводку** открывает текст именно для выбранного пузыря. При необходимости нажмите **Скопировать сводку**. В буфер попадут только счётчики и состояния без имён файлов, путей, PID, адресов и идентификатора пузыря. Ничего не отправляется автоматически. Скриншот раскрытых локальных сведений, в отличие от этой сводки, может содержать имена и пути.

## English

Open **Bubbles**, choose a bubble, then **Inspect processes**. Configured application entries and service observations are separate. A configured executable is not necessarily running.

1. Filter configured matches, descendants, or shared and common processes. A common executable family is not the same as a process observed in several bubbles. Local details reveal the process ID and path when the sample provides it.
2. **Refresh cached status** reads existing service status. It neither rescans the computer nor changes rules. Rereading the same sample produces no changes. Comparing two compatible complete samples counts rows seen in one sample but not the other; it is not a continuous record of starts or exits.
3. Check sample state. Stale, partial and retained data are not current proof. Missing rows do not establish that a process exited. A path rule does not establish a process’s traffic route. **Open Check** opens the existing diagnostics page without automatically starting a probe.
4. **Preview summary** shows counts and states for this bubble. **Copy summary** copies that preview without names, paths, process IDs, addresses or bubble identifiers. It does not send anything. Unlike the count-only summary, a screenshot of expanded local details may disclose private information.
