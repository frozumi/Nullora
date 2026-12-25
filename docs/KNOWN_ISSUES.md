# Известные ограничения

Учитывайте эти случаи при первой настройке и после обновлений. Если вы обнаружили похожую проблему, запишите состояние Nullora перед тем, как менять настройки. Приведённые случаи затрагивают разные конфигурации Windows, поэтому сравнивайте со своей.

- Подтверждение маршрута проверочного запроса отличается от проверки трафика всех выбранных программ. Для каждого VPN используйте независимый тест из [методики](TESTING.md).
- Быстрый переход между маршрутами и запросы общего DNS-клиента Windows проверяют отдельно. Автотесты плана правил не измеряют сетевые пакеты на интерфейсах.
- После аварийного завершения службы приостановленная программа может остаться в таком состоянии. Восстановите связь, сохраните доступную работу и перезапустите затронутую программу при необходимости.
- Во время обновления программы могут меняться исполняемые файлы и состав вспомогательных процессов. Сверьте состав пузыря после обновления.
- В 1.3.1 автоматически найденные файлы VPN могли остаться в списке пузыря после перезапуска Windows и мешать самому VPN подключиться. Локальная 1.3.3 удаляет известные VPN и служебные файлы из этого списка до восстановления правил. Остальные сохранённые помощники требуют проверки при смене приложений.
- При конфликте с другим VPN или фильтром фактическое поведение зависит от настроек Windows. Для восстановления предусмотрен [аварийный выход](RECOVERY.md).
- Режим «Весь ПК» охватывает IP-подключения, которые обрабатывает эта Windows. Виртуальные машины с внешним мостом и отдельные устройства проверяйте отдельно. При замене сервера VPN обновите его адрес в настройках области защиты.
- Статус цифровой подписи, самостоятельного аудита и испытаний с реальным обрывом указан в [отчёте](../security/TEST_RESULTS.md) для конкретной версии.

## Как сопоставить со своим случаем

Если «Проверка» показывает туннель, а отдельная программа не подключается, посмотрите состояние своего пузыря и проверьте версию программы. Если связь пропала сразу после выхода из сна, повторите проверку, когда VPN восстановит туннель. Для случая, который воспроизводится, зафиксируйте версии и последние изменения, после чего обратитесь в поддержку. [Как описать проблему](../SUPPORT.md).

---

# Known limitations

Review these cases during first setup and after updates. If you encounter a similar problem, record the Nullora status before changing settings. Compare with your own setup because the cases apply to different Windows configurations.

- Checking a probe's route differs from validating all traffic from selected apps. Use independent [testing](TESTING.md) for your VPN.
- Test rapid route changes and requests made by the shared Windows DNS resolver separately. Automated filter-plan checks do not measure packets on the interfaces.
- A suspended app may remain unresponsive after a service crash. Restore connectivity, save accessible work and restart the affected program if necessary.
- App updates can change executable files and helper processes. Review the bubble after upgrading.
- In 1.3.1, automatically learned VPN files could remain in a bubble after Windows restarted and prevent the VPN itself from connecting. The local 1.3.3 build removes known VPN and control files from the learned list before restoring the rules. Review the remaining helpers when your applications change.
- If another VPN or filter conflicts with Nullora, results depend on Windows settings. See [emergency recovery](RECOVERY.md) to regain access.
- Whole PC mode covers IP connections handled by this Windows system. Test externally bridged virtual machines and separate devices individually. Update the protection scope settings when your VPN uses a new server address.
- Signing, independent audit and live drop testing status are recorded per version in the [test report](../security/TEST_RESULTS.md).

## Matching your case

If Check shows a tunnel and a particular app cannot connect, review its bubble and version. If connectivity disappeared after waking the computer, check again when the VPN restores its tunnel. For a repeatable case, record the versions and the last changes before contacting support. [How to describe a problem](../SUPPORT.md).


## Recovery and history in this maintenance line

Reopening closed apps checks selected paths against the current outage list. The displayed count can include an already-running application; it does not confirm when every individual launch succeeded or when its outage entry was cleared. Use the running app itself to verify that it reopened. The history retention preference is not proof that older native journal entries were removed from disk.

Повторный запуск приложений: итоговое число может учитывать уже работающие программы. Срок хранения в настройках не подтверждает автоматическое удаление старых строк нативного журнала.
