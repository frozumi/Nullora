# Совместимость

Программа рассчитана на Windows 10 и 11 x64. Установщик и основное приложение требуют заранее установленной и зарегистрированной для текущего пользователя или всей системы среды Microsoft Edge WebView2 Runtime. Если запуск сообщает об отсутствии WebView2, наличие папки runtime ещё не подтверждает регистрацию. Для автономной установки среды используйте официальный бесплатный [Evergreen Standalone Installer (x64)](https://developer.microsoft.com/microsoft-edge/webview2/); Nullora не загружает и не устанавливает среду автоматически. Для установки самой Nullora необходимы права администратора. Доступность обновлений Windows зависит от редакции и поддержки Microsoft.

| Конфигурация | Статус |
| --- | --- |
| Happ/Xray в режиме системного туннеля | В 1.3.0 на одной Windows 11 измерили обрыв для IPv4 HTTPS: выбранное приложение потеряло доступ к двум адресам, контрольное сохранило его. Это не результат для других версий, IPv6, DNS, UDP или QUIC |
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

The program targets Windows 10 and 11 x64. Both setup and the app require Microsoft Edge WebView2 Runtime, installed and registered for the current Windows user or the machine before launch. If startup reports that WebView2 is missing, a runtime folder alone does not establish registration. Microsoft's free official [Evergreen Standalone Installer (x64)](https://developer.microsoft.com/microsoft-edge/webview2/) supports offline runtime installation; Nullora does not download or install the runtime automatically. Installing Nullora itself requires administrator rights. Windows update availability depends on the edition and Microsoft's support lifecycle.

| Configuration | Status |
| --- | --- |
| Happ/Xray in system tunnel mode | In 1.3.0 on one Windows 11 installation, the selected app lost IPv4 HTTPS access to two destinations during a drop; the control app retained access. This does not establish results for other releases, IPv6, DNS, UDP or QUIC |
| Whole PC mode | Requires a system tunnel and the exact TCP or UDP VPN connections. Rule planning and live interruption are tested separately |
| Clients based on sing-box or Xray with a separate tunnel | A tunnel may be recognized. Verify your individual configuration |
| WireGuard, OpenVPN and other clients | Behavior during a VPN drop is unconfirmed |
| Browser-only VPN or proxy | Use a compatible system tunnel mode |
| Multiple active VPNs or other network filters | Check the detected tunnel and repeat testing after changes |
| ARM64 and 32-bit Windows | Release builds target x64 |

After updating Windows, your VPN or a protected app, repeat [testing](TESTING.md). Consult the evidence in the [test report](../security/TEST_RESULTS.md).

## Checking your connection

Open Check after connecting your VPN. Compare the adapter displayed there with the one created by your VPN client. A proxy without a system tunnel may leave Nullora with no suitable adapter to display. If you have two VPNs, check each on its own first. To evaluate protection on disconnect, use a separate test with a test application. [Testing methodology](TESTING.md).
