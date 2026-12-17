# Границы защиты Nullora

Nullora ограничивает незапланированные прямые подключения, когда совместимый VPN меняет состояние. В пузырях область защиты задаётся списком программ. В режиме «Весь ПК» ограничения распространяются на подключения Windows целиком и учитывают указанные пользователем серверы VPN. На текущий статус влияют состояние Windows и настройки VPN.

## Что нужно проверить на вашей конфигурации

| Сценарий | Что проверить |
| --- | --- |
| Обрыв и возвращение VPN | Выбранная программа теряет прямой доступ. После подключения проверьте её связь и статус Nullora |
| Перезапуск окна, остановка или сбой службы | Отдельно проверяйте состояние правил и способность выбранной программы продолжить работу после восстановления |
| Перезагрузка Windows | Проверьте выбранное приложение до запуска VPN и после его подключения. Это отдельный сценарий приёмки |
| IPv4, IPv6, DNS, UDP и QUIC | Проверяйте отдельно. Результат HTTPS-пробы не подтверждает поведение каждого протокола |
| Обновление программы и появление помощников | Сверьте новый список программ. Защитите нужные процессы и вспомогательные программы |
| Ethernet и Wi-Fi, сон, смена маршрута или адреса VPN | Перепроверьте найденный туннель и ограничения после каждого изменения |
| Два VPN, прокси, другие фильтры | Проверьте, какой туннель выбран, и не изменяются ли правила или маршрут непредвиденно |
| Повреждение настроек, учётная запись без доступа | Проверьте сообщение в окне. Настройку и снятие правил выполняют уполномоченная учётная запись и администратор |
| Аварийное снятие правил и удаление | Проверьте восстановление доступа и состояние после перезагрузки |

## Где защита заканчивается

- Область защиты определяется режимом Nullora. Сетевой мост виртуальной машины и отдельные устройства проверяйте отдельно от подключений Windows.
- Сервисы могут определять пользователя по аккаунту, содержимому соединений, данным браузера и другим признакам. Nullora не меняет эти сведения.
- Администратор компьютера, действия программ с его правами, повреждение операционной системы и изменение правил другим продуктом выходят за пределы того, что Nullora может предотвратить.
- Пауза и аварийное снятие правил дают Windows обрабатывать сеть обычным образом. Пользователь выбирает, когда восстановить защиту.

Проверка соединения через HTTPS, автотесты и тестовый режим нужны для разных задач. Прогон с независимым наблюдением за сетью важен для каждого сочетания Windows, VPN и программ, на которое вы рассчитываете. [Методика испытаний](TESTING.md) · [Известные ограничения](KNOWN_ISSUES.md).

## Как читать результаты

Если «Проверка» нашла туннель, это означает, что Nullora видит подходящий сетевой адаптер. Строка о правилах сообщает, приняла ли Windows ограничения. Результат проверки через VPN относится к одному запросу Nullora. Сопоставьте эти сведения с тем, что делает выбранное приложение при смене подключения. [Методика испытаний](TESTING.md).

---

# Nullora protection limits

Nullora restricts unintended direct connections when a compatible VPN changes state. Bubble protection follows the selected app list. Whole PC mode covers Windows connections and accounts for the VPN servers you specify. Current status depends on Windows and your VPN setup.

## What to verify on your setup

| Scenario | What to check |
| --- | --- |
| VPN drop and recovery | The selected app loses direct access. After reconnecting, check the app and Nullora's status |
| Window restart or service stop or crash | Check the rules separately from whether the selected app can continue after recovery |
| Windows reboot | Check the selected app before the VPN starts and after it connects. Treat this as a separate acceptance scenario |
| IPv4, IPv6, DNS, UDP and QUIC | Check each separately. An HTTPS probe does not establish every protocol's behavior |
| App updates and new helpers | Review the new program list. Add the programs and helpers you need protected |
| Ethernet and Wi-Fi, sleep, route changes or VPN address changes | Recheck the detected tunnel and restrictions after each change |
| Two VPNs, proxies or other network filters | Check which tunnel was selected and whether the rules or route change unexpectedly |
| Damaged settings or an unauthorized account | Review what the window reports. Use the authorized account or an administrator to configure or release rules |
| Emergency release and uninstall | Verify access returns and check the state after reboot |

## Where protection ends

- Rules follow the selected protection scope. Test externally bridged virtual machines and separate devices independently of Windows connections.
- Services can identify users through accounts, connection contents, browser information and other signals. Nullora does not alter those details.
- A computer administrator, programs acting with those rights, operating system damage or another product changing rules can act beyond what Nullora can prevent.
- Pause and emergency release let Windows handle traffic normally. You choose when to restore protection.

HTTPS probes, automated tests and test mode serve different purposes. Tests with independent network observation matter for each combination of Windows, VPN and apps that you rely on. [Testing methodology](TESTING.md) · [Known limitations](KNOWN_ISSUES.md).

## Reading the results

If Check found a tunnel, Nullora sees a suitable network adapter. The rules row tells you whether Windows accepted the restrictions. The VPN check result is about one Nullora request. Compare those observations with what your selected application does when connectivity changes. [Testing methodology](TESTING.md).
