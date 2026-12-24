# Границы защиты Nullora

Nullora ограничивает незапланированные прямые подключения, когда совместимый VPN меняет состояние. В пузырях область защиты задаётся списком программ. В режиме «Весь ПК» ограничения распространяются на подключения Windows целиком и учитывают указанные пользователем серверы VPN. На текущий статус влияют состояние Windows и настройки VPN.

## Как применяется защита

```mermaid
flowchart LR
    U[Пользователь] --> C[Окно или CLI]
    C -->|Локальный канал с проверкой учётной записи| S[Служба Windows]
    S -->|План и транзакция| W[Правила WFP]
    A[Подключения выбранных программ] --> W
    V[VPN, маршруты и DNS Windows] --> S
    S -->|Отдельная диагностика| P[HTTPS-адрес]
    I[Установка и восстановление] -->|Права администратора| S
```

Для выбранных программ проверяются исходящие подключения и приём соединений IPv4 и IPv6. Установленные правила постоянны. Автоматический запуск службы восстанавливает политику, когда Windows уже может принять правила. Проверка условий активных фильтров и порядок загрузки Windows требуют разных свидетельств. Для режима «Весь ПК» действуют исключения для разрешённых серверов VPN, loopback и части служебного трафика. В пузыре поведение локальной сети определяется настройками.

В режиме пузырей известные VPN-клиенты, указанные исполняемые файлы VPN, системные процессы и сама Nullora остаются вне области защиты пузыря. Их загруженные пути также исключаются из сохранённого списка помощников до восстановления правил. Другие дочерние процессы добавляются после проверки имени, пути и времени запуска. Программы, которые меняют имя файла или запускают помощника через сторонний сервис, требуют отдельной проверки. В режиме «Весь ПК» исключения по-прежнему задаются указанными пользователем адресами, портами и протоколами VPN.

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
- Если вспомогательный процесс ещё отсутствует в области защиты, его подключение требует отдельной проверки. Для запросов общего DNS-клиента Windows требуется отдельная атрибуция к программе.
- Сервисы могут определять пользователя по аккаунту, содержимому соединений, данным браузера и другим признакам. Nullora не меняет эти сведения.
- Администратор компьютера, действия программ с его правами, повреждение операционной системы и изменение правил другим продуктом выходят за пределы того, что Nullora может предотвратить.
- Пауза и аварийное снятие правил дают Windows обрабатывать сеть обычным образом. Пользователь выбирает, когда восстановить защиту.

Проверка соединения через HTTPS, автотесты и тестовый режим нужны для разных задач. Прогон с независимым наблюдением за сетью важен для каждого сочетания Windows, VPN и программ, на которое вы рассчитываете. [Методика испытаний](TESTING.md) · [Известные ограничения](KNOWN_ISSUES.md).

## Как читать результаты

Найденный туннель означает, что Nullora видит подходящий адаптер. Строка о правилах отражает последнюю сверку действующего набора с ожидаемыми условиями. Результат HTTPS относится к соединению самой диагностики. Маршрут DNS и короткие переходные окна оцениваются отдельно. [Методика испытаний](TESTING.md).

В CLI локальной 1.4.0 команда `nlr status` отличает непроверенный набор и отсутствие фильтров от подтверждённых правил. Команда `nlr check` возвращает код 0 только при успешной проверке через реальный туннель. Неподтверждённая проверка и тестовый режим возвращают ненулевой код. Это результат запроса службы, а не проверка каждого приложения.

В CLI локальной 1.4.0 команда `nlr status` отличает непроверенный набор и отсутствие фильтров от подтверждённых правил. Команда `nlr check` возвращает код 0 только при успешной проверке через реальный туннель. Неподтверждённая проверка и тестовый режим возвращают ненулевой код. Это результат запроса службы, а не проверка каждого приложения.

---

# Nullora protection limits

Nullora restricts unintended direct connections when a compatible VPN changes state. Bubble protection follows the selected app list. Whole PC mode covers Windows connections and accounts for the VPN servers you specify. Current status depends on Windows and your VPN setup.

## How protection is applied

```mermaid
flowchart LR
    U[User] --> C[Window or CLI]
    C -->|Local channel with Windows account validation| S[Windows service]
    S -->|Plan and transaction| W[WFP rules]
    A[Selected program connections] --> W
    V[VPN, routes and Windows DNS] --> S
    S -->|Separate diagnostics| P[HTTPS endpoint]
    I[Setup and recovery] -->|Administrator rights| S
```

Windows checks outbound and inbound connections for selected programs on IPv4 and IPv6. Installed rules persist. The automatic service restores policy when Windows is ready to accept the rules. Rule readback and Windows boot timing require separate evidence. Whole PC mode has exceptions for configured VPN peers, loopback and selected control traffic. Local network access in a bubble follows its settings.

In bubble mode, known VPN clients, configured VPN executables, essential Windows processes and Nullora itself remain outside bubble protection. Their saved paths are excluded before the rules are restored. Other children are discovered after checking the name, executable path and creation time. Apps that rename executables or launch helpers through another service require separate coverage checks. Whole PC mode continues to use the VPN addresses, ports and protocols chosen by the user.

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
- A helper program outside the selected scope needs a separate check. Requests made by the shared Windows DNS resolver also need separate attribution to the originating program.
- Services can identify users through accounts, connection contents, browser information and other signals. Nullora does not alter those details.
- A computer administrator, programs acting with those rights, operating system damage or another product changing rules can act beyond what Nullora can prevent.
- Pause and emergency release let Windows handle traffic normally. You choose when to restore protection.

HTTPS probes, automated tests and test mode serve different purposes. Tests with independent network observation matter for each combination of Windows, VPN and apps that you rely on. [Testing methodology](TESTING.md) · [Known limitations](KNOWN_ISSUES.md).

## Reading the results

Finding a tunnel means Nullora sees a suitable adapter. The rules row reflects the latest comparison of active filters with their expected conditions. The HTTPS result describes the diagnostic connection. DNS routing and short transition windows are assessed separately. [Testing methodology](TESTING.md).

In the local 1.4.0 CLI, `nlr status` distinguishes unverified or empty filter sets from confirmed rules. `nlr check` exits with code 0 only for a successful check confirmed through a real tunnel. Unconfirmed checks and dry runs return a nonzero code. This is the service’s request, not a check of every application.

In the local 1.4.0 CLI, `nlr status` distinguishes unverified or empty filter sets from confirmed rules. `nlr check` exits with code 0 only for a successful check confirmed through a real tunnel. Unconfirmed checks and dry runs return a nonzero code. This is the service’s request, not a check of every application.
