# Политика конфиденциальности Nullora

Редакция для Nullora 2.0.0 Beta от 25 декабря 2026 г.

В «Безопасности» можно посмотреть адрес последней проверки и управлять локальным журналом. Для выбора адресов и отключения запросов откройте «Настройки», затем «Подключение». Сведения о том, что может увидеть получатель запроса, приведены ниже.

## Что меняет бета 2.0

«Подключения» читает текст из буфера обмена только после нажатия «Импорт». Черновик хранится в памяти в зашифрованном виде. Через две минуты подтвердить его уже нельзя; просмотр не создаёт файл каталога. Подтверждённые профили хранятся локально, в отдельном хранилище под защитой Windows DPAPI текущего пользователя. В интерфейс возвращаются только метаданные, а не адреса серверов, токены подписок или ключи. Это не защищает данные от программ, уже получивших доступ от имени того же пользователя. Удаление записи из каталога не гарантирует стирания старых копий или резервных архивов.

Локальная проверка поддерживаемого VLESS-профиля собирает конфигурацию в памяти. Ссылки подписок не загружаются, VPN-движок не запускается, маршруты и правила не меняются. Локальный советник не обращается к внешнему ИИ. Включённая пользователем очистка истории относится к журналу службы и его предыдущему файлу, а не ко всем журналам Windows или внешним копиям. Если очистка не завершилась, в интерфейсе остаётся статус ожидания. При переходе со старой версии автоматическое удаление по возрасту выключено.

## Какие данные получает проект

У Nullora нет учётных записей, собственной телеметрии, аналитики или автоматической загрузки обновлений. Приложение не отправляет автору конфигурацию, список программ или журнал. Если вы сами пишете в поддержку или отправляете отчёт об ошибке, получатели получают содержимое вашего обращения. Их роль и порядок обработки зависят от того, какие данные переданы, кто их получил и для какой цели. Для ЕС определение контролёра содержится в статье 4(7) GDPR. [Официальный текст GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj).

## Что происходит в сети

Центр обновлений обращается к метаданным официальных выпусков GitHub только по ручной команде «Проверить обновления». GitHub получает обычные данные HTTPS-запроса, включая видимый ему IP-адрес и время запроса. Для проверки не передаются установленная версия, настройки, список программ и история. Nullora показывает сведения о выпуске; открыть официальную страницу можно отдельно по желанию. Приложение не скачивает и не запускает установщик. [Конфиденциальность на GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Typography Lab загружает дополнительный шрифт только после отдельного явного действия. Показ каталога, предпросмотр уже доступных шрифтов, импорт настроек и запуск программы не вызывают загрузку из сети. Запрос на получение выбранного файла отправляется на `raw.githubusercontent.com` по фиксированному HTTPS-адресу конкретной ревизии Google Fonts. GitHub видит обычные сетевые сведения, включая видимый IP-адрес, время и путь файла. Настройки, список программ, содержимое предпросмотра, журнал и личные файлы в запрос не включаются. Размер и SHA-256 файла проверяются до использования. Шрифт хранится в локальном кэше приложения, не устанавливается в Windows. Автоматические перенаправления, cookies и аутентификация отключены. Это отдельное ручное действие, а не проверка VPN или маршрута. [Сведения о шрифтах](docs/FONTS.md).

При одной проверке доступности Nullora может параллельно отправить HTTPS-запросы к нескольким включённым адресам. В результате отображается первый успешный ответ, если он получен; другие уже начатые запросы при этом могут завершиться позже. В комплект входят адреса Cloudflare, AWS и ipify. Можно оставить их, указать свои публичные HTTPS-адреса без параметров запроса или отключить проверку. Каждому сервису, с которым установлено соединение, могут быть видны IP-адрес, с которого пришёл запрос, время, путь запроса и название клиента проверки. Диагностика читает код ответа и сведения о соединении. Cookies, автоматическая аутентификация и HTTP-перенаправления отключены.

Встроенные публичные адреса в обычном фоновом режиме проверяются с интервалом от 30 секунд. Ручная проверка, запуск и изменения сетевого состояния могут вызвать дополнительные проверки. Интервал зависит от настроек. Указанные вами сайты могут отличаться по правилам обработки запросов. [Cloudflare](https://www.cloudflare.com/privacypolicy/) · [AWS](https://aws.amazon.com/privacy/) · [ipify](https://www.ipify.org/).

Имя обрабатывает DNS Windows или резолвер VPN. Nullora проверяет маршрут выбранного адреса до пробы и сверяет адреса фактического HTTPS-соединения после ответа. Маршрут DNS и резкая смена сети требуют отдельной проверки. [Куда идут данные](docs/DATA_FLOW.md).

Чтобы остановить проверки Nullora, откройте «Настройки», затем «Подключение» и выключите «Внешние проверки связи». Приложение продолжит показывать локальные сведения и применение правил. Результат проверки доступности через VPN будет отсутствовать. Тестовый режим тоже может обращаться к указанным адресам, пока проверки включены.

## Диагностика Microsoft

Окно приложения и установщик используют Microsoft Edge WebView2 Runtime. WebView2 и Windows могут самостоятельно обращаться к службам Microsoft для диагностики, обновления среды и проверки репутации. SmartScreen может оценивать скачанный установщик, включая сведения о файле и его цифровой подписи. Управление дополнительной диагностикой находится в настройках конфиденциальности Windows. Microsoft описывает необходимые диагностические данные отдельно. [WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/data-privacy) · [SmartScreen](https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen) · [Заявление Microsoft о конфиденциальности](https://www.microsoft.com/en-us/privacy/privacystatement).

## Локальные сведения и удаление

| Сведения | Для чего используются | Как управлять |
| --- | --- | --- |
| Выбранные программы, их пути и настройки подключения | Работа защиты и повторное открытие настроек | Изменить в приложении или удалить при удалении Nullora |
| История событий, время, имена программ или адаптеров и сведения об ошибках | Разбор состояния защиты | Просмотреть или очистить в разделе «Безопасность» |
| Язык, тема, масштаб и другие настройки окна | Сохранение оформления для вашего профиля Windows | Сбросить в настройках приложения |
| Данные тестового запуска | Отдельная проверка приложения | Хранятся отдельно в профиле пользователя |

Установщик даёт управлять службой учётной записи, которой предоставили доступ при установке, и администраторам с нужными правами. Папка службы с настройками и журналом доступна этой учётной записи для чтения, системным службам и администраторам для обслуживания. Окно показывает до 500 последних событий. На диске журнал хранится в текущем и одном предыдущем файле. Как только текущий файл превышает 4 МиБ, программа пытается заменить им предыдущий. Срок хранения зависит от количества и размера событий. Обычное удаление сохраняет настройки защиты и журнал. Чтобы убрать их, отметьте «Удалить настройки защиты и журнал» в мастере удаления.

Чтобы убрать данные окна и мастера из своего профиля Windows, закройте Nullora и мастер удаления. Откройте `%LOCALAPPDATA%` в Проводнике и удалите папки `org.nullora.desktop` и `org.nullora.setup`, если они есть. Экспортированные копии удаляются там, где вы их сохранили.

Чтобы удалить только загруженные дополнительные шрифты, сначала верните Typography Lab в исходное состояние и закройте Nullora. В папке локальных данных приложения `%LOCALAPPDATA%\org.nullora.desktop` можно удалить только `font-cache-v1`, если она существует. Это не удаляет встроенные шрифты и не меняет правила защиты.

Экспортированная конфигурация может содержать пути выбранных приложений. Если вы хотите перенести её на другой компьютер, храните файл в удобном вам месте и перед импортом сверяйте список программ. Для обращения в поддержку начните с обезличенного описания. [Что приложить к обращению](SUPPORT.md).

## Обращения и отправка журналов

Короткий и полный отчёты собираются на вашем компьютере. Оба используют общие описания событий без IP-адресов, путей и названий программ. Вы можете просмотреть их и решить, стоит ли копировать текст. Если вместо отчёта прикладываете полный журнал, проверьте его содержимое отдельно.

Перед отправкой просмотрите файлы. Уберите имена пользователей, полные пути, названия частных сетей, IP-адреса, токены и ссылки с ключами. Для обычного вопроса начните с версии программы и описания наблюдаемого результата. Журнал и снимки прикладываются добровольно и не отправляются из интерфейса автоматически. Публичный Issues виден другим участникам. Сообщения о возможной уязвимости отправляйте приватно через канал из [SECURITY.md](SECURITY.md). Платформа обращения обрабатывает данные по своим правилам. [Заявление GitHub о конфиденциальности](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

За обработку обращений со стороны Nullora отвечает сопровождающий проекта Veyl Github. Связаться с ним по вопросам конфиденциальности можно через [приватный контакт поддержки](SUPPORT.md#приватный-контакт). Команда использует сообщения и добровольно переданные материалы для ответа, диагностики ошибок и проверки уязвимостей.

Доступ к приватному обращению есть у сопровождающих, которые разбирают его, и у оператора выбранной площадки. Текст и вложения в публичных Issues могут видеть все посетители репозитория. GitHub обрабатывает данные на своей площадке по собственной политике. Перед публикацией исправления команда по возможности использует обезличенный пример.

Команда хранит свои рабочие копии до завершения разбора и ответа. При закрытии обращения удаляет данные, которые больше не нужны. Сведения, необходимые для согласованного раскрытия, выполнения требований закона или защиты прав, сохраняются на время соответствующей процедуры. У GitHub свои сроки и средства удаления. Чтобы запросить доступ к данным, исправление или удаление, свяжитесь с командой приватно и укажите номер или дату обращения. Команда разберёт запрос в пределах материалов, которыми управляет.

Если на обработку обращений распространяется GDPR, команда опирается на законный интерес в ответах пользователям и исправлении ошибок и уязвимостей при соблюдении условий статьи 6(1)(f). В предусмотренных GDPR случаях вы можете запросить доступ, исправление, удаление, ограничение или перенос данных, возразить против обработки и обратиться в надзорный орган. Если в отдельном случае обработка основана на согласии, его можно отозвать. [GDPR, статьи 6, 13 и 15–22](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)

---

# Nullora privacy policy

Revision dated December 25, 2026, for Nullora 2.0.0 Beta.

Open Safety to see the last check address and manage local history. For probe addresses or to disable the requests, open Settings and choose Connection. The sections below explain what a receiving service can see.

## What changes in the 2.0 beta

Connections reads text from the clipboard only when you choose Import. An unconfirmed draft is held in encrypted form in memory. It cannot be committed after two minutes; previewing does not create a catalog file. Confirmed profiles are stored locally in a dedicated vault protected with Windows DPAPI for the current user. The interface receives metadata, not server endpoints, subscription tokens or keys. This is not protection from programs already operating as the same Windows user. Removing a profile is not secure erasure of old copies or backups.

Running a local format check on a supported VLESS profile prepares a configuration only in memory. No subscription is fetched, no VPN engine is started and no routes or rules are changed. The local adviser does not call an external AI. Opt-in age-based cleanup covers the service journal and its rotated file, not all Windows logs or external copies. Incomplete cleanup stays visibly pending. Migration from older versions does not enable age-based deletion.

## Data received by the project

Nullora has no accounts, its own telemetry or analytics, or automatic update downloads. It does not send its author your configuration, program list or event history. If you choose to contact support or submit a report, the recipients receive the content of that message. Their roles and handling depend on which data was given to whom and for what purpose. GDPR article 4(7) defines the term controller in the EU. [Official GDPR text](https://eur-lex.europa.eu/eli/reg/2016/679/oj).

## Network activity

The Update Center contacts only the official GitHub release metadata endpoint when you manually select Check for updates. GitHub receives ordinary HTTPS request information, such as the visible source IP and request time. The check does not send the installed version, settings, program lists or history. Nullora shows release metadata and you open the official release page separately if desired; the app does not download or run an installer. [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Typography Lab downloads an additional font only after a separate explicit action. Opening the catalog, previewing available fonts, importing settings or starting the app does not download fonts. The selected file is requested from `raw.githubusercontent.com` using a fixed HTTPS URL for a pinned Google Fonts revision. GitHub sees ordinary request information, such as the visible source IP, time and file path. Settings, program lists, specimen text, history and personal files are not included. Expected size and SHA-256 are checked before use. The font stays in the application-local cache, without installing it in Windows. Automatic redirects, cookies and authentication are disabled. This is a separate manual action, not VPN or route verification. [Font details](docs/FONTS.md).

A single connectivity check can send HTTPS requests to several enabled addresses in parallel. The result shows the first successful response, if any; requests already in progress may finish later. It includes addresses operated by Cloudflare, AWS and ipify. You can keep them, enter your own public HTTPS addresses without query strings, or turn the checks off. Each service contacted may see the source IP of the request, its time, its requested path and the check client's name. Diagnostics reads the status code and connection information. Cookies, automatic authentication and HTTP redirects are disabled.

The included public addresses are normally checked at intervals of at least 30 seconds in the background. Manual checks, startup and network changes may trigger additional checks. Timing depends on your settings. Other addresses you configure have their own data handling terms. [Cloudflare](https://www.cloudflare.com/privacypolicy/) · [AWS](https://aws.amazon.com/privacy/) · [ipify](https://www.ipify.org/).

Windows or the VPN resolver handles the name. Nullora checks the route to the selected address before sending the probe and verifies the addresses of the actual HTTPS connection after the response. DNS routing and abrupt network changes require separate testing. [Where data goes](docs/DATA_FLOW.md).

To stop Nullora's probes, select Settings, Connection, then turn off External connectivity checks. The application continues showing local information and the state of applied rules. Reachability through the VPN will be unverified. Test mode can also contact configured addresses while checks are enabled.

## Microsoft diagnostics

The application window and setup use the Microsoft Edge WebView2 Runtime. WebView2 and Windows may independently contact Microsoft services for diagnostics, runtime updates and reputation checks. SmartScreen may assess a downloaded installer, including information about the file and its signature. Optional diagnostics are controlled in Windows privacy settings. Microsoft documents required diagnostics separately. [WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/data-privacy) · [SmartScreen](https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen) · [Microsoft Privacy Statement](https://www.microsoft.com/en-us/privacy/privacystatement).

## Local information and deletion

| Information | Purpose | Controls |
| --- | --- | --- |
| Selected apps, their paths and connection settings | Applying protection and opening settings again | Change them in the app or delete them during uninstall |
| Event history, timestamps, app or adapter names and error information | Understanding protection status | View or clear history under Safety |
| Language, theme, zoom and other window settings | Saving appearance in your Windows profile | Reset them in the app settings |
| Test mode data | Running a separate evaluation | Stored separately in your user profile |

The Windows account granted access during installation and suitably elevated administrators can control the service. That account can read the service's local settings and history. Windows system services and administrators have maintenance access. The window shows up to 500 recent events. The journal keeps a current and a previous file on disk. When the current file exceeds 4 MiB, the program tries to move it in place of the previous file. Retention depends on the number and size of events. Ordinary removal keeps protection settings and history. Select Remove protection settings and history in the removal wizard to erase them.

To clear data left by the window and wizard from your Windows profile, close Nullora and its removal wizard. Open `%LOCALAPPDATA%` in File Explorer and delete `org.nullora.desktop` and `org.nullora.setup` if present. Delete exported copies from the locations where you saved them.

To remove only downloaded optional fonts, first reset Typography Lab and close Nullora. In the app-local data directory `%LOCALAPPDATA%\org.nullora.desktop`, remove only `font-cache-v1` if it is present. This does not remove bundled fonts or change protection rules.

An exported configuration can include paths to selected apps. Keep it where you choose and review the app list before importing it on another computer. For support, start with a redacted description. [What to include in a report](SUPPORT.md).

## Support and voluntary sharing

Nullora creates both reports on your computer. Each uses general event descriptions without IP addresses, file paths or program names. Preview the text and decide whether to copy it. If you attach raw history, review its contents separately.

Review files before sharing them. Remove usernames, full paths, private network names, IP addresses, tokens and links containing access keys. For ordinary questions, start with the Nullora version and a description of what happened. Sharing logs and screenshots is optional, and the interface does not send them automatically. Public Issues can be read by others. Send suspected vulnerabilities privately through the route in [SECURITY.md](SECURITY.md). The platform hosting your message follows its own terms. [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Veyl Github, the project maintainer, is responsible for how Nullora handles support requests. For privacy questions, [request a private contact](SUPPORT.md#private-contact). The team uses messages and voluntarily shared materials to reply to you, diagnose bugs and review vulnerabilities.

The maintainers handling a private report and the hosting provider can access it. Anyone visiting the repository may see public Issues and their attachments. GitHub applies its own privacy policy to data held on its platform. Where possible, the team uses a redacted example when publishing a fix.

The team keeps working copies while reviewing and answering a report. When the request closes, it deletes material it no longer needs. Information needed for coordinated disclosure, a legal obligation or the protection of rights is kept for the duration of that process. GitHub has its own retention and deletion options. For access, correction or deletion, contact the team privately with the issue number or date. The team handles requests for material it controls.

Where the GDPR applies to support requests, the team relies on its legitimate interest in responding to users and resolving bugs and vulnerabilities, subject to the conditions of Article 6(1)(f). Subject to the GDPR's conditions, you may request access, correction, erasure, restriction or portability, object to processing and complain to a supervisory authority. Where processing relies on consent in a particular case, you can withdraw it. [GDPR Articles 6, 13 and 15–22](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/)
