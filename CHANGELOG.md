# Изменения

## 1.3.1

- Официальные выпуски доступны через GitHub Releases. Для загрузок доступны SHA-256, исходники той же версии и список лицензий.
- Обновлены инструкции по установке, восстановлению доступа и приватной отправке сообщений об уязвимостях. В политике конфиденциальности описано, как команда работает с обращениями.

## 1.3.0

- После обрыва VPN Nullora показывает, какие программы закрылись. Когда защита снова работает, можно вручную открыть выбранные программы или все доступные из списка.
- Если перед аварийным снятием правил программа осталась открыта, Nullora сохраняет ограничения и предлагает закрыть её вручную или повторить попытку с правами администратора.
- В установщике можно настроить движение. Начальный режим выбирает нагрузку автоматически. При обновлении установщик показывает обе версии и сообщает о сохранении настроек.
- Можно выгрузить отдельные пузыри, настройки и оформление в один профиль. Перед сохранением цветов есть предпросмотр. К шрифтам добавлен Manrope.
- Проверка различает активные туннели и системный прокси Windows. В списке известных клиентов появились INCY и v2RayTun.

## 1.2.3

- Если обновление программы убрало старый файл, Nullora повторяет применение правил по доступным файлам пузыря.
- Когда программу убирают из пузыря, Nullora пересчитывает правила для оставшихся программ и снимает заморозку с процессов, которые больше не входят в пузырь.

## 1.2.2

- Щит с орбитами на главной стал крупнее в обычном и компактном окне. Подпись и кнопки по-прежнему помещаются на экране без прокрутки.

## 1.2.1

- Служба восстанавливает правила по сохранённым путям до проверки связи. После входа в Windows значок запускается перед основным окном. Автозапуск значка можно отключить в общих настройках.
- При пропаже VPN ограничения в режиме пузырей действуют на выбранные программы. Режим закрытия приложений и их вспомогательных процессов теперь включается через удержание кнопки.
- Красная кнопка аварийного отключения показывает ход удержания. Кнопки в приложении и установщике откликаются на наведение и нажатие, а на основных действиях свет следует за указателем.
- Переключатели пузырей мягко меняют положение. Поиск реагирует на фокус, пункты меню появляются следом друг за другом, а галочка подтверждает копирование.
- На главной счётчик прокручивает цифры, когда меняется число пузырей. В установщике и мастере настройки анимированы галочки подтверждения.
- В приложении и установщике по умолчанию используется Inter. В разделе «Внешний вид» можно выбрать Golos Text, Onest или шрифт Windows.

## 1.1.1

- В компактной панели выделение плавно переходит к открытому разделу. Иконки приподнимаются при наведении.
- Быстрая проверка на главной показывает ход поиска туннеля и отмечает результат значком.
- Записи журнала плавно раскрывают подробности. В установщике и мастере настройки пройденные шаги отмечаются галочками.
- Обновлены библиотеки, которые читают настройки и сообщения приложения. В сборку вошли свежие исправления безопасности.

## 1.0.1

- Главная помещается в окно без прокрутки. «Весь ПК» и «Аварийное отключение» находятся внизу, рядом с быстрыми действиями. Список пузырей открывается отдельно.
- Кнопка «Проверить» на главной ищет VPN-туннель в Windows. Полная проверка запускается в своей вкладке и показывает, что требует внимания.
- Записи журнала раскрываются. Внутри видно, что произошло и как изменилось состояние защиты.
- В «О программе» появился анимированный знак Nullora. Обновлены карточки команды и блок ссылок на документы.
- Интерфейс и установщик используют Golos Text. В приложении также можно выбрать Onest или шрифт Windows. Установщик по умолчанию следует теме Windows и позволяет выбрать другую.

## 0.2.0

### Окно и первый запуск

- Добавлены общий эффект частиц для приложения и установщика, закреплённые разделы настроек и улучшенный перенос текста в компактном окне.
- В мастере настройки стало проще выбирать программы. Увеличены второстепенный текст и инструкции по восстановлению.
- На первом запуске приложение и установщик открываются на английском. В оформлении можно выбрать акцент и оттенок фона. В компактном окне подписи под щитом отделены от заголовка, а нижнее меню реагирует на наведение.
- В «О программе» появилась страница команды. В мини-окне можно держать перед собой статус и быстрые действия, а к предыдущему размеру вернуться из заголовка.
- В пузырях список программ прокручивается, длинные имена и пути читаются отдельно, а меню действий помещается в окно. Карточки участников занимают всю доступную ширину.
- Параметры внешнего вида можно сохранить в отдельный JSON и перенести на другой компьютер. Когда окно свёрнуто, уведомление Windows о проблеме открывает нужный раздел Nullora.

### Защита и данные
- Управление защитой доступно учётной записи, которой установщик предоставил доступ, и администраторам с нужными правами.
- В разделе «Безопасность» появились сведения о проверках, версия, SHA-256, подписи и очистка истории.
- Внешние проверки связи можно отключить. Уточнены формулировки о состоянии защиты и границах проверки.
- Проверка замечает изменение набора активных правил даже при прежнем количестве. При смене режима Nullora заменяет собственные правила одной операцией.
- Режим «Весь ПК» ограничивает прямые подключения программ и служб Windows. Для VPN настраиваются отдельные разрешённые подключения по адресу, порту и протоколу.
- На главной появилось аварийное отключение с подтверждением удержанием. Оно закрывает запущенные программы из пузырей перед снятием ограничений. На шаге восстановления в мастере можно потренироваться.
- «Весь ПК» и «Аварийное отключение» теперь доступны в начале главной страницы. При настройке «Весь ПК» можно посмотреть текущие TCP-подключения распознанных VPN-клиентов и выбрать нужное.
- Возле каждой программы в пузыре видно, применены ли для неё правила. «Проверка» подсказывает следующий шаг по текущему состоянию. В журнале появились поиск, фильтры и копирование выбранных записей, а в справке стало больше вопросов.
- В карточке пузыря можно раскрыть запущенные процессы и увидеть, для каких из них правила ещё не подтверждены. «Весь ПК» проверяет наличие туннеля и файлов VPN перед включением. После аварийного отключения можно увидеть закрытые программы и проверить системный VPN-туннель, даже если службу пришлось остановить.
- В журнале и разделе «Безопасность» можно собрать короткий или полный отчёт для поддержки. В «О программе» появилась ручная проверка стабильных выпусков. Она доступна в сборках с настроенным источником.

### Установка и материалы

- Установка проходит по шагам. Можно открыть лицензию и политику конфиденциальности, подтвердить согласие, выбрать ярлык и проверить параметры перед запуском. Во время установки щит и индикатор показывают ожидание, а сообщение о готовности появляется после завершения.
- Запуск значка вместе с Windows можно включить в установщике или в общих настройках Nullora.

- Установщик сохраняет настройки и журнал при обновлении. При удалении можно выбрать, оставлять ли их. Аварийное снятие правил оставляет защиту выключенной, пока вы не включите её снова.
- В сборку выпуска добавлены перечень компонентов, лицензии, исходники зависимостей и контрольные суммы.

Если вы переходите с 0.1.0, проверьте список программ в пузырях и учётную запись Windows, под которой открываете Nullora. Состояние этапов выпуска и испытаний приведено в отдельных документах. [Проверка загрузки](docs/RELEASE.md) · [Результаты испытаний](security/TEST_RESULTS.md).

## 0.1.0

Первая локальная сборка для Windows с мастером, выбранными группами программ, журналом и установщиком.

---

# Changes

## 1.3.1

- Official builds are distributed through GitHub Releases with SHA-256 checksums, matching source and license notices.
- Updated the installation, recovery and private security reporting instructions. The privacy policy explains how the project handles support requests.

## 1.3.0

- Nullora lists the apps it closed during a VPN outage. Once protection is back, you can reopen selected apps or all available apps.
- If an app stays open during emergency release, Nullora keeps the restrictions in place and offers a manual close or an administrator retry.
- Setup now lets you choose its animation level. Automatic is the default. Update review shows both versions and confirms that settings will be kept.
- Export selected bubbles, settings and appearance in one profile. Preview colors before saving. Manrope is now available.
- Diagnostics distinguish active tunnels from Windows proxy settings. INCY and v2RayTun appear in the known clients list.

## 1.2.3

- When an app update removes an old executable, Nullora retries the bubble rules with the files still available.
- Removing an app from a bubble refreshes the rules for the remaining apps and resumes processes that are no longer in scope.

## 1.2.2

- The shield and its orbits are larger on Home in regular and compact windows. The caption and actions remain visible without scrolling.

## 1.2.1

- The service restores rules for known app paths before checking connectivity. The notification-area icon starts before the main window after sign-in. You can turn off the icon's startup in General Settings.
- When the VPN drops in Bubbles mode, restrictions apply to selected apps. Closing apps and their helper processes on a disconnect now requires a hold to enable.
- The red Emergency release button shows hold progress. Buttons in the app and installer respond to hover and press, and a highlight follows the pointer on primary actions.
- Bubble switches settle into place. Search responds to focus, menu items appear in sequence and a checkmark confirms a successful copy.
- The counter on Home rolls when the bubble count changes. Checkboxes animate in the installer and first-run wizard.
- Inter is the default in the app and installer. Golos Text, Onest and the Windows font are available in Appearance.

## 1.1.1

- In the compact navigation bar, the highlight slides to the selected page. Icons lift on hover.
- The quick VPN check on Home animates its progress and shows a result icon.
- Journal entries smoothly reveal their details. Setup and the first-run wizard mark completed steps with checkmarks.
- Updated the libraries that read settings and app messages to include the latest security fixes.

## 1.0.1

- Home fits the window without scrolling. Whole PC and Emergency release sit next to the quick actions. The bubble list opens separately.
- Check on Home detects a VPN tunnel in Windows. The full check runs on its own page and shows what needs attention.
- Journal entries expand to explain the event and any change in protection status.
- About shows the animated Nullora mark. The team cards and document links have a new layout.
- The app and installer use Golos Text. Onest and the Windows font are available in the app. Setup follows the Windows theme by default and lets you choose another.

## 0.2.0

### Window and first launch

- Added the shared particle effect in the app and setup, fixed settings navigation and improved text wrapping in compact windows.
- Improved the app selection step. Enlarged secondary text and recovery instructions.
- The app and installer open in English on first launch. Appearance settings offer a custom accent and window tint. Compact windows keep the caption clear of the main heading and animate the bottom navigation on hover.
- Added team credits under About. The mini window keeps status and quick actions visible and restores the previous size from the title bar.
- The bubble app picker scrolls, long names and paths have separate lines, and the action menu fits inside the window. Contributor cards use the available width.
- Save appearance settings in a separate JSON file to use on another computer. When the window is hidden, a Windows notification about a problem opens the relevant page in Nullora.

### Protection and data
- Protection controls are available to the Windows account granted access by setup and suitably elevated administrators.
- Added network check information, version, SHA-256, signatures and history clearing under Safety.
- External connectivity checks can be turned off. Protection wording now reflects the scope of the evidence.
- The integrity check detects changes to the active rules even when their count stays the same. Nullora replaces its own rules in a single operation when switching protection modes.
- Whole PC mode restricts direct connections from Windows services and apps. The user can set specific VPN connections by address, port and protocol.
- Home offers emergency release with hold-to-confirm. It closes the running bubble apps before removing restrictions. The recovery step in the setup wizard includes a practice button.
- Whole PC and Emergency release are at the top of Home. Whole PC setup can show active TCP connections from recognized VPN clients so you can select the right one.
- Each app in a bubble shows whether rules apply to it. Check suggests a next step based on the current state. History adds search, filters and copying of matching entries, and Help covers more questions.
- Expand a bubble to see running processes and any rules that still need confirmation. Whole PC can check for the tunnel and VPN executables before enabling protection. After emergency release, you can review which apps closed and check for a system VPN tunnel even if the service had to stop.
- Build and preview short or full support reports in History or Safety. About can check for stable releases manually in builds with a configured release source.

### Setup and release materials

- Setup guides you through the license, consent, desktop shortcut and final confirmation. The shield and progress indicator animate while setup runs. The completion screen appears once the operation finishes.
- You can opt to show the Nullora icon when you sign in to Windows, in setup or under Settings → General.
- Setup preserves settings and history during an update. Removal lets you choose whether to keep them. Emergency release leaves protection off until you turn it on again.
- Release preparation includes a software component inventory, notices, dependency source and checksums.

When updating from 0.1.0, review the program list in your bubbles and the Windows account you use to open Nullora. The release guide and test record cover the remaining verification. [Verifying a download](docs/RELEASE.md) · [Test results](security/TEST_RESULTS.md).

## 0.1.0

First local Windows build with setup, selected app groups, event history and an installer.
