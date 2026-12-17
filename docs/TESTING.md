# Проверки перед выпуском

Автотесты проверяют обработку настроек, состояния защиты, права управления и операции установщика на тестовых данных. Штатный запуск окна Windows проверяется отдельно. Ни проверка интерфейса, ни тестовый режим не заменяют измерение работы сетевых ограничений.

## Приёмка на чистой Windows

Проверьте внешний вид отдельно от сети. В компактном и обычном окне убедитесь, что кнопки и описания помещаются, список приложений читается и текущий раздел настроек виден при прокрутке. Проверьте два языка и переключение темы.

Подготовьте отдельную Windows x64 с WebView2, выбранным VPN и одной тестовой программой без данных аккаунтов. Сохраните копию исходной конфигурации и проверьте доступность [аварийного снятия правил](RECOVERY.md). На время эксперимента управлять тестовой машиной удобнее напрямую, чтобы потеря сети не отрезала доступ.

1. Сверьте SHA-256 установщика с выпуском на GitHub. Установите Nullora и проверьте версию в окне. Подтвердите, что авторизованный пользователь может управлять приложением, а другая обычная учётная запись не может менять правила или получить журнал.
2. Пройдите настройку, выберите тестовое приложение и проверьте успешный запуск службы. Используйте безопасный тестовый запрос к своему контрольному адресу. Зафиксируйте, что показывает Nullora и что видит независимый контрольный адрес.
3. На отдельной машине отработайте сценарии из [модели угроз](THREAT_MODEL.md). Проверьте потерю и возврат VPN, перезапуск, перезагрузку, смену сети и пробуждение. Наблюдайте отдельно IPv4, IPv6, DNS, UDP и QUIC по поддерживаемым протоколам конфигурации.
4. Отключите внешние проверки. Подтвердите, что Nullora больше не отправляет проб, а сочетание статуса правил и текста говорит, какие сведения известны.
5. Проверьте аварийное снятие и обновление с сохранением настроек. При удалении проверьте отдельно сохранение и очистку настроек защиты и журнала. Для полной очистки удалите данные окна и мастера по [инструкции](../PRIVACY.md#локальные-сведения-и-удаление) и проверьте после повторной установки, что старые параметры окна и история исчезли. Повторите проверку сети после перезагрузки.

В результаты записывайте версии Windows, VPN и Nullora, точный сценарий, ожидаемый результат и фактическое наблюдение. Разделяйте выполненные проверки и ещё открытые сценарии. Не публикуйте IP-адреса, имена пользователей и журналы отдельных машин. [Результаты испытаний](../security/TEST_RESULTS.md).

Для режима «Весь ПК» проверьте контрольное соединение из программы, которую не добавляли в пузырь. Пока VPN подключён, запрос должен идти через туннель. При обрыве проверьте отдельно, что прямые IPv4, IPv6 и DNS-запросы блокируются, а VPN может подключиться к серверу из списка. Проверьте режим после замены сервера и повторите аварийное снятие правил.

## Как записать результат

Для каждого случая отдельно укажите проверяемую версию, исходное состояние и действие. Например, после выключения VPN запишите статус в окне и результат контрольного соединения, затем запишите оба результата после восстановления. Если вы проверили только интерфейс, отметьте это в строке сценария. Для спорного результата сохраните обезличенный журнал и повторите тест в той же конфигурации.

---

# Pre-release testing

Automated tests cover settings handling, protection states, authorization and installer operations on test data. Starting the real Windows window is checked separately. Interface tests and test mode cannot establish how rules behave on the network.

## Acceptance testing on clean Windows

Check visual behavior separately from networking. In the compact and normal windows, confirm that buttons and descriptions fit, the app list is readable and the current Settings section stays visible during scrolling. Check both languages and theme switching.

Prepare a separate Windows x64 system with WebView2, the VPN under test and one test application that has no account data. Keep a copy of the starting configuration and verify the [emergency release route](RECOVERY.md). A local console helps when loss of networking would cut off remote access.

1. Compare the setup SHA-256 with the GitHub release. Install Nullora and check its version in the app. Confirm the authorized user can control it while another standard account cannot modify rules or read history.
2. Run setup with the test app selected and confirm the service starts. Make a safe test request to a controlled address. Record what Nullora displays and what the independent endpoint receives.
3. Run scenarios from the [threat model](THREAT_MODEL.md) on the separate machine. Check VPN loss and recovery, service restart, Windows reboot, network changes and wake. Observe IPv4, IPv6, DNS, UDP and QUIC separately as applicable.
4. Turn off external checks. Verify Nullora stops sending probes and that its rules status and wording reflect the information available.
5. Verify emergency release and an update with settings preserved. During removal, check both retention and deletion of protection settings and history. For a full cleanup, clear the window and wizard data as [described in the privacy policy](../PRIVACY.md#local-information-and-deletion) and verify after reinstalling that the old window preferences and history are gone. Recheck connectivity after reboot.

Record Windows, VPN and Nullora versions, the exact scenario, and the expected and observed behavior. Keep completed tests distinct from open cases. Exclude IP addresses, usernames and individual machine logs from public results. [Test results](../security/TEST_RESULTS.md).

For Whole PC mode, make a controlled request from an app outside the bubbles. With the VPN connected, the request should use the tunnel. During a drop, check direct IPv4, IPv6 and DNS requests separately, and check whether the VPN can reconnect to a configured server. Repeat after changing servers and test emergency release again.

## Recording a result

For each case, record the version, starting state and action. For example, after a VPN disconnect record both the window status and the independently observed connection result. Record both again after reconnecting. If you only checked the interface, say so in that test row. Keep a redacted log and repeat an ambiguous result with the same configuration.
