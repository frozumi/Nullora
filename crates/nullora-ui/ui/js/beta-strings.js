// Paired, privacy-safe 2.0 interface labels.
const copy = {
  "nav.connections": [
    "Connections",
    "Подключения"
  ],
  "nav.privacy": [
    "Privacy",
    "Приватность"
  ],
  "nav.more": [
    "More",
    "Ещё"
  ],
  "set.lookStyle": [
    "Interface",
    "Интерфейс"
  ],
  "set.lookStyleHint": [
    "Change the layout and appearance. Your rules, connections and settings stay the same.",
    "Компоновка и оформление изменятся. Правила, подключения и настройки сохранятся."
  ],
  "set.lookGlass": [
    "Glass",
    "Стекло"
  ],
  "set.lookClassic": [
    "Classic",
    "Классический"
  ],
  "set.openConnections": [
    "Open Connections",
    "Открыть подключения"
  ],
  "set.openPrivacy": [
    "Open Privacy",
    "Открыть приватность"
  ],
  "conn.title": [
    "Connections",
    "Подключения"
  ],
  "conn.lead": [
    "See what Windows reports, inspect Nullora’s rules, and manage saved connection profiles.",
    "Проверьте, что видит Windows, посмотрите состояние правил Nullora и управляйте профилями подключений."
  ],
  "conn.refresh": [
    "Refresh status",
    "Обновить статус"
  ],
  "conn.external": [
    "System tunnel",
    "Системный туннель"
  ],
  "conn.externalHint": [
    "An adapter is an observation, not proof of where every app sends traffic.",
    "Наличие адаптера не доказывает, что трафик каждого приложения идёт через него."
  ],
  "conn.guard": [
    "Protection evidence",
    "Сведения о защите"
  ],
  "conn.guardHint": [
    "Rules and the last request are shown separately. One successful check does not verify every app, DNS or IPv6.",
    "Правила и результат последнего запроса показаны отдельно. Одна проверка не подтверждает маршрут каждого приложения, DNS или IPv6."
  ],
  "conn.check": [
    "Open diagnostics",
    "Открыть диагностику"
  ],
  "conn.catalog": [
    "Saved profiles",
    "Сохранённые профили"
  ],
  "conn.catalogLead": [
    "Keep your own connection sources on this PC. Review what the importer recognized before saving.",
    "Храните свои источники подключений на этом ПК. Перед сохранением проверьте, что распознал импорт."
  ],
  "conn.managedUnavailable": [
    "This beta stores profiles. It does not start a VPN engine or change the Windows route.",
    "Эта бета сохраняет профили. Она не запускает VPN-движок и не меняет маршрут Windows."
  ],
  "conn.import": [
    "Import from clipboard",
    "Импортировать из буфера"
  ],
  "conn.importHint": [
    "Only the native importer reads the clipboard after you choose Import. Keys and links are not displayed here.",
    "Содержимое буфера читает только встроенный модуль и только после нажатия «Импортировать». Ключи и ссылки здесь не показываются."
  ],
  "conn.more": [
    "Show more profiles",
    "Показать ещё профили"
  ],
  "conn.experimentalTitle": [
    "Bubble Tunnel · experimental",
    "Туннель пузыря · эксперимент"
  ],
  "conn.experimentalUnavailable": [
    "Independent per-app routing is not available in this beta. Assigning a profile does not route traffic. Existing bubble rules are separate.",
    "Независимая маршрутизация по приложениям в этой бете недоступна. Выбор профиля не направляет через него трафик. Правила пузырей работают отдельно."
  ],
  "conn.kind.vless": [
    "VLESS",
    "VLESS"
  ],
  "conn.kind.subscription": [
    "Subscription source",
    "Источник подписки"
  ],
  "conn.kind.wireguard": [
    "WireGuard",
    "WireGuard"
  ],
  "conn.kind.openvpn": [
    "OpenVPN",
    "OpenVPN"
  ],
  "conn.security.tls": [
    "TLS",
    "TLS"
  ],
  "conn.security.reality": [
    "REALITY",
    "REALITY"
  ],
  "conn.transport.tcp": [
    "TCP",
    "TCP"
  ],
  "conn.transport.ws": [
    "WebSocket",
    "WebSocket"
  ],
  "conn.transport.grpc": [
    "gRPC",
    "gRPC"
  ],
  "conn.subscriptionStored": [
    "Source only. Not downloaded or connected.",
    "Только источник. Подписка не загружена, соединение не установлено."
  ],
  "conn.storedOnly": [
    "Stored locally. Not connected.",
    "Сохранён локально. Не подключён."
  ],
  "conn.candidateCount": [
    "Candidates: {n}",
    "Кандидатов: {n}"
  ],
  "conn.truncated": [
    "Only the first candidates are shown.",
    "Показаны только первые кандидаты."
  ],
  "conn.candidateKind.happ": [
    "Happ adapter",
    "Адаптер Happ"
  ],
  "conn.candidateKind.xray": [
    "Xray adapter",
    "Адаптер Xray"
  ],
  "conn.candidateKind.wireguard": [
    "WireGuard adapter",
    "Адаптер WireGuard"
  ],
  "conn.candidateKind.openvpn": [
    "OpenVPN adapter",
    "Адаптер OpenVPN"
  ],
  "conn.candidateKind.other": [
    "Other adapter",
    "Другой адаптер"
  ],
  "conn.externalSelected": [
    "Service candidate",
    "Кандидат службы"
  ],
  "conn.externalState.legacy": [
    "Older service: no adapter inventory",
    "Прежняя служба: нет списка адаптеров"
  ],
  "conn.externalState.invalid": [
    "Inconsistent adapter data",
    "Противоречивые данные об адаптерах"
  ],
  "conn.externalState.unavailable": [
    "No current adapter information",
    "Нет текущих сведений об адаптерах"
  ],
  "conn.externalState.none": [
    "No tunnel candidate found",
    "Кандидаты на туннель не найдены"
  ],
  "conn.externalState.unique": [
    "One tunnel candidate observed",
    "Обнаружен один кандидат на туннель"
  ],
  "conn.externalState.ambiguous": [
    "Multiple candidates; no single tunnel selected",
    "Несколько кандидатов: единый туннель не выбран"
  ],
  "conn.externalState.stale": [
    "Adapter information is out of date",
    "Сведения об адаптерах устарели"
  ],
  "conn.externalState.offline": [
    "Service observation unavailable",
    "Сведения службы недоступны"
  ],
  "conn.guardState.test": [
    "Test mode: no real rules",
    "Тестовый режим: реальные правила не применены"
  ],
  "conn.guardState.unknown": [
    "Current protection is unknown",
    "Текущее состояние защиты неизвестно"
  ],
  "conn.guardState.pending": [
    "Settings and service state are not confirmed together",
    "Настройки и состояние службы ещё не согласованы"
  ],
  "conn.guardState.checked": [
    "Rules and one recent tunnel check agree",
    "Правила и одна недавняя проверка туннеля согласованы"
  ],
  "conn.guardState.notVerified": [
    "Protection not confirmed here",
    "Защита здесь не подтверждена"
  ],
  "conn.ruleEvidence": [
    "Rule evidence",
    "Правила"
  ],
  "conn.rule.unknown": [
    "Unknown",
    "Неизвестно"
  ],
  "conn.rule.verified": [
    "Read back by service",
    "Подтверждены службой"
  ],
  "conn.rule.unverified": [
    "Not verified",
    "Не подтверждены"
  ],
  "conn.routeEvidence": [
    "Last route check",
    "Последняя проверка маршрута"
  ],
  "conn.route.unknown": [
    "No result",
    "Нет результата"
  ],
  "conn.route.disabled": [
    "Checks disabled",
    "Проверки отключены"
  ],
  "conn.route.stale": [
    "Result expired",
    "Результат устарел"
  ],
  "conn.route.passed": [
    "Request passed through tunnel",
    "Проверочный запрос прошёл через туннель"
  ],
  "conn.route.failed": [
    "Request failed or did not use tunnel",
    "Запрос не удался или прошёл вне туннеля"
  ],
  "conn.loading": [
    "Reading local catalog…",
    "Чтение локального каталога…"
  ],
  "conn.catalogState.ready": [
    "Local catalog available",
    "Локальный каталог доступен"
  ],
  "conn.catalogState.invalid": [
    "Catalog data could not be verified",
    "Не удалось подтвердить данные каталога"
  ],
  "conn.catalogState.unavailable": [
    "Local catalog unavailable",
    "Локальный каталог недоступен"
  ],
  "conn.inspect": ["Check format locally", "Проверить формат локально"],
  "conn.inspectPrepared": ["Nullora prepared an Xray v26.12.22 outbound configuration in memory. Nothing was started or saved. This does not test the endpoint, routing, or IP protection.", "Nullora собрала в памяти исходящую конфигурацию Xray v26.12.22. Ничего не запускалось и не сохранялось. Сервер, маршрутизация и защита IP не проверялись."],
  "conn.inspectUnsupported": ["This profile can be stored, but its settings are not supported by the local format check.", "Профиль можно хранить, но локальная проверка его настроек пока не поддерживается."],
  "conn.inspectUnknown": ["The local format check was unavailable. Nothing was started or changed.", "Локальная проверка формата недоступна. Ничего не запускалось и не менялось."],
  "conn.rename": [
    "Rename",
    "Переименовать"
  ],
  "conn.remove": [
    "Remove",
    "Удалить"
  ],
  "conn.empty": [
    "No saved profiles yet.",
    "Сохранённых профилей пока нет."
  ],
  "conn.changed": [
    "The catalog changed. Review the current list before trying again.",
    "Каталог изменился. Перед повтором проверьте актуальный список."
  ],
  "conn.saved": [
    "Profile data saved locally.",
    "Данные профилей сохранены локально."
  ],
  "conn.renamed": [
    "Profile renamed.",
    "Профиль переименован."
  ],
  "conn.removed": [
    "Profile removed from the local catalog.",
    "Профиль удалён из локального каталога."
  ],
  "conn.uncertain": [
    "Result not confirmed. The catalog was read again; nothing was retried.",
    "Результат не подтверждён. Каталог перечитан без повтора действия."
  ],
  "conn.importing": [
    "Preparing a local preview…",
    "Подготовка локального просмотра…"
  ],
  "conn.invalidInput": [
    "Nothing supported was recognized, or the preview is no longer valid. No profile was saved.",
    "Поддерживаемые записи не распознаны или просмотр устарел. Профили не сохранены."
  ],
  "conn.importReviewHint": [
    "Review the recognized profile information. Saving does not connect or fetch a subscription.",
    "Проверьте распознанные сведения. Сохранение не подключает VPN и не загружает подписку."
  ],
  "conn.skipped": [
    "Unsupported entries skipped: {n}.",
    "Пропущено неподдерживаемых записей: {n}."
  ],
  "conn.importReview": [
    "Review imported profiles",
    "Проверка импортируемых профилей"
  ],
  "conn.cancel": [
    "Cancel",
    "Отмена"
  ],
  "conn.importConfirm": [
    "Save locally",
    "Сохранить локально"
  ],
  "conn.cancelled": [
    "Import cancelled. Nothing saved.",
    "Импорт отменён. Ничего не сохранено."
  ],
  "conn.renameHint": [
    "This changes only the display name in the local catalog.",
    "Изменится только отображаемое имя в локальном каталоге."
  ],
  "conn.removeHint": [
    "This removes the selected profile from the local catalog. It does not disconnect an external VPN.",
    "Выбранный профиль будет удалён из локального каталога. Внешний VPN не отключится."
  ],
  "conn.name": [
    "Display name",
    "Отображаемое имя"
  ],
  "conn.renameReview": [
    "Rename this profile?",
    "Переименовать профиль?"
  ],
  "conn.removeReview": [
    "Remove this saved profile?",
    "Удалить сохранённый профиль?"
  ],
  "motionLab.style.ripple": [
    "Ripple",
    "Рябь"
  ],
  "motionLab.style.ribbon": [
    "Ribbon",
    "Лента"
  ],
  "motionLab.style.lens": [
    "Lens",
    "Линза"
  ],
  "motionLab.previewDirection": [
    "Travel",
    "Направление"
  ],
  "motionLab.direction.forward": [
    "Forward",
    "Вперёд"
  ],
  "motionLab.direction.reverse": [
    "Reverse",
    "Назад"
  ],
  "motionLab.previewFinish": [
    "Surface",
    "Поверхность"
  ],
  "motionLab.finish.edge": [
    "Edge",
    "Контур"
  ],
  "motionLab.finish.prism": [
    "Prism",
    "Призма"
  ],
  "motionLab.galleryCounts": [
    "{recipes} named cues, {motions} motion combinations, {effects} surface variants. Each variant is a combination, not a separately drawn animation.",
    "Именованных эффектов: {recipes}; сочетаний движения: {motions}; вариантов оформления: {effects}. Вариант — это сочетание параметров, а не отдельная нарисованная анимация."
  ],
  "motionLab.recipe.connection-reveal": [
    "System tunnel",
    "Системный туннель"
  ],
  "motionLab.recipe.provider-row": [
    "Adapter candidate",
    "Кандидат на адаптер"
  ],
  "motionLab.recipe.catalog-enter": [
    "Open catalog",
    "Открытие каталога"
  ],
  "motionLab.recipe.catalog-import": [
    "Import preview",
    "Просмотр импорта"
  ],
  "motionLab.recipe.catalog-save": [
    "Profile saved",
    "Профиль сохранён"
  ],
  "motionLab.recipe.catalog-rename": [
    "Profile renamed",
    "Профиль переименован"
  ],
  "motionLab.recipe.catalog-remove": [
    "Profile removed",
    "Профиль удалён"
  ],
  "motionLab.recipe.privacy-reveal": [
    "Open Privacy",
    "Открытие приватности"
  ],
  "motionLab.recipe.plan-select": [
    "Choose a plan",
    "Выбор плана"
  ],
  "motionLab.recipe.plan-review": [
    "Review a suggestion",
    "Проверка рекомендации"
  ],
  "motionLab.recipe.plan-dismiss": [
    "Dismiss preview",
    "Закрытие просмотра"
  ],
  "motionLab.recipe.look-switch": [
    "Switch appearance",
    "Смена оформления"
  ],
  "motionLab.recipe.inspector-reveal": [
    "Open inspector",
    "Открытие инспектора"
  ],
  "motionLab.recipe.scope-filter": [
    "Filter list",
    "Фильтрация списка"
  ],
  "motionLab.recipe.history-detail": [
    "Open event details",
    "Открытие события"
  ],
  "motionLab.recipe.more-open": [
    "Open more destinations",
    "Открытие дополнительных разделов"
  ],
  "pc.title": [
    "Privacy center",
    "Центр приватности"
  ],
  "pc.lead": [
    "Understand what Nullora stores, what can leave this PC, and what you can change.",
    "Узнайте, что хранит Nullora, какие запросы могут покинуть этот ПК и что можно изменить."
  ],
  "pc.refresh": [
    "Refresh local evidence",
    "Обновить локальные сведения"
  ],
  "pc.adviser": [
    "Local assistant",
    "Локальный помощник"
  ],
  "pc.adviserHint": [
    "Suggestions are made on this PC. Nothing is sent to an AI service. Review every plan before applying it.",
    "Рекомендации создаются на этом ПК. В ИИ-сервисы ничего не отправляется. Перед любым действием проверьте его план."
  ],
  "pc.inventory": [
    "Data and outbound requests",
    "Данные и внешние запросы"
  ],
  "pc.inventoryHint": [
    "This inventory covers Nullora’s own features, not unrelated activity by Windows or other apps.",
    "Здесь перечислены только функции Nullora, а не активность Windows или других приложений."
  ],
  "pc.manage": [
    "Manage",
    "Управление"
  ],
  "pc.refreshed": [
    "Local evidence refreshed.",
    "Локальные сведения обновлены."
  ],
  "pc.unavailable": [
    "A current service snapshot is unavailable. No action will be inferred.",
    "Нет актуальных сведений службы. Действия не предлагаются."
  ],
  "pc.noSuggestions": [
    "No suggestions from the evidence available. This is not a guarantee of protection.",
    "По имеющимся данным рекомендаций нет. Это не гарантия защиты."
  ],
  "pc.stale": [
    "The information has changed. Open the plan again before acting.",
    "Сведения изменились. Перед действием снова откройте план."
  ],
  "pc.review": [
    "Review plan",
    "Посмотреть план"
  ],
  "pc.reviewTitle": [
    "Review a local suggestion",
    "Проверка локальной рекомендации"
  ],
  "pc.cancel": [
    "Cancel",
    "Отмена"
  ],
  "pc.approve": [
    "Confirm plan",
    "Подтвердить план"
  ],
  "pc.plan": [
    "Proposed action",
    "Предлагаемое действие"
  ],
  "pc.evidence": [
    "Based on",
    "Основание"
  ],
  "pc.retentionVerified": [
    "Service confirms retention of up to {n} days.",
    "Служба подтверждает срок хранения до {n} дн."
  ],
  "pc.retentionUnverified": [
    "The service has not confirmed age-based removal. The size limit can remove entries sooner.",
    "Служба не подтвердила удаление по сроку хранения. Лимит размера может сократить историю."
  ],
  "pc.alertsEnabled": [
    "Local notifications enabled.",
    "Локальные уведомления включены."
  ],
  "pc.policySaved": [
    "Policy saved.",
    "Настройки службы сохранены."
  ],
  "pc.pending": [
    "Waiting for confirmation from the service.",
    "Ожидание подтверждения службы."
  ],
  "pc.uncertain": [
    "Result not confirmed. No automatic retry.",
    "Результат не подтверждён. Автоматического повтора нет."
  ],
  "pc.data.checks": [
    "Connection checks",
    "Проверки соединения"
  ],
  "pc.dataHint.checks": [
    "A network check contacts the configured targets. Targets can see the connection’s source address.",
    "Проверка отправляет запросы настроенным адресатам. Они могут видеть исходный адрес соединения."
  ],
  "pc.data.profiles": [
    "Connection profiles",
    "Профили подключений"
  ],
  "pc.dataHint.profiles": [
    "Saved connection sources are local. Ordinary diagnostics and policy exports should not contain their credentials.",
    "Источники подключений хранятся локально. Обычная диагностика и экспорт политики не предназначены для передачи их ключей."
  ],
  "pc.data.updates": [
    "Update checks",
    "Обновления"
  ],
  "pc.dataHint.updates": [
    "Checking for a release contacts GitHub. Downloading an installer is a separate action.",
    "Проверка выпуска обращается к GitHub. Загрузка установщика — отдельное действие."
  ],
  "pc.data.fonts": [
    "Optional fonts",
    "Дополнительные шрифты"
  ],
  "pc.dataHint.fonts": [
    "Optional typefaces are downloaded only when requested. Bundled fonts do not need a connection.",
    "Дополнительные гарнитуры загружаются по запросу. Встроенным шрифтам интернет не нужен."
  ],
  "pc.data.journal": [
    "Local activity journal",
    "Локальный журнал"
  ],
  "pc.dataHint.journal": [
    "The journal records service events on this PC. You can inspect or clear it in its own controls.",
    "Журнал сохраняет события службы на этом ПК. Записи можно просмотреть и очистить в разделе журнала."
  ],
  "pc.rec.scopePending": [
    "Review your active scope",
    "Проверьте текущий режим"
  ],
  "pc.reason.scopePending": [
    "The current policy and service state do not agree yet.",
    "Текущее состояние службы и политика ещё не согласованы."
  ],
  "pc.rec.connectionUnknown": [
    "Inspect the system tunnel",
    "Проверьте системный туннель"
  ],
  "pc.reason.connectionUnknown": [
    "The current data does not identify a single usable tunnel.",
    "Данные не указывают на один подтверждённый системный туннель."
  ],
  "pc.rec.rulesUnverified": [
    "Inspect the protection rules",
    "Проверьте правила защиты"
  ],
  "pc.reason.rulesUnverified": [
    "The service has not confirmed that the expected rules are present.",
    "Служба не подтвердила наличие ожидаемых правил."
  ],
  "pc.rec.diagnosticsOff": [
    "Review connection checks",
    "Посмотрите настройки проверок"
  ],
  "pc.reason.diagnosticsOff": [
    "Connection checks are disabled. The last result cannot prove the current route.",
    "Проверки отключены. Предыдущий результат не подтверждает текущий маршрут."
  ],
  "pc.rec.checkStale": [
    "Open connection diagnostics",
    "Откройте диагностику соединения"
  ],
  "pc.reason.checkStale": [
    "The last check is missing or out of date.",
    "Результат последней проверки отсутствует или устарел."
  ],
  "pc.rec.checkFailed": [
    "Inspect the last check",
    "Посмотрите результат проверки"
  ],
  "pc.reason.checkFailed": [
    "The last observed check failed or did not use the expected tunnel.",
    "Последний проверочный запрос не удался или прошёл вне ожидаемого туннеля."
  ],
  "pc.rec.reviewDirect": [
    "Review direct-access settings",
    "Проверьте настройки прямого доступа"
  ],
  "pc.reason.reviewDirect": [
    "The current policy allows direct access in at least one configured case.",
    "Текущая политика допускает прямой доступ хотя бы в одном случае."
  ],
  "pc.rec.shorterRetention": [
    "Shorten journal retention",
    "Сократите срок хранения журнала"
  ],
  "pc.reason.shorterRetention": [
    "The configured history window can be shortened. Entries outside it may be permanently removed.",
    "Срок хранения можно сократить. Старые записи могут быть безвозвратно удалены."
  ],
  "pc.rec.reviewRetention": [
    "Review journal retention",
    "Посмотрите срок хранения журнала"
  ],
  "pc.reason.reviewRetention": [
    "The current service does not confirm enforcement of a retention window.",
    "Служба не подтверждает соблюдение срока хранения."
  ],
  "pc.rec.enableAlerts": [
    "Turn on local alerts",
    "Включите локальные уведомления"
  ],
  "pc.reason.enableAlerts": [
    "Local alerts are disabled. An event may require opening Nullora to notice it.",
    "Локальные уведомления отключены. Чтобы увидеть событие, может потребоваться открыть Nullora."
  ],
  "pc.source.localStatus": [
    "Service status on this PC",
    "Состояние службы на этом ПК"
  ],
  "pc.source.localPolicy": [
    "Current local policy",
    "Текущая локальная политика"
  ],
  "pc.source.localPreferences": [
    "Local interface preferences",
    "Локальные настройки интерфейса"
  ],
  "pc.action.openCheck": [
    "Open Check. A network test, if desired, is started separately.",
    "Открыть «Проверку». Сетевой тест при необходимости запускается отдельно."
  ],
  "pc.action.openSafety": [
    "Open Safety and inspect the evidence.",
    "Открыть «Безопасность» и посмотреть сведения."
  ],
  "pc.action.openConnections": [
    "Open Connections without starting or stopping a VPN.",
    "Открыть «Подключения», не запуская и не останавливая VPN."
  ],
  "pc.action.openSettings": [
    "Open Settings without changing them.",
    "Открыть «Настройки», ничего не меняя."
  ],
  "pc.action.savePolicy": [
    "Save the reviewed retention policy.",
    "Сохранить проверенный срок хранения."
  ],
  "pc.action.enableAlerts": [
    "Enable local interface alerts.",
    "Включить локальные уведомления интерфейса."
  ],
  "pc.risk.navigation": [
    "Navigation only; no policy or network changes.",
    "Только переход к разделу; политика и сеть не изменятся."
  ],
  "pc.risk.historyRemoval": [
    "Older entries may be deleted permanently.",
    "Старые записи могут быть безвозвратно удалены."
  ],
  "pc.risk.localPreference": [
    "Only a preference on this PC changes.",
    "Изменится только настройка на этом ПК."
  ],
  "motionLab.sampleOptions": [
    "Customize this preview",
    "Настроить этот образец"
  ],
  "motionLab.fromFamily": [
    "Use family setting",
    "Из настроек группы"
  ],
  "motionLab.direction.across": [
    "Crosswise",
    "Поперёк"
  ],
  "pc.retentionTitle": [
    "Journal retention",
    "Хранение журнала"
  ],
  "pc.retentionHint": [
    "Set a maximum age for service events on this PC. Size limits may remove events sooner. This does not record app traffic.",
    "Задайте предельный срок хранения событий службы на этом ПК. При нехватке места записи могут исчезнуть раньше. Трафик приложений не записывается."
  ],
  "pc.retentionOptionOff": [
    "Size limit only",
    "Только лимит размера"
  ],
  "pc.retentionOptionDays": [
    "{n} days",
    "{n} дн."
  ],
  "pc.retentionCustom": [
    "Custom period",
    "Свой срок"
  ],
  "pc.retentionDays": [
    "Days to keep",
    "Срок в днях"
  ],
  "pc.retentionReview": [
    "Review retention change",
    "Проверить изменение срока"
  ],
  "pc.retentionBeforeAfter": [
    "Current: {before}. Proposed: {after}.",
    "Сейчас: {before}. Предлагается: {after}."
  ],
  "pc.retentionDiscardWarning": [
    "Older events can be removed permanently. This cannot be undone.",
    "Старые события могут быть удалены безвозвратно. Это нельзя отменить."
  ],
  "pc.retentionDisableHint": [
    "This turns off the age limit, not the journal. Size-based rotation still applies. Deleted entries are not restored.",
    "Это отключает ограничение по возрасту, а не сам журнал. Лимит размера остаётся. Удалённые записи не восстанавливаются."
  ],
  "pc.retentionApplied": [
    "Retention confirmed by the service.",
    "Условия хранения подтверждены службой."
  ],
  "pc.retentionPending": [
    "Waiting for the service to confirm retention.",
    "Ожидание подтверждения условий хранения службой."
  ],
  "pc.retentionState.off": [
    "Age-based cleanup off",
    "Очистка по сроку отключена"
  ],
  "pc.retentionState.active": [
    "Service confirms up to {n} days",
    "Служба подтверждает срок до {n} дн."
  ],
  "pc.retentionState.cleanupPending": [
    "Cleanup not confirmed",
    "Очистка не подтверждена"
  ],
  "pc.retentionState.unavailable": [
    "No current retention evidence",
    "Нет актуальных сведений о хранении"
  ],
  "pc.retentionState.invalid": [
    "Inconsistent retention evidence",
    "Противоречивые сведения о хранении"
  ],
  "pc.retentionState.legacy": [
    "Older service: retention not confirmed",
    "Прежняя служба: срок хранения не подтверждён"
  ],
  "pc.action.setHistoryRetention": [
    "Apply the reviewed journal retention.",
    "Применить проверенные настройки хранения журнала."
  ],
  "pc.risk.retentionSettings": [
    "A shorter period may permanently remove older records.",
    "Уменьшение срока может безвозвратно удалить старые записи."
  ]
};
export const BETA_EN = Object.freeze(Object.fromEntries(Object.entries(copy).map(([id,[label]])=>[id,label])));
export const BETA_RU = Object.freeze(Object.fromEntries(Object.entries(copy).map(([id,[,label]])=>[id,label])));
