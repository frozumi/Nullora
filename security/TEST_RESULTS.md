# Испытания 1.3.1

В 1.3.1 обновились подготовка выпуска и документация. Правила сетевой защиты и закрытия программ используют тот же код, что и в 1.3.0. Ниже приведены результаты живого теста предыдущей сборки.

## Живая проверка 1.3.0 с Happ

17 декабря 2026 года обновили Nullora 1.2.3 до 1.3.0 на Windows 11 Pro x64, сборка 26300. Настройки и автозагрузка сохранились. При отключении Happ тестовая программа в пузыре потеряла доступ к двум HTTPS-адресам по IPv4. Контрольная программа открыла оба адреса по обычному Ethernet.

Во втором прогоне включили закрытие программ с отдельным подтверждением. При обрыве завершились тестовая программа и её дочерний процесс. Независимый контрольный процесс продолжил работать. После возврата адаптера Happ переподключили вручную и подтвердили успешный HTTPS-запрос через туннель. По завершении восстановили исходные настройки Nullora.

Владелец проекта подтвердил работу режима «Весь ПК» и восстановления на своём компьютере. Измерения IPv6, DNS, UDP и QUIC в описанных прогонах не проводились. Порядок проверок для других конфигураций приведён в [методике приёмки](../docs/TESTING.md).

## Испытания 1.2.3

Автотест проверяет удаление программы из включённого пузыря. Обновлённые правила исключают эту программу и её прежний вспомогательный файл, а сохранённый список путей больше не содержит этот файл. Отдельные тесты плана правил проверяют, что при отсутствии VPN ограничения действуют по путям программ из включённых пузырей.

## Испытания 1.2.2

Проверены размеры щита, орбит и подписи в обычном, компактном и мини-окне. Главная с 32 тестовыми пузырями помещается без прокрутки на русском и английском языках, в том числе при масштабе 130%.

## Испытания 1.2.1

Проверены отклик кнопок, переключатели пузырей, поиск, меню, копирование и счётчик пузырей. Меню доступно с клавиатуры, галочка копирования появляется после записи в буфер. Соглашение в установщике можно подтвердить с клавиатуры при уменьшенном движении и системной высокой контрастности.

В режиме пузырей проверен набор правил для IPv4 и IPv6 при недоступном туннеле. Он ограничивает указанные исполняемые файлы. Сценарий закрытия программ проверен на тестовых данных. Для включения требуется полное удержание кнопки, а отключённые пузыри исключаются из списка целей.

Сравнение с архивной версией при одинаковом размере сцены подтвердило форму оригинального щита, орбиты, градиент и параметры движения. Главная с 32 тестовыми пузырями помещается в обычном, компактном и мини-окне на обоих языках. Отдельный сетевой прогон на чистой Windows остаётся частью [приёмки](../docs/TESTING.md).

## Испытания 1.1.1

Результаты публикуются по версии программы и описывают наблюдаемое поведение. Автоматические тесты проверяют обработку настроек, состояния защиты и сценарии установки на тестовых данных. Открытие окна и успешный запуск диагностического запроса не подтверждают отсутствие сетевых утечек.

Независимый прогон с реальным обрывом VPN и проверкой IPv4, IPv6, DNS и UDP для этого выпуска пока не приложен. Цифровую подпись надо сверять у скачанного файла, а независимую проверку — по опубликованному отчёту. Методика приёмки описана в [TESTING.md](../docs/TESTING.md).

## Что подтверждают материалы испытаний

| Этап | Предмет проверки |
| --- | --- |
| Автотесты Windows | Пройдены тесты состояния защиты, прав управления, настроек и установки на тестовых данных. Проверка целостности различает наборы правил с одинаковым количеством записей |
| Режим «Весь ПК» | Автотесты проверяют блокирующий план для IPv4, IPv6 и пересылаемого трафика. Отдельно проверены точные исключения для VPN и закрытый режим без туннеля |
| Аварийное отключение | Проверены выбор программ из всех пузырей, завершение отдельного тестового процесса и отказ снимать правила, если процесс остался открыт. Проверка на действующих правилах Windows входит в приёмку |
| Вёрстка приложения | Проверены обычное и компактное окно, русский и английский тексты, масштаб 100% и 130%, список программ с длинными именами и инструкции восстановления. Главная с 32 тестовыми пузырями помещается в обычном, компактном и мини-окне. Быстрая проверка возвращает ответ на главной, полная запускается отдельно. Проверены движение индикатора, анимация результата и раскрытие записей журнала |
| Установщик и удаление | В готовом файле Windows проверены целостность вложений, открытие документов, обязательное подтверждение и параметры до запуска. Сохранение выбора, анимация установки и переход к завершению проверены с тестовыми данными |
| Запуск вместе с Windows | В готовом приложении проверен запуск в область уведомлений. Повторный запуск открыл уже работающую программу. Выбор в установщике и переключатель в настройках проверены отдельно |
| Служба в тестовом режиме | Готовая служба ответила на диагностику в отдельном запуске с выключенными внешними проверками. Проверены подтверждение режима «Весь ПК», проверка параметров VPN, пауза, снятие правил и возврат к пузырям |
| Состав комплекта | Microsoft Defender проверил четыре исполняемых файла без обнаружения угроз. Проверка зависимостей прошла, исходные файлы проверены на секреты. Зависимости из архива разрешились без подключения к сети |
| Приёмка на чистой Windows с VPN | Наблюдение за подключением выбранных программ при включении защиты, обрыве, возврате VPN и снятии правил. Публичный результат пока не приложен |

## Наблюдение за установленной Nullora

5 декабря 2026 года на Windows 11 x64, сборка 26300, отдельно проверили ранее установленную Nullora 0.2.0 с работающим Happ. Во всех пяти чтениях за 16 секунд служба сообщала о включённой защите и успешном ответе проверочного адреса через туннель. Для одной программы было настроено 20 правил. Сама программа в это время была закрыта. Дополнительные сетевые запросы вручную не запускали.

Проверили права службы и локального управления. Доступ соответствовал учётной записи, которой его предоставили при установке, и системным правам. Независимая сверка правил Windows и проверка входа под другой обычной учётной записью остаются в приёмке на отдельной машине. [Сценарии приёмки](../docs/TESTING.md).

16 декабря 2026 года повторно прошли автоматические проверки на Windows x64. Отдельные тесты открыли локальные соединения IPv4 и IPv6 и подтвердили, что Nullora читает их адреса и порты. Тестовый процесс проверил приостановку, возобновление и закрытие. Другие программы при этих проверках не закрывались. Это не испытание на утечки с обрывом VPN. Системное уведомление и переход из него входят в ручную приёмку установленной сборки.

Проверили передачу списка закрытых программ между двумя процессами Windows. В проверке интерфейса с тестовыми данными после снятия ограничений была доступна проверка системного VPN-туннеля при остановленной службе. Ручная приёмка включает аварийное отключение с запросом прав администратора.

---

# 1.3.1 test results

Version 1.3.1 updates release packaging and documentation. Its network protection and app closure rules use the same code as 1.3.0. The live results below are from that earlier build.

## Live Happ test on 1.3.0

On December 17, 2026 we upgraded Nullora 1.2.3 to 1.3.0 on Windows 11 Pro x64, build 26300. The upgrade preserved settings and the Windows startup preference. When Happ disconnected, the test app inside a bubble lost access to two HTTPS addresses over IPv4. A control app reached both addresses through ordinary Ethernet.

For the second run, app closure was enabled with its separate confirmation. The disconnect closed the test app and its child process. The independent control process kept running. After the adapter returned, Happ was reconnected manually and an HTTPS request over the tunnel succeeded. The original Nullora settings were restored.

The project owner confirmed Whole PC mode and recovery on his PC. These runs did not measure IPv6, DNS, UDP or QUIC. The [acceptance guide](../docs/TESTING.md) covers testing other configurations.

## 1.2.3 test results

An automated test removes an app from an enabled bubble. The updated rule plan excludes the app and its former helper, and the saved list drops the helper's path. Separate rule-plan tests check that restrictions without a VPN are scoped to executables in enabled bubbles.

## 1.2.2 test results

Checked the shield, orbits and caption in regular, compact and mini windows. Home fits 32 sample bubbles without scrolling in Russian and English, including at 130% scale.

## 1.2.1 test results

Checked button feedback, bubble switches, search, menus, copy buttons and the bubble counter. Menus are keyboard accessible and the copy checkmark appears after a clipboard write. Setup consent remained keyboard accessible with reduced motion and system high contrast.

Checked the IPv4 and IPv6 rules produced in Bubbles mode when the tunnel is unavailable. The rules target selected executables. Sample data confirmed that enabling app closure requires a full hold and that disabled bubbles are excluded from closure targets.

At matching scene widths, the archived and current builds used the same shield, orbit geometry, gradient and motion parameters. Home fit 32 sample bubbles in regular, compact and mini windows in both languages. A live network run on clean Windows remains part of [acceptance testing](../docs/TESTING.md).

## 1.1.1 test results

Results are published per version and describe observed behavior. Automated tests cover handling settings, protection states and installation flows with test data. Opening the window and receiving a diagnostic response do not establish that the network is free of leaks.

An independent live VPN drop test covering IPv4, IPv6, DNS and UDP is not attached for this version. Verify the signature on the file you actually downloaded and consult the independent report when one is published. See [TESTING.md](../docs/TESTING.md) for the acceptance procedure.

## What the evidence covers

| Stage | What it covers |
| --- | --- |
| Windows automated tests | Protection states, authorization, settings and installation passed automated tests with test data. The integrity test distinguishes rule sets with the same number of entries |
| Whole PC mode | Automated tests cover the blocking plan for IPv4, IPv6 and forwarded traffic. They also check exact VPN exceptions and the blocking plan when the tunnel is missing |
| Emergency release | Tested the selection of apps across all bubbles, termination of a dedicated test process and retention of rules when app closure fails. Testing with live Windows rules is part of acceptance |
| App layout | Checked normal and compact windows, Russian and English text, 100% and 130% scale, long app names in the chooser and recovery instructions. Home fits 32 fixture bubbles in the regular, compact and mini windows. Quick VPN detection stays on Home. The full check runs separately. Checked the navigation highlight, result animation and opening and closing journal entries |
| Setup and removal | Checked embedded file integrity, opening documents, required consent and the review screen in the Windows executable. Choice retention, progress animation and completion were checked with test data |
| Start with Windows | The production app started in the notification area. Launching it again reopened the running window. The options in setup and Settings were checked separately |
| Service in test mode | The production service answered diagnostics in an isolated dry run with external checks disabled. The run covered Whole PC confirmation, VPN connection validation, pausing, rule release and returning to app bubbles |
| Package contents | Microsoft Defender scanned four executables and reported no threats. Dependency checks and the source secret scan passed. Cargo resolved the archived dependencies offline |
| Acceptance on clean Windows with a VPN | Observe selected apps when enabling protection, during a drop and reconnect, and after releasing rules. No public result is attached yet |

## Observations from an installed copy

On 5 December 2026, we inspected an earlier installation of Nullora 0.2.0 on Windows 11 x64, build 26300, with Happ running. Across five status reads over 16 seconds, the service reported active protection and a successful connectivity probe through the tunnel. It reported 20 rules for one selected program. The selected program was closed during observation. We issued no additional network probes.

We inspected permissions for the service and its local controls. Access matched the Windows account authorized during setup and the system roles. An independent check of the Windows rules and an access test from a second standard account remain part of acceptance on a separate machine. [Acceptance scenarios](../docs/TESTING.md).

On 16 December 2026 the automated checks passed again on Windows x64. Dedicated tests opened local IPv4 and IPv6 connections and verified that Nullora can read their addresses and ports. A dedicated process was suspended, resumed and closed. Other apps were outside the test. These results cover local behavior. A live VPN drop test and clicking through a Windows notification on the installed build remain part of acceptance.

Two Windows processes transferred a list of closed apps in a dedicated test. The interface was tested with sample data after an emergency release with the service stopped and could still check for a system VPN tunnel. Manual acceptance includes emergency release with a Windows administrator prompt.
