# Nullora 2.0.0 Beta 4

> **Экспериментальная предварительная версия.** Некоторые новые возможности неполные или могут работать нестабильно. Для повседневной защиты выбирайте последнюю проверенную стабильную ветку. Бета устанавливается вместо прежней версии, не рядом с ней. Сохраните текущие настройки перед обновлением.

## Что изменилось в Beta 4

- **Возвращение оригинальных движений.** Новый перламутровый логотип снова использует исходный движок Stage из 1.13.x и первой беты: орбиты приложений, движение глаз и наклон за курсором, инерцию кольца, мерцание, засыпание и пробуждение, импульсы проверки, замерзание и восстановление связи. Сохранены оригинальные тайминги и кривые. При этом состояние связи по-прежнему читается по новому выражению щита и тексту; в небольших окнах и мини-режиме скрываются только слишком мелкие значки орбиты. Новый щит с прежними движениями появился и в приветствии, сканировании приложений, диагностике, карточках пузырей и разделе «О Nullora».
- **Действительный экран запуска.** Загрузочный слой с фирменным знаком существует до запуска основного интерфейса, а не появляется в симуляции или галерее. При готовности рабочий интерфейс открывается собственным переходом. Повторное открытие, обычное закрытие и скрытие в трей получают реальные движения без подмены команды. Обычный переход при запуске занимает 760 мс, а при повторном открытии — 420 мс; когда состояние достоверно и допускает эффект, обычное закрытие или скрытие занимает 270 мс, расширенное — 390 мс. Системное сворачивание остаётся мгновенным. Запоздалая команда закрытия или скрытия больше не должна перебивать более позднее открытие окна. Если файлы интерфейса временно не загрузятся, локальная кнопка «Повторить» позволяет открыть его заново. Сниженная анимация, системное закрытие, аварийные действия и неоднозначные или критические состояния имеют приоритет над эффектом.
- **Состояние, а не догадка.** На главной, в заголовке окна, в карточках пузырей и на странице защиты устаревшие сведения больше не остаются оптимистичным статусом. После возврата в окно сведения старого наблюдения не выдаются за текущее состояние, даже если свежий ответ ещё не получен. Первоначально отсутствующий адаптер отличается от действительно потерянной связи; предыдущая тревога остаётся видимой как историческое предупреждение. В мини-режиме меню больше не закрывается из-за отложенного события автоматической прокрутки, если само меню не сдвинулось.
- **Дизайн, который уже понравился.** Сохранены темы Pearl и Obsidian, переносимая панель, её размеры и порядок, поиск настроек, выделение основного текста и Classic. Центр обновлений и установщик показывают отдельный канал `2.0.0-beta.4`.

Полный перечень исходных движений и методики проверки: `docs/testing/beta4-motion-reference.md` в Git-репозитории.

## Из предыдущей Beta 3 сохраняется

- **Щит на главной реагирует на состояние соединения.** Первое отсутствие адаптера и исчезновение ранее наблюдавшегося VPN выглядят по-разному. Проверка, пауза, устаревшие сведения и ошибка получили свои выражения. Выключение анимации сохраняет эти различия; подпись поясняет, что именно известно.
- **Панель подстраивается под вас.** Перетащите рукоятку к краю окна или выберите край в настройках. Размер кнопок с иконками и размер подписей настраиваются отдельно. Разделы можно переставить, а панель свернуть и вернуть. Мини-режим сохраняет видимый щит и кнопки защиты.
- **Найти настройку проще.** Нажмите кнопку поиска в заголовке или **Ctrl+K**, введите задачу («размер значков», «жирный», «галерея») и откройте результат. Поиск только переходит к выбранному элементу и ничего не включает. В настройках можно сделать статус и заголовки жирнее, оставив пояснения обычными.

- **Галерея движений.** В настройках откройте «Движение». В галерее 77 именованных сцен, включая 29 длинных; можно искать по названию, выбрать коллекцию и сравнить короткий и кинематографический варианты. Пример запуска и закрытия не закрывает настоящее окно. Обычное закрытие окна использует отдельный переход Beta 4, когда состояние это допускает; кинематографический режим даёт расширенный вариант. Уменьшенное движение отменяет анимацию.

## В этой ветке
- **Локальный каталог подключений.** Предпросмотр и подтверждение импорта, переименование и удаление; чувствительные конфигурации хранятся под защитой Windows DPAPI. Поддерживаемый VLESS TLS/REALITY через TCP/RAW можно проверить локально по структуре Xray 26.12.22. Подписки не скачиваются автоматически; WireGuard и OpenVPN — только хранение проверяемого подмножества форматов.
- **Приватность.** Локальный советник показывает план перед действием; внешний ИИ не используется. Очистка истории по сроку действует только после вашего подтверждения, а при сбое показывает ожидание.
- **Восстановление и доказательства защиты.** Перенесены исправления 1.13.2: проверка актуальности правил и состояния, безопасное повторное открытие точных выбранных приложений с отдельным результатом для каждого. Неизвестный результат больше не считается успехом.
- **Центр обновлений.** Приложение и установщик показывают канал `2.0.0-beta.4`; центр обновлений не считает будущий стабильный 2.0.0 той же версией.

## Границы этой беты

Импорт и локальная сборка конфигурации не устанавливают соединение с VPN. Встроенный двигатель и самостоятельная маршрутизация трафика приложения через назначенный пузырю VPN недоступны. Проверка структуры конфигурации, наблюдение адаптера и один HTTPS-запрос через туннель не подтверждают защиту всех приложений, DNS или IPv6 от утечек IP. Внешний VPN остаётся необходимым.

## English

**Experimental pre-release.** Some features remain incomplete or may be unreliable. This installs in the same location as earlier versions, not alongside them. Save your settings before upgrading.

### What changed in Beta 4

- **The original choreography is back.** The new pearl shield uses the Stage engine shared by 1.13.x and Beta 1, with the original orbit, pointer gaze and tilt, drag inertia, glint, idle sleep/wake, check pulses, freeze and recovery. Its new expressive face and evidence-based status remain. Only unreadably small orbit stamps are omitted where the compact geometry cannot accommodate them. The same new pearl artwork now participates in the original Welcome, scan, diagnostics, Bubble and About movements.
- **Actual window lifecycle, not a sample in a gallery.** A branded first-paint surface exists before the main module renders. The real window has its own entrance, restore and ordinary caption departure (exit or hide to tray); native minimize remains immediate. A stale caption intent cannot hide or quit a later presentation of the same window. Default entrance and restore use 760 ms and 420 ms optical transitions; eligible ordinary exit/hide uses 270 ms (390 ms cinematic). A local Retry link still works if the interface files fail to load. Reduced-motion, OS closure, emergency interaction, ambiguous/critical state and safety actions take precedence over effects.
- **Truthful readings.** Expired observations no longer leave an optimistic Home, window title, Bubble coverage/mascot or Safety status. On restoration, an old observation is not shown as current while a fresh reply is still pending. First-observed absence differs from an observed loss; an older alert remains explicitly historical. In compact layouts a queued automatic scroll no longer closes a correctly anchored menu.
- **Your existing workspace stays.** Pearl, Obsidian, Classic, the movable/resizable/reorderable Dock, mini mode, Search and stronger main headings are retained. The app and installer identify Beta 4 separately in the update channel.

The Git repository contains the full reference inventory and reproducible audit in `docs/testing/beta4-motion-reference.md`.

### Retained from Beta 3

- **A shield that responds.** An adapter missing on first observation looks different from a VPN that disappeared while Home was open. Checking, paused, expired and error readings have distinct expressions. Look at the accompanying verdict for the actual scope. With reduced motion, the expressions still differ.
- **A dock that fits your workspace.** Drag its handle to an edge or choose the edge in Settings. Resize the targets/icons and labels separately, reorder individual destinations, or collapse and restore the dock. Mini Home keeps a visible shield and protection controls.
- **Find the actual setting.** Use the title-bar search or **Ctrl+K**; try “icon size”, “bold” or “gallery”. A result only takes you to a page or focuses a control; it never applies a setting or runs a check. Important headings and the main status can be heavier without making the supporting text bold.

- **Motion Studio.** Open **Motion** in Settings. Search 77 named scenes, including 29 long-form scenes, by collection or name. Compare a brief cue with the cinematic treatment on a harmless sample. A preview never closes the actual window. Actual eligible normal caption close uses the separate Beta 4 lifecycle; cinematic mode gives its extended form. Reduced motion cancels effects.

### Also in the 2.0 preview

- Local profile catalog with explicit import review and user-bound DPAPI storage. Supported VLESS TCP/RAW TLS/REALITY format checks prepare a bounded Xray 26.12.22 configuration in memory. Subscriptions are not automatically fetched; supported WireGuard/OpenVPN input is stored only.
- Offline Privacy Adviser with explicit review and age-based journal cleanup that surfaces pending or failed cleanup.
- The 1.13.2 live-evidence and reviewed-recovery fixes: exact application selection, revalidation before each launch and per-row outcome, without assuming unknown results succeeded.
- Explicit beta identity in the app and setup. Update Center recognizes a future same-core stable 2.0.0 as a newer release.

### Limits

Import and format preparation do not start an engine, verify a remote peer or route application traffic. A managed VPN engine and independent Bubble Tunnel routing are not available in this beta. A detected adapter or measured HTTPS request is not proof of IPv4/IPv6/DNS or all-app leak prevention. An existing external VPN remains necessary.

Offline unit tests, isolated browser acceptance and compiler checks are not a real Windows installation or live-network certification.
