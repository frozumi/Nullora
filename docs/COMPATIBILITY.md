# Совместимость

Программа рассчитана на Windows 10 и 11 x64. Для окна нужен Microsoft Edge WebView2 Runtime, а для установки нужны права администратора. Доступность обновлений Windows зависит от редакции и поддержки Microsoft.

| Конфигурация | Статус |
| --- | --- |
| Happ/Xray в режиме системного туннеля | Основной сценарий проекта. Статус проверки обрыва указан в отчёте испытаний |
| Режим «Весь ПК» | Нужен системный туннель и точные параметры соединений VPN по TCP или UDP. План правил проверяется отдельно от реального обрыва |
| Клиенты на базе sing-box или Xray с отдельным туннелем | Туннель может быть распознан. Требуется проверка на своей конфигурации |
| WireGuard, OpenVPN и другие клиенты | Совместимость при обрыве не подтверждена |
| VPN только в браузере или прокси | Не заменяет системный туннель. Выберите совместимый режим VPN |
| Несколько активных VPN или сторонних фильтров | Проверьте, какой туннель определён, и повторите испытания после изменения конфигурации |
| ARM64 и 32-битная Windows | Готовая сборка выпускается для x64 |

После обновления Windows, VPN или защищаемой программы повторите [проверки](TESTING.md). Обратите внимание на источники данных в [отчёте испытаний](../security/TEST_RESULTS.md).

## Как проверить своё подключение

Откройте «Проверку» после включения VPN. Сравните показанный сетевой адаптер с тем, который создал ваш клиент. Если используется прокси без системного туннеля, Nullora может показать, что подходящий адаптер не найден. При двух VPN проверьте каждый сначала по отдельности. Для оценки защиты при обрыве проведите отдельный опыт на тестовой программе. [Методика испытаний](TESTING.md).

---

# Compatibility

The program targets Windows 10 and 11 x64. The window needs Microsoft Edge WebView2 Runtime and setup needs administrator rights. Windows update availability depends on the edition and Microsoft's support lifecycle.

| Configuration | Status |
| --- | --- |
| Happ/Xray in system tunnel mode | The project's primary scenario. See test results for the current status of live interruption testing |
| Whole PC mode | Requires a system tunnel and the exact TCP or UDP VPN connections. Rule planning and live interruption are tested separately |
| Clients based on sing-box or Xray with a separate tunnel | A tunnel may be recognized. Verify your individual configuration |
| WireGuard, OpenVPN and other clients | Behavior during a VPN drop is unconfirmed |
| Browser-only VPN or proxy | Use a compatible system tunnel mode |
| Multiple active VPNs or other network filters | Check the detected tunnel and repeat testing after changes |
| ARM64 and 32-bit Windows | Release builds target x64 |

After updating Windows, your VPN or a protected app, repeat [testing](TESTING.md). Consult the evidence in the [test report](../security/TEST_RESULTS.md).

## Checking your connection

Open Check after connecting your VPN. Compare the adapter displayed there with the one created by your VPN client. A proxy without a system tunnel may leave Nullora with no suitable adapter to display. If you have two VPNs, check each on its own first. To evaluate protection on disconnect, use a separate test with a test application. [Testing methodology](TESTING.md).
