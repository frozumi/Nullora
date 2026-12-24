# Частые вопросы

Если интернет уже пропал, начните с восстановления. Здесь собраны ответы про выбор программ, чтение состояния и проверку версии. [Аварийное восстановление](RECOVERY.md).

**Зачем нужна Nullora?** Она ограничивает сетевой доступ выбранных программ по настройкам VPN и показывает текущее состояние защиты. Для обычной работы ей нужен отдельный совместимый VPN.

**Что означает «Правила применены»?** Windows приняла правила, относящиеся к выбранным программам. Это не результат проверки каждого возможного соединения. Сценарии независимой проверки есть в [модели угроз](THREAT_MODEL.md).

**Что, если я просто закрою окно?** Установленная служба продолжает работать по своим настройкам. Для отключения правил используйте отдельное действие в окне. При сбое воспользуйтесь [аварийным выходом](RECOVERY.md).

**Как отключить автозапуск окна?** В общих настройках нажмите «Отключить автозапуск». При следующем входе значок Nullora можно открыть вручную. Служба продолжит применять сохранённые правила при запуске Windows.

**Что происходит при обрыве VPN?** В режиме пузырей ограничения Nullora касаются выбранных программ. Ограничения для остальных приложений Windows применяются после включения режима «Весь ПК». В настройках безопасности можно выбрать закрытие приложений и их вспомогательных процессов при обрыве. Перед включением удерживайте кнопку подтверждения. Открытые приложения могут потерять несохранённую работу.

**Можно ли выключить сетевые проверки?** Да. Снимите флажок «Внешние проверки связи» в настройках подключения. В окне продолжат отображаться локальные сведения. Проверка доступности через VPN будет отключена.

**Почему защищаемая программа не подключается?** Проверьте найденный туннель, состояние карантина и состав пузыря. Если связь нужна без ограничений Nullora, используйте восстановление. Сохраните работу перед перезапуском приложения.

**VPN после запуска Windows пишет, что подключён, но интернета нет. Что делать?** Откройте «Проверку» и посмотрите, прошла ли проверка через туннель. VPN-клиент, его транспортные процессы и сама Nullora должны оставаться вне пузырей. Если около программы появилось предложение убрать её из пузыря, сделайте это и переподключите VPN. Остальные программы продолжат работать по правилам своих пузырей. Аварийное отключение требуется только тогда, когда обычное восстановление недоступно.

**Почему VPN перестал подключаться в режиме «Весь ПК»?** Проверьте, остались ли прежними файл VPN-клиента, IP-адрес сервера, порт и протокол. Обновите список в настройках подключения. Чтобы сначала вернуть обычную связь Windows, воспользуйтесь [аварийным восстановлением](RECOVERY.md).

**Где взять адрес и порт для режима «Весь ПК»?** Откройте настройки этого режима на главной. Пока VPN подключён, нажмите «Найти текущие подключения VPN». Сверьте предложенный адрес и порт с настройками VPN. В подсказках видны только открытые TCP-подключения. Для UDP можно заполнить поля вручную. Нажмите «Проверить настройки», чтобы увидеть, найден ли ваш туннель и доступны ли файлы VPN.

**Когда пользоваться кнопкой «Аварийное отключение»?** Откройте её на главной, только если из-за Nullora пропал интернет и VPN не подключается. Если можете, сохраните работу. После удержания кнопки подтверждения Nullora принудительно завершит программы из всех пузырей и снимет свои ограничения для всего компьютера. После этого Windows сможет подключаться напрямую. [Пошаговое восстановление](RECOVERY.md).

**Где посмотреть настройки и удалить данные?** Откройте «Настройки» для управления конфигурацией и «Безопасность» для истории. Во время удаления Nullora можно также очистить настройки и журнал службы. Скачанные или экспортированные копии остаются в месте, куда вы их сохранили.

**Можно ли полностью проверить защиту одним HTTPS-запросом?** Ответ одного сервера говорит о доступности этого сервера. Для проверки реального обрыва нужны наблюдения за контрольным трафиком выбранной программы на вашем VPN.

**Что означает предупреждение при запуске установщика?** Windows оценивает подпись и репутацию файла. Сравните сумму и статус подписи с данными официального выпуска. [Проверка выпуска](RELEASE.md).

## Настройка в повседневной работе

**Как выбрать программу, которой нет в списке?** Откройте настройки пузыря и укажите исполняемый файл вручную. После обновления программы проверьте путь ещё раз. Если она открывает отдельный процесс для связи, проверьте, нужно ли добавить его в этот пузырь.

**Почему возле программы написано «Правила для файла не найдены»?** Проверьте, что пузырь включён. Если добавили программу по имени файла, запустите её, чтобы Nullora смогла найти путь. Если программа переехала или обновилась, укажите её текущий файл в пузыре.

**Как найти событие в журнале?** Откройте «Журнал» и выберите нужный фильтр. Например, «VPN» оставит события о подключении. Раскройте запись, чтобы увидеть, что изменилось. Поиск работает по тексту журнала, а кнопка копирования берёт записи из текущей выборки. Перед отправкой проверьте скопированный текст.

**Какой отчёт выбрать для поддержки?** Начните с короткого, если проблема произошла недавно. В полном есть все доступные события и больше сведений о текущем состоянии. Оба варианта видны перед копированием. Отчёт можно открыть из журнала или раздела «Безопасность».

**Где сменить размер текста или убрать движение?** В «Настройках» откройте «Внешний вид» для масштаба и размера окна. Уровень движения меняется в разделе анимаций. Размеры окна доступны и с кнопки в заголовке.

**Как узнать, какой файл установлен?** Раздел «Безопасность» показывает версию программы, SHA-256 и состояние цифровой подписи. Для сверки используйте файлы того же выпуска. [Проверка загрузки](RELEASE.md).

**Как вернуться к обычной работе после карантина?** Когда готовы снова давать приложениям сетевой доступ, снимите карантин в окне Nullora и проверьте статус VPN. Если служба недоступна, откройте инструкцию восстановления. [Аварийное восстановление](RECOVERY.md).

**Как перенести несколько приложений в другой пузырь?** В меню пузыря откройте организатор, выберите конкретные строки, копирование или перемещение и проверьте план до сохранения. Это изменение выбранных настроек, не проверка фактического охвата. [Организатор и привязки](BUBBLE_ORGANIZER.md).

**Можно ли выбрать отдельный VPN-сервер для каждого приложения?** Привязка пузыря задаёт условие существующего TCP-соединения VPN-клиента, но Nullora не переключает сервер и не создаёт независимый туннель. Выберите автоматический режим или явно обновите локальные наблюдения. При выключенном пузыре или режиме «Весь ПК» его привязка доступна только для просмотра. [Подробности](BUBBLE_ORGANIZER.md).


---

# Frequently asked questions

If you already lost internet access, start with recovery. This page covers app selection, status information and version verification. [Emergency recovery](RECOVERY.md).

**Why use Nullora?** It restricts network access for selected programs according to your VPN configuration and reports protection status. It requires a separate compatible VPN for normal use.

**What does Rules applied mean?** Windows accepted rules for the selected apps. Individual connections still need independent testing. See the [threat model](THREAT_MODEL.md).

**How do I turn off app startup?** Select Disable startup in General Settings. You can open Nullora manually after signing in. The service still applies your saved protection rules when Windows starts.

**What happens if the VPN drops?** In Bubbles mode, Nullora restricts the selected apps. Windows-wide restrictions apply when you turn on Whole PC. In Security settings, you can choose to close apps and their helper processes when the VPN drops. Hold the confirmation button to enable the option. Open apps may lose unsaved work.

**What happens if I close the window?** The installed service continues according to its settings. Use the separate release action to remove rules. If the window or service fails, follow [emergency recovery](RECOVERY.md).

**Can I turn off connectivity probes?** Yes. Turn off External connectivity checks in connection settings. Local status remains visible. Reachability through the VPN will be unverified.

**Why can my protected app no longer connect?** Check the detected tunnel, quarantine and bubble contents. Use recovery if you need access without Nullora's restrictions. Save work before restarting the app.

**My VPN says it is connected after Windows starts, but there is no internet. What should I do?** Open Check and review the result of the tunnel connection check. Keep the VPN client, its transport processes and Nullora outside bubbles. If an app is marked Remove from bubble, remove it and reconnect your VPN. The other selected apps retain their bubble rules. Use emergency release when ordinary recovery is unavailable.

**Why won't my VPN reconnect in Whole PC mode?** Check whether the VPN executable, server IP address, port or protocol changed. Update the connection list in Settings. Use [emergency recovery](RECOVERY.md) if you need to restore normal Windows networking first.

**Where can I find the address and port for Whole PC mode?** Open Whole PC on Home. While your VPN is connected, select Find VPN connections. Compare the suggested address and port with your VPN settings. The suggestions show active TCP connections. Enter UDP settings manually. Select Check settings to see whether Nullora detects the tunnel and can find your VPN executables.

**When should I use Emergency release?** Open it on Home only if Nullora has cut off your internet and the VPN cannot reconnect. Save work if you can. After you hold the confirmation button, Nullora will force running apps in all bubbles to close and remove its restrictions across the PC. Windows can connect directly afterwards. [Step-by-step recovery](RECOVERY.md).

**Where can I see settings and delete data?** Use Settings for configuration and Safety for history. You can also remove service settings and history during uninstall. Downloads or exports remain in the locations where you saved them.

**Can one HTTPS request verify all protection?** One server's response establishes that the server responded. Testing a real drop requires observation of controlled traffic from the selected app using your VPN.

**What does the setup warning mean?** Windows assesses file signatures and reputation. Compare the hash and signature state with information from the official release. [Release verification](RELEASE.md).

## Everyday setup

**How do I select a program missing from the list?** Open the bubble's settings and add its executable manually. Check the path again after the app updates. If it launches a separate process for network access, check whether you need that process in the bubble too.

**Why does an app say No matching rules found?** Check that the bubble is enabled. If you added the app by filename, launch it so Nullora can find its path. If the app moved or updated, select its current executable in the bubble.

**How do I find an event in History?** Open History and select a filter. For example, VPN shows connection events. You can search the event text and copy entries that match the current filters. Review the copied text before sharing it.

**Which report should I use for support?** Start with the short report if the problem just happened. The full report includes all available events and more detail about the current state. Both have a preview. Open them from History or Safety.

**Where can I adjust text size or turn motion down?** Open Settings and look under Appearance for scale and window size. The animation settings control motion. You can also change the window size from the title bar.

**How do I identify the file that is installed?** Safety lists the app version, SHA-256 and digital signature status. Use the files from the same release when comparing them. [Verify a download](RELEASE.md).

**How do I resume after quarantine?** When you're ready to give the selected programs network access again, lift quarantine in Nullora and check your VPN status. If the service is unreachable, use the recovery instructions. [Emergency recovery](RECOVERY.md).

**How do I move multiple selected apps to another bubble?** Open the Organizer from the bubble menu, select exact configured rows, choose Copy or Move, and review the plan before saving. This changes configuration, not verified coverage. [Organizer and bindings](BUBBLE_ORGANIZER.md).

**Can I choose a separate VPN server for each application?** A bubble pin specifies a condition based on an existing VPN-client TCP connection; Nullora does not switch servers or create independent tunnels per app. Choose Auto or explicitly refresh local observations. Binding changes are read-only for a disabled bubble or in Whole PC mode. [Details](BUBBLE_ORGANIZER.md).
