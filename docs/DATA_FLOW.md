# Куда идут данные Nullora

Эта карта поможет понять, где появляется информация после действия в окне. Настройки и история остаются на вашем компьютере. Служба проверяет доступность через отдельные HTTPS-запросы.

| Действие | Где остаются или появляются сведения |
| --- | --- |
| Выбрать приложения или изменить настройки | На этом компьютере. Настройки управляются из окна Nullora и используются, чтобы применять выбранные ограничения |
| Запустить проверку связи | Служба может одновременно обратиться к нескольким включённым адресам. Настроенный в Windows DNS-сервис может получить запросы имён. Один показанный результат не означает, что запрос получил только один сервис |
| Проверить обновления | Окно вручную запрашивает метаданные последнего стабильного выпуска закреплённого `frozumi/Nullora` через `api.github.com`; по умолчанию не запускает запросы или загрузки самостоятельно |
| Загрузить дополнительный шрифт | Только после отдельного явного действия в Typography Lab. Запрашивается заранее определённый файл, не данные настроек или образца текста |
| Посмотреть историю | Данные журнала открываются на этом компьютере учётной записи с доступом к Nullora |
| Экспортировать конфигурацию или скопировать диагностику | Файл либо буфер обмена остаётся у вас. Вы сами выбираете, передавать ли его дальше |
| Установить или запустить программу | Установщик использует локальный комплект. Windows и WebView2 могут обращаться к службам Microsoft по собственным настройкам |

| Запрос | Когда и какие сведения видит получатель |
| --- | --- |
| `www.cloudflare.com/cdn-cgi/trace`, `checkip.amazonaws.com`, `api.ipify.org` и публичный адрес пользователя | Если включена диагностика и виден туннель. HTTPS GET, видимый источнику IP, время, путь и идентификатор клиента `Nullora-check/1`. Nullora читает код ответа и сведения о соединении |
| DNS для имени проверочного сервера | До выбора IP для HTTPS. Маршрут и хранение определяют настройки Windows, VPN и DNS-провайдер |
| `api.github.com` | При ручной проверке обновлений. HTTPS GET с именем репозитория и обычными заголовками GitHub API. Открытие страницы скачивания запускается отдельно в браузере |
| `raw.githubusercontent.com` | При явной загрузке одного дополнительного шрифта. HTTPS GET фиксированного файла Google Fonts, видимый источнику IP, время и путь. Нет автоматической загрузки или передачи списка программ; шрифт проверяется по размеру и SHA-256 |

Диагностика использует публичные адреса без параметров запроса. Она отключает HTTP-прокси, переадресации, cookies и автоматическую аутентификацию. Проверка маршрута сравнивает выбранный адрес со сведениями об открытом соединении. При несовпадении программа сообщает, что маршрут не подтверждён. Для DNS и резкой смены маршрута нужны отдельные испытания. Сроки хранения у получателей определяют их политики.

Чтобы сократить внешние запросы Nullora, выключите «Внешние проверки связи» в разделе «Подключение». Журнал можно очистить в разделе «Безопасность». Экспортированные копии удаляются там, где вы их сохранили. Подробнее в [политике конфиденциальности](../PRIVACY.md).

## Пример. Вы открыли «Проверку»

При включённых внешних проверках Nullora может отправить HTTPS-запрос на настроенный адрес. При выключенных проверках остаются локальные сведения о туннеле и правилах. Если вам нужен только журнал, его можно открыть и очистить из раздела «Безопасность». Внешних запросов для просмотра истории Nullora не требуется. [Политика конфиденциальности](../PRIVACY.md).

---

# Where Nullora information goes

Use this page to see where information appears after an action in the window. Settings and history stay on your computer. The service uses separate HTTPS requests to check connectivity.

| Action | Where the information stays or goes |
| --- | --- |
| Select apps or change settings | On this computer. The Nullora window manages the settings used for your chosen restrictions |
| Run a connectivity check | The service can contact multiple enabled addresses in parallel. The Windows DNS resolver may receive name lookups. A single displayed result does not mean only one service received a request |
| Check for updates | The app requests the latest stable release metadata for pinned `frozumi/Nullora` from `api.github.com` only when you select this action; it does not fetch or install updates automatically |
| Download an additional font | Only after a separate explicit action in Typography Lab. Requests a predefined font file, not settings or specimen text |
| View history | The log opens on this computer for the account with access to Nullora |
| Export configuration or copy diagnostics | The file or clipboard stays under your control. You decide whether to share it |
| Install or launch the program | Setup uses the local bundle. Windows and WebView2 may contact Microsoft services according to their settings |

| Request | When it occurs and what the recipient sees |
| --- | --- |
| `www.cloudflare.com/cdn-cgi/trace`, `checkip.amazonaws.com`, `api.ipify.org`, or a custom public address | When diagnostics are enabled and a tunnel is detected. HTTPS GET, the visible source IP, time, path and `Nullora-check/1` client identifier. Nullora reads the status code and connection information |
| DNS for a probe server name | Before selecting the HTTPS peer. Windows, the VPN and the DNS provider determine routing and retention |
| `api.github.com` | When you manually check for updates. HTTPS GET with the repository name and ordinary GitHub API headers. Opening the download in a browser is a separate action |
| `raw.githubusercontent.com` | When explicitly downloading one additional font. HTTPS GET for a pinned Google Fonts file, visible source IP, time and path. No automatic download or program-list upload; size and SHA-256 are checked |

Diagnostics uses public addresses without query strings. It disables HTTP proxies, redirects, cookies and automatic authentication. Route verification compares the selected peer with information about the established connection. A mismatch leaves the route unconfirmed. DNS and abrupt route changes require separate testing. Recipients determine retention under their own policies.

To reduce external requests from Nullora, turn off External connectivity checks under Connection. Clear the log under Safety. Remove exported copies wherever you saved them. See the [privacy policy](../PRIVACY.md) for details.

## Example. You opened Check

With external checks enabled, Nullora can send an HTTPS request to a configured address. With external checks off, local tunnel and rules information remains available. To inspect or clear history, go to Safety. Nullora needs no external request to open the local journal. [Privacy policy](../PRIVACY.md).

## Инспектор процессов / Process Inspector

При ручном обновлении инспектор читает уже собранный статус через локальный канал службы. Дополнительного обхода процессов, проверки файлов или запроса в сеть нет. Полный путь и PID раскрываются отдельно на компьютере. Сводка для буфера обмена содержит только состояния и счётчики выбранного пузыря, без имён и идентификаторов.

An explicit inspector refresh reads existing service status over local IPC. It does not initiate a new process or disk scan, send a network request or change policy. Local row details may reveal a path and PID. The preview copied to the clipboard contains counts and states only, scoped to the selected bubble. [Guide](PROCESS_INSPECTOR.md).
