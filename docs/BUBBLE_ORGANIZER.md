# Организация пузырей и привязок

## Организатор
Откройте меню пузыря и выберите «Организовать». Это работа с уже настроенным списком, а не поиск запущенных программ или проверка файлов.

1. Выберите конкретные строки. Одинаковые имена EXE и одинаковые пути могут быть разными строками; порядковый номер помогает их различить. Полный путь виден только по явной команде «Путь».
2. Выберите «Копировать» или «Переместить» и назначение: существующий либо новый пузырь. Новый пузырь по умолчанию выключен и не получает привязку автоматически; его включение выбирается отдельно. Исходный пузырь не удаляется автоматически, даже если в нём не осталось строк.
3. Проверьте план, включая пропущенные дубликаты, состояние источника и назначения, совпадающие правила, ограничения и привязки. Копирование не удаляет строки. При совпадающем настроенном селекторе перемещение сохраняет исходную строку; убрать её можно отдельно через точное действие удаления строки. Селектор по имени и точный путь не объединяются.
4. Подтвердите изменения. Если настройки изменились или служба не подтвердила сохранение, план не считается применённым. Отмена не изменяет настройки. При необходимости действует существующее предупреждение об ослаблении защиты.

Это предпросмотр **настроенных правил**, не доказательство охвата процессов или сетевой доступности.

## Привязка подключения
В карточке пузыря всегда видна настроенная привязка. «Автоматически» не означает выбор конкретного сервера и не отменяет привязки других пузырей. Nullora не переключает VPN и не создаёт независимый туннель для каждого приложения.

- Если пузырь выключен или действует режим «Весь ПК», изменение его привязки недоступно; текущие параметры доступны для просмотра.
- Для выбора явной привязки нажмите «Обновить» в окне подключения. Приложение получает имеющиеся локальные TCP-соединения известных VPN-клиентов; это не отправка сетевого зонда и не исчерпывающий список серверов. До 12 наблюдений. Ошибка, отсутствие данных и отсутствие подходящих соединений различаются.
- Настроенный ранее сервер и наблюдаемые сейчас варианты показываются отдельно. Выберите конкретное соединение; перед сохранением выбранная запись сверяется повторно. Истёкшие, неподтверждённые или конфликтующие изменения не применяются автоматически.
- Привязка задаёт условие для обнаруженного системного туннеля. Сообщение о готовности службой не подтверждает путь пакетов отдельной программы. Совпадающие селекторы в двух включённых пузырях с разными привязками могут привести к ожиданию; потенциальное пересечение отображается отдельно от подтверждённого совпадения.

---

# Organizing bubbles and connection bindings

## Organizer
Open the bubble's menu and choose Organize. This edits already configured rows, not process discovery or file inspection.

1. Select the exact rows. Duplicate executable names and even duplicate paths remain separate configured entries; an ordinal distinguishes them. Full path details are displayed only on explicit request.
2. Choose Copy or Move, and an existing or new destination. A new bubble defaults to disabled and Auto, with explicit enablement available; it does not inherit a pin automatically. The source group is retained even if no selected rows remain.
3. Review the complete configured change, including skipped duplicates, source/destination state, overlaps, limits and bindings. Copy never removes source rows. A matching configured selector in Move keeps the source row; removing it requires a separate exact-row removal action. Exact and name-only selectors are not silently merged.
4. Apply. Stale settings, unconfirmed outcomes and invalid plans do not imply successful application. Cancel makes no changes. The existing weakening confirmation remains authoritative where required.

This is a review of **configured selection**, not a verification of process coverage or network reachability.

## Connection binding
A bubble card always shows its configured binding. Auto sets no separate server condition and does not remove other bubbles' bindings. Nullora does not switch VPN clients or create a separate tunnel for every application.

- A disabled bubble or Whole PC mode exposes the configuration read-only.
- Explicit Refresh in the binding editor reads existing local TCP connections of recognized VPN clients. It does not send a new connectivity probe and is not an exhaustive server list; up to 12 observations. Failure, unavailable evidence and a successful empty observation are distinct.
- The stored binding and current observations are separate. A selected connection is checked again before saving; stale, unconfirmed and conflicting choices do not trigger automatic fallback.
- The binding is a condition applied to the detected system tunnel. Service readiness is not proof of an individual application's packet route. Overlapping enabled bubbles with different pins may wait rather than route independently; possible overlap is distinct from a known configured overlap.
