# Как вернуть доступ к сети

Выберите способ в зависимости от того, открывается ли Nullora и нужен ли доступ через VPN. После снятия ограничений программы из пузырей могут выйти в интернет напрямую. Сторонние сервисы при этом могут увидеть ваш реальный IP-адрес. Чтобы снизить этот риск, сначала закройте защищаемые приложения.

## Аварийное отключение на главной

Используйте эту кнопку только в экстренной ситуации, если ограничения Nullora оставили компьютер без интернета и VPN не подключается. Если окно отвечает, а защищённую связь можно восстановить, сначала попробуйте переподключить VPN и выполнить проверку Nullora.

1. Сохраните работу в затронутых программах, если это возможно. На главной откройте **Аварийное отключение** и прочитайте предупреждение.
2. Нажмите **Удерживайте для отключения** и держите, пока не заполнится индикатор. Подойдёт мышь, сенсорный экран или пробел на кнопке с фокусом. Если для восстановления нужны права администратора, выберите этот вариант отдельно и проверьте запрос Windows. При сообщении «результат неизвестен» не повторяйте снятие сразу: проверьте состояние службы, оставшиеся ограничения и список закрытых программ. Исходная операция могла уже выполниться.
3. Nullora принудительно завершит запущенные программы, указанные в пузырях, включая выключенные пузыри. Только после этого она снимет все свои ограничения, в том числе правила режима «Весь ПК». Если какая-то программа осталась открыта, закройте её вручную и повторите действие.

После отключения посмотрите список закрытых программ и нажмите «Проверить VPN». Если служба Nullora остановилась, проверка покажет, видит ли Windows туннель. После снятия правил Windows может использовать прямое подключение. Когда VPN снова заработает, заново включите защиту. Удержание можно заранее попробовать на шаге восстановления в мастере настройки.

## Если окно не открывается

Закройте программы из пузырей вручную. В меню «Пуск» найдите **Nullora - снять правила** или **Nullora - release rules**. Прочитайте предупреждение и подтвердите запрос прав администратора. Дождитесь сообщения о результате. При наличии консольной утилиты тот же сценарий можно запустить из папки программы в PowerShell от имени администратора.

```powershell
.\nlr.exe panic-release --confirm
```

Аварийный сценарий снимает только правила Nullora и сбрасывает сохранённое состояние включения защиты. Служба остаётся остановленной до следующего ручного запуска либо перезагрузки Windows. Это даёт время вернуть доступ и решить, стоит ли включать защиту снова. Если Windows сообщает об ошибке, не удаляйте правила других программ. Запишите текст ошибки, проверьте доступ администратором и обратитесь в [поддержку](../SUPPORT.md).

Ярлык обращается к утилите из установленной копии в Program Files. Если файлов установки уже нет, восстановите доступ к служебной утилите из комплекта соответствующей версии, сверив хеш по [руководству выпуска](RELEASE.md).

## Если случай повторяется

Проверьте обновления Windows или VPN, состояние локальной сети и список выбранных программ. Сравните результат при отключённой защите и после повторной настройки. Если перестал работать весь компьютер, а снятие правил Nullora удалось, проверьте сам VPN, прокси и другие средства сетевой фильтрации. Для полного удаления используйте «Установленные приложения» в Windows. Не стирайте файлы приложения вручную до снятия правил.

## Как понять, что делать после снятия

| Что вы видите | Следующее действие |
| --- | --- |
| Программа из пузыря снова подключается | Сохраните работу. Перед повторным включением защиты проверьте VPN и состав пузыря |
| Подключение появилось только после перезапуска программы | Проверьте обновления программы и расскажите об этом в обращении, если случай повторяется |
| Связи по-прежнему нет во всех программах | Проверьте подключение Windows и VPN. Запишите результат аварийного снятия для поддержки |

После снятия правил защита остаётся выключенной, пока вы не включите её сами. [Поддержка](../SUPPORT.md).

---

# Restoring network access

Choose a way to restore access based on whether Nullora opens and whether you still need the VPN route. Once the rules are removed, apps in bubbles may connect directly. Other services may be able to see your real IP address. Close your protected apps first to reduce that risk.

## Emergency release on Home

Use this button only in an emergency if Nullora’s restrictions have cut off your internet and the VPN cannot reconnect. If you can restore protected access, reconnect your VPN first and run the Nullora check.

1. Save work in the affected apps if possible. Open **Emergency release** on Home and read the warning.
2. Hold **Hold to remove restrictions** until the indicator fills. You can use a mouse, touchscreen or the spacebar while the button has focus. If recovery requires administrator rights, choose that option separately and check the Windows prompt. If the result is unknown, do not repeat release immediately: check the service state, remaining restrictions and closed apps. The first request may already have taken effect.
3. Nullora force-closes running apps listed in all bubbles, including disabled ones. It then removes all of its restrictions, including Whole PC rules. If an app stays open, close it manually and try again.

After release, review the list of closed apps and select Check VPN. If the Nullora service stopped, Check shows whether Windows can see a tunnel. Windows can connect directly after release. Turn protection back on once your VPN works again. You can practice the hold on the recovery step of the setup wizard.

## If the window will not open

Close the apps in your bubbles manually. Find **Nullora - release rules** or **Nullora - снять правила** in the Start menu. Read the warning, confirm removal and approve the Windows administrator prompt. Wait for the result. You can run the same action from the installed program directory in an elevated PowerShell window.

```powershell
.\nlr.exe panic-release --confirm
```

Emergency release removes Nullora's rules and resets its saved armed state. The service remains stopped until a subsequent manual start or Windows reboot. This gives you time to restore access and decide whether to turn protection back on. If Windows reports an error, keep other programs' rules intact. Record the error, verify administrator access and contact [support](../SUPPORT.md).

The Start menu shortcut uses the utility from the installed copy in Program Files. If those files are missing, use the tool from the matching release bundle after checking its hash as described in the [release guide](RELEASE.md).

## If it happens again

Check Windows and VPN updates, your local connection and the selected app list. Compare behavior after release and after setting up protection again. If the whole computer remains offline after successfully releasing Nullora's rules, check the VPN, any proxy and other network filters. Use Installed apps in Windows for full removal. Release the rules before deleting program files manually.

## What to do next

| What you see | Next action |
| --- | --- |
| The app in the bubble reconnects | Save your work. Before re-enabling protection, check the VPN and bubble contents |
| Access returns after restarting the app | Check for app updates and mention the result in your report if it repeats |
| No apps can connect | Check Windows and VPN connectivity. Keep the emergency release result for support |

After releasing rules, protection stays off until you enable it yourself. [Support](../SUPPORT.md).
