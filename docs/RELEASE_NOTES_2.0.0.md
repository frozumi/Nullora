# Nullora 2.0.0 Beta 2

> **Экспериментальная предварительная версия.** Некоторые новые возможности неполные или могут работать нестабильно. Для повседневной защиты выбирайте последнюю проверенную стабильную ветку. Сохраните текущие настройки перед обновлением.

## Новое

- **Главная и меню.** Все десять разделов видны сразу, в широком окне снизу в один ряд, в узком в два. Проверка прямо под состоянием; подробности объясняют конкретное приложение только по запросу. Весь ПК и аварийное отключение остаются под рукой.
- **Оформление.** Новый стеклянный док, оригинальный знак Nullora, обновлённые окна установки и первого запуска. В настройках можно вернуть Classic. Пять экспериментальных световых сцен включаются явно; при уменьшенном движении и высоком контрасте они отключаются.
- **Локальный каталог подключений.** Предпросмотр и подтверждение импорта, переименование и удаление; чувствительные конфигурации хранятся под защитой Windows DPAPI. Поддерживаемый VLESS TLS/REALITY через TCP/RAW можно проверить локально по структуре Xray 26.12.22. Подписки не скачиваются автоматически; WireGuard и OpenVPN — только хранение проверяемого подмножества форматов.
- **Приватность.** Локальный советник показывает план перед действием; внешний ИИ не используется. Очистка истории по сроку действует только после вашего подтверждения, а при сбое показывает ожидание.
- **Восстановление и доказательства защиты.** Перенесены исправления 1.13.2: проверка актуальности правил и состояния, безопасное повторное открытие точных выбранных приложений с отдельным результатом для каждого. Неизвестный результат больше не считается успехом.
- **Центр обновлений.** Приложение и установщик показывают канал `2.0.0-beta.1`; центр обновлений не считает будущий стабильный 2.0.0 той же версией.

## Границы этой беты

Импорт и локальная сборка конфигурации не устанавливают соединение с VPN. Встроенный двигатель и самостоятельная маршрутизация трафика приложения через назначенный пузырю VPN недоступны. Проверка структуры конфигурации, наблюдение адаптера и один HTTPS-запрос через туннель не подтверждают защиту всех приложений, DNS или IPv6 от утечек IP. Внешний VPN остаётся необходимым.

## English

**Experimental pre-release.** Some features remain incomplete or may be unreliable. Keep the previous stable installation and save settings before upgrading.

### Highlights

- **Home and navigation:** one visible dock exposes all ten sections in either one or two rows. Check is next to the live verdict. On-demand details explain an individual app or bubble. Whole PC and Emergency remain separate.
- **Appearance:** new light and dark glass surfaces plus redesigned Setup and first run. Keep the previous layout by choosing Classic. Five optional motion scenes never delay a safety command; reduced-motion and contrast settings take priority.
- Local profile catalog with explicit import review and user-bound DPAPI storage. Supported VLESS TCP/RAW TLS/REALITY format checks prepare a bounded Xray 26.12.22 configuration in memory. Subscriptions are not automatically fetched; supported WireGuard/OpenVPN input is stored only.
- Offline Privacy Adviser with explicit review and age-based journal cleanup that surfaces pending or failed cleanup.
- The 1.13.2 live-evidence and reviewed-recovery fixes: exact application selection, revalidation before each launch and per-row outcome, without assuming unknown results succeeded.
- Explicit beta identity in the app and setup. Update Center recognizes a future same-core stable 2.0.0 as a newer release.

### Limits

Import and format preparation do not start an engine, verify a remote peer or route application traffic. A managed VPN engine and independent Bubble Tunnel routing are not available in this beta. A detected adapter or measured HTTPS request is not proof of IPv4/IPv6/DNS or all-app leak prevention. An existing external VPN remains necessary.

Offline unit tests, isolated browser acceptance and compiler checks are not a real Windows installation or live-network certification.
