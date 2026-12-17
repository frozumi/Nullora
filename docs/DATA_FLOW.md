# Куда идут данные Nullora

Эта карта поможет понять, где появляется информация после действия в окне. Настройки и история остаются на вашем компьютере. За проверку подключения отвечает отдельный запрос к выбранному адресу.

| Действие | Где остаются или появляются сведения |
| --- | --- |
| Выбрать приложения или изменить настройки | На этом компьютере. Настройки управляются из окна Nullora и используются, чтобы применять выбранные ограничения |
| Запустить проверку связи | Встроенный или выбранный вами HTTPS-адрес получает запрос. Настроенный в Windows DNS-сервис может получить запрос имени |
| Посмотреть историю | Данные журнала открываются на этом компьютере учётной записи с доступом к Nullora |
| Экспортировать конфигурацию или скопировать диагностику | Файл либо буфер обмена остаётся у вас. Вы сами выбираете, передавать ли его дальше |
| Установить или запустить программу | Windows и WebView2 могут обращаться к службам Microsoft по собственным настройкам |

Чтобы сократить внешние запросы Nullora, выключите «Внешние проверки связи» в разделе «Подключение». Журнал можно очистить в разделе «Безопасность». Экспортированные копии удаляются там, где вы их сохранили. Подробнее в [политике конфиденциальности](../PRIVACY.md).

## Пример. Вы открыли «Проверку»

При включённых внешних проверках Nullora может отправить HTTPS-запрос на настроенный адрес. При выключенных проверках остаются локальные сведения о туннеле и правилах. Если вам нужен только журнал, его можно открыть и очистить из раздела «Безопасность». Внешних запросов для просмотра истории Nullora не требуется. [Политика конфиденциальности](../PRIVACY.md).

---

# Where Nullora information goes

Use this page to see where information appears after an action in the window. Settings and history stay on your computer. A separate request checks connectivity to the configured address.

| Action | Where the information stays or goes |
| --- | --- |
| Select apps or change settings | On this computer. The Nullora window manages the settings used for your chosen restrictions |
| Run a connectivity check | The included or configured HTTPS address receives a request. The Windows DNS resolver may receive a lookup |
| View history | The log opens on this computer for the account with access to Nullora |
| Export configuration or copy diagnostics | The file or clipboard stays under your control. You decide whether to share it |
| Install or launch the program | Windows and WebView2 may contact Microsoft services according to their settings |

To reduce external requests from Nullora, turn off External connectivity checks under Connection. Clear the log under Safety. Remove exported copies wherever you saved them. See the [privacy policy](../PRIVACY.md) for details.

## Example. You opened Check

With external checks enabled, Nullora can send an HTTPS request to a configured address. With external checks off, local tunnel and rules information remains available. To inspect or clear history, go to Safety. Nullora needs no external request to open the local journal. [Privacy policy](../PRIVACY.md).
