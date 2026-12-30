# Nullora 2.0.0 Beta 3

> **Экспериментальная предварительная версия.** Некоторые новые возможности неполные или могут работать нестабильно. Для повседневной защиты выбирайте последнюю проверенную стабильную ветку. Бета устанавливается вместо прежней версии, не рядом с ней. Сохраните текущие настройки перед обновлением.

## Что изменилось в Beta 3

- **Щит на главной реагирует на состояние соединения.** Первое отсутствие адаптера и исчезновение ранее наблюдавшегося VPN выглядят по-разному. Проверка, пауза, устаревшие сведения и ошибка получили свои выражения. Выключение анимации сохраняет эти различия; подпись поясняет, что именно известно.
- **Панель подстраивается под вас.** Перетащите рукоятку к краю окна или выберите край в настройках. Размер кнопок с иконками и размер подписей настраиваются отдельно. Разделы можно переставить, а панель свернуть и вернуть. Мини-режим сохраняет видимый щит и кнопки защиты.
- **Найти настройку проще.** Нажмите кнопку поиска в заголовке или **Ctrl+K**, введите задачу («размер значков», «жирный», «галерея») и откройте результат. Поиск только переходит к выбранному элементу и ничего не включает. В настройках можно сделать статус и заголовки жирнее, оставив пояснения обычными.

- **Галерея движений.** В настройках откройте «Движение». В галерее 77 именованных сцен, включая 29 длинных; можно искать по названию, выбрать коллекцию и сравнить короткий и кинематографический варианты. Пример запуска и закрытия не закрывает настоящее окно. Выход самой программы получает короткий эффект только в явно включённом кинематографическом режиме, когда состояние это допускает. Уменьшенное движение отменяет анимацию.

## В этой ветке
- **Локальный каталог подключений.** Предпросмотр и подтверждение импорта, переименование и удаление; чувствительные конфигурации хранятся под защитой Windows DPAPI. Поддерживаемый VLESS TLS/REALITY через TCP/RAW можно проверить локально по структуре Xray 26.12.22. Подписки не скачиваются автоматически; WireGuard и OpenVPN — только хранение проверяемого подмножества форматов.
- **Приватность.** Локальный советник показывает план перед действием; внешний ИИ не используется. Очистка истории по сроку действует только после вашего подтверждения, а при сбое показывает ожидание.
- **Восстановление и доказательства защиты.** Перенесены исправления 1.13.2: проверка актуальности правил и состояния, безопасное повторное открытие точных выбранных приложений с отдельным результатом для каждого. Неизвестный результат больше не считается успехом.
- **Центр обновлений.** Приложение и установщик показывают канал `2.0.0-beta.3`; центр обновлений не считает будущий стабильный 2.0.0 той же версией.

## Границы этой беты

Импорт и локальная сборка конфигурации не устанавливают соединение с VPN. Встроенный двигатель и самостоятельная маршрутизация трафика приложения через назначенный пузырю VPN недоступны. Проверка структуры конфигурации, наблюдение адаптера и один HTTPS-запрос через туннель не подтверждают защиту всех приложений, DNS или IPv6 от утечек IP. Внешний VPN остаётся необходимым.

## English

**Experimental pre-release.** Some features remain incomplete or may be unreliable. This installs in the same location as earlier versions, not alongside them. Save your settings before upgrading.

### What changed in Beta 3

- **A shield that responds.** An adapter missing on first observation looks different from a VPN that disappeared while Home was open. Checking, paused, expired and error readings have distinct expressions. Look at the accompanying verdict for the actual scope. With reduced motion, the expressions still differ.
- **A dock that fits your workspace.** Drag its handle to an edge or choose the edge in Settings. Resize the targets/icons and labels separately, reorder individual destinations, or collapse and restore the dock. Mini Home keeps a visible shield and protection controls.
- **Find the actual setting.** Use the title-bar search or **Ctrl+K**; try “icon size”, “bold” or “gallery”. A result only takes you to a page or focuses a control; it never applies a setting or runs a check. Important headings and the main status can be heavier without making the supporting text bold.

- **Motion Studio.** Open **Motion** in Settings. Search 77 named scenes, including 29 long-form scenes, by collection or name. Compare a brief cue with the cinematic treatment on a harmless sample. A preview never closes the actual window. When the cinematic mode is explicitly enabled and the current state permits it, a short fold also accompanies a real caption close. Reduced motion cancels effects.

### Also in the 2.0 preview

- Local profile catalog with explicit import review and user-bound DPAPI storage. Supported VLESS TCP/RAW TLS/REALITY format checks prepare a bounded Xray 26.12.22 configuration in memory. Subscriptions are not automatically fetched; supported WireGuard/OpenVPN input is stored only.
- Offline Privacy Adviser with explicit review and age-based journal cleanup that surfaces pending or failed cleanup.
- The 1.13.2 live-evidence and reviewed-recovery fixes: exact application selection, revalidation before each launch and per-row outcome, without assuming unknown results succeeded.
- Explicit beta identity in the app and setup. Update Center recognizes a future same-core stable 2.0.0 as a newer release.

### Limits

Import and format preparation do not start an engine, verify a remote peer or route application traffic. A managed VPN engine and independent Bubble Tunnel routing are not available in this beta. A detected adapter or measured HTTPS request is not proof of IPv4/IPv6/DNS or all-app leak prevention. An existing external VPN remains necessary.

Offline unit tests, isolated browser acceptance and compiler checks are not a real Windows installation or live-network certification.
