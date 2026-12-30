# Изменения

## 2.0.0-beta.4 — возвращение оригинальных движений

- Прежний движок Stage снова работает на новом перламутровом щите: орбиты, состояние, движение за курсором, засыпание, пробуждение, замерзание и восстановление. Сохранены исходные тайминги; мини-режим адаптирует только размер и плотность декоративных элементов.
- Настоящий экран запуска, вход в приложение, повторное открытие, обычное закрытие и скрытие в трей. Критическое действие, системное закрытие и сокращённое движение имеют приоритет. При недоступных файлах работает локальное повторное открытие интерфейса. Более позднее открытие окна не отменяется запоздалой прежней командой закрытия или скрытия.
- Устаревшие наблюдения больше не оставляют активный статус в заголовке, карточках пузырей и разделе защиты после ожидания ответа или возврата к окну. Первоначально отсутствующий VPN и действительно потерянная связь различаются; предыдущая тревога остаётся исторической. Исправлено закрытие меню при запоздалой автоматической прокрутке.
- Сохранены согласованные Pearl/Obsidian, Classic, порядок и размеры панели, мини-режим, поиск и галерея. [Подробнее / English release notes](docs/RELEASE_NOTES_2.0.0.md).

## 1.13.1 — исправление установщика

- Исправлен пустой стартовый экран установщика Windows: в комплект интерфейса не попадала зависимость модуля анимации. Ранее мастер мог показывать только логотип и списки языка/темы, не начиная установку.
- Установщик включает четыре ранее доступных только в архиве руководства: иконки приложений, шрифты, организатор пузырей и инспектор процессов.
- Инспектор процессов и функции приложения из 1.13.0 сохранены. Обновляйтесь установщиком 1.13.1, а не установщиком 1.13.0.

## 1.13.0 — предварительный выпуск

### Инспектор процессов
- На странице пузырей появился инспектор: записи в настройках, совпадения с ними, дочерние процессы и общие приложения показаны отдельно. Имя процесса само по себе не доказывает применение правила или маршрут пакетов.
- Обновление читает уже собранные службой данные. Сравнение двух полных совместимых снимков показывает появившиеся и исчезнувшие строки. Старый, неполный или оставшийся от предыдущего наблюдения снимок не выдаётся за свежий.
- Можно открыть детали выбранной строки, перейти к «Проверке» или сначала просмотреть и затем скопировать обезличенную сводку. В сводке нет имён, путей, PID, адресов и идентификаторов пузырей.

## 1.12.0 - локальный кандидат

### Организатор пузырей
- Многострочное копирование и перемещение уже настроенных приложений между пузырями. Поиск, выбор видимых строк, существующее или новое назначение и отдельный предпросмотр одной атомарной операции. Отмена ничего не меняет.
- Исходные строки, точные пути и одноимённые EXE различаются, выбор строится по конкретному порядковому номеру. Совпадающий настроенный селектор назначения пропускается, исходная строка остаётся. Удаление одной строки больше не удаляет все её дубликаты.
- Новый пузырь по умолчанию выключен и без собственной привязки; включение выбирается явно. Пустой исходный пузырь сохраняется вместе с настройками. Предпросмотр показывает состояние, привязки и возможное пересечение, не обещая фактический охват.

### Привязка подключения
- В карточке всегда видна настроенная привязка. Текущий параметр отделён от локальных наблюдений TCP известных VPN-клиентов; запрос только по «Обновить», без нового сетевого зонда. Ошибка, пустой, неполный и устаревший результат различаются.
- Автоматический режим выбирается явно. При выборе наблюдаемого подключения точная запись сверяется перед сохранением и после требуемого подтверждения; известный конфликт и зарезервированный транспорт блокируют новую привязку. Выключенный пузырь и режим «Весь ПК» дают только просмотр.
- Привязка задаёт условие для одного обнаруженного системного туннеля. Nullora не переключает сервер VPN и не создаёт независимый маршрут для каждого приложения. Действующие проверки ослабления правил сохранены.

## 1.11.0 - локальный кандидат

### Typography Lab
- Каталог из 12 реальных открытых семейств шрифтов и системного варианта. Семь семейств встроены (включая Source Sans 3, Rubik и Exo 2), пять доступны для отдельной явной загрузки: IBM Plex Sans, Nunito Sans, Montserrat, Literata и JetBrains Mono.
- Живой образец кириллицы и латиницы, сравнение текущего и будущего стиля, поиск, фильтр, независимые роли интерфейса, заголовков, чтения и технического текста, поддерживаемые веса и масштаб. Без изменения интерфейса до подтверждения: «Применить», отмена и возврат к исходному шрифту.
- Дополнительный файл загружается только по отдельному подтверждению, из заранее определённого HTTPS-источника. Размер, SHA-256 и формат проверяются до использования и при повторном применении. Файлы остаются в локальном кэше приложения, не устанавливаются в Windows. Ошибка, недоступность или повреждение не включают неизвестный шрифт.
- Декоративные шрифты не влияют на критические элементы и на правила защиты. Обычный шрифт и Motion Lab сохраняются. Лицензии, происхождение и идентификаторы файлов включены в каталог и выпуск.

## 1.10.0 - локальный кандидат

### Motion Lab
- Большой экспериментальный режим анимаций для мощных ПК. По умолчанию выключен; включение и изменения только через «Применить». Галерея проигрывает локальные образцы без имитации реальных действий.
- Пять визуально разных стилей, три уровня интенсивности, шесть независимо настраиваемых семейств и пять готовых пакетов. 32 именованных сценария, 480 параметризованных вариантов отдельных эффектов, 11 390 625 сочетаний настроек; это не количество отдельных авторских анимаций.
- Переходы между экранами, панели, меню, кнопки, значки, уведомления, статусы и действительное ожидание операций. Оформление не задерживает открытие новой страницы, аварийное действие, удержание или закрытие программы.
- Единый предел эффектов учитывает системное сокращение движений, видимость, питание, ресурсы и измеренную нагрузку. Отмена и остановка устраняют декоративные слои; фоновое проигрывание прекращается. Обычный режим остаётся доступен, «Сброс и Auto» возвращает стандартные параметры.
- Компактные настройки объединяют поиск и выбор раздела, освобождая место для содержимого; управление клавиатурой и масштаб 130% проверены.

## 1.9.0 — локальный кандидат

### Выбор программ и предпросмотр
- Поиск, выбранные программы и итоговое применение разделены. Можно собрать несколько строк, увидеть точные файлы или явные селекторы по имени, затем подтвердить один набор изменений. Отмена не сохраняет ни одной строки.
- Одноимённые EXE с разными путями больше не скрываются и не объединяются автоматически. Пресеты показывают отдельные компоненты; найденный помощник не подменяет главный файл. Слишком длинный или неподдерживаемый путь не превращается в более широкий селектор.
- Ошибка поиска, неполный или ограниченный результат и пустой список различаются. Поздние ответы не заменяют актуальный поиск. Перед записью повторно проверяются выбранные точные файлы и актуальность настроек.

### Проверка и уточнение пути
- У каждой программы в пузыре доступна ручная проверка файла: найден, отсутствует, доступ запрещён, не поддерживается или не удалось проверить. Это локальные метаданные, а не проверка подлинности программы, VPN или сетевой защиты.
- В диалоге можно посмотреть исходный путь, выбрать или ввести конкретную замену, увидеть предупреждения о совпадениях и применить изменение только к выбранной строке. Перед подтверждённой повторной записью файл проверяется ещё раз.
- Поиск использует ограниченные сведения о совпадающих именах, без обхода установочных папок, чтения содержимого EXE и извлечения значков. Узнаваемые SVG-значки загружаются только из локального набора.

## 1.8.0 — локальный кандидат

### Диагностика и восстановление
- Проверка объясняет конкретную причину по свежим подтверждённым результатам, даже если на главном экране ещё виден старый статус. Неполные, противоречивые и устаревшие данные не считаются успешной проверкой.
- Предлагается одно безопасное следующее действие: открыть нужный раздел или конкретное приложение, повторить проверку вручную. Аварийное снятие защиты больше не предлагается автоматически.
- Два сопоставимых снимка можно сравнить: что изменилось, прошло проверку или осталось неизвестным. Изменённые настройки и устаревший результат не дают ложного подтверждения восстановления.

### Инциденты и отчёты
- В журнале доступен отдельный раздел инцидентов: записанные переходы, время, длительность только при известных границах, действия и состояние завершения. Пропущенные события и сбои часов отмечаются явно.
- Выбранный инцидент и диагностику можно добавить в короткий или подробный обезличенный отчёт; предпросмотр не меняется при обновлении журнала. Копирование только по отдельному действию.
- Улучшены узкие окна и масштаб 130%: предупреждения, вкладки, содержимое и кнопки доступны без горизонтального переполнения.

### SVG-аватарки в пузырях
- Для известных приложений показываются узнаваемые цветные SVG-значки из локального набора: Discord, Chrome, Telegram, Visual Studio Code и Firefox. Для неизвестных используется нейтральная пиктограмма приложения. Одноимённые EXE остаются различимыми по существующему пути; действия и точная навигация сохранены.

## 1.7.0 — локальный кандидат

### Импорт профиля
- Профиль можно открыть из локального JSON-файла или вставить текст. До применения проверяются формат, версия, размер и структура, показываются категории и последствия импорта.
- Можно выбрать пузыри, параметры защиты, интерфейс и внешний вид отдельно. При совпадении идентификатора существующий пузырь сохраняется по умолчанию; замену можно выбрать для конкретного конфликта или для всех. Старый полный JSON отдельно требует подтверждения полной замены.
- Исправлен экспорт и обратный импорт настроек с исторически пропущенными значениями по умолчанию. Настройки интерфейса не применяются при отказе, отмене, изменившемся снимке или неподтверждённом результате записи. Действующие проверки службы и удержание кнопки сохранены.

### От Главной к причине
- Если текущее подтверждённое наблюдение содержит конкретный пробел охвата, Главная указывает на соответствующий пузырь или приложение. Одно действие ведёт к точной строке по идентификатору и пути, а не только по имени.
- Отсутствующее или противоречивое свидетельство, устаревшие данные и применение настроек не выдаются за конкретную найденную причину. При смене цели ссылка не перенаправляет к другой программе и ничего не изменяет.
- Уточнены компактный вид, возврат фокуса и отсутствие лишней прокрутки Главной. При потере актуальности профиля прежний результат проверки не считается актуальным.

## 1.6.0 — локальный кандидат

### Что изменится
- В существующем подтверждении ослабления правил появился предпросмотр изменения выбранных приложений, режима и групп. Уже выбранные в другом пузыре приложения выделяются отдельно; неоднозначные пути не выдаются за доказанный охват защиты. Предпросмотр не заменяет проверку службы и не отменяет удержание кнопки закрытия программ.
- Отмена или Escape оставляют политику без подтверждённого повторного запроса. Перед подтверждённым повтором сравнивается свежий снимок настроек; при обнаруженной смене требуется повторная проверка. Нативный протокол службы не изменён.

### Надёжность интерфейса
- Пока изменения применяются или режим политики не совпадает с текущим статусом службы, общий индикатор, карточки и отчёт не показывают подтверждённую защиту. Реальные тревоги сохраняются.
- Только актуальные ответы статуса и чтения профиля могут заменить отображаемый снимок; старые ответы не восстанавливают данные после отказа в доступе.
- Диагностика различает отсутствующие, неизвестные и необязательные результаты. Пустой и неполный ответ не считается успешной проверкой; изменение значимых данных делает прежний результат устаревшим.
- Мастер настройки различает сканирование, ошибку и пустой ответ, позволяет повторить проверку или продолжить без неё, игнорирует запоздалый результат после ухода с шага. Ошибка чтения процессов или интерфейсов больше не превращается в «ничего не найдено».

## 1.5.0 — локальный кандидат

**Новый центр обновлений, более точная диагностика и удобный журнал событий.**

### Центр обновлений

- В «О программе» и через «Настройки» → «Общие» доступна ручная проверка официальных стабильных выпусков GitHub: установленная и последняя версия, время попытки, описание изменений. Отдельные состояния показывают обновление, отсутствие более новой версии, опережающую локальную сборку и ошибки получения данных.
- Открывается только официальная страница выбранного стабильного выпуска. Загрузка и установка остаются ручными; сведения о выпуске не заменяют проверку файла, контрольной суммы и подписи.

### Приложение

- Диалоги подтверждения, первый запуск, вкладки настроек и уведомления исправлены для компактного и мини-окна. В браузерном preview устранены воспроизведённые перекрытия при масштабе 130%.
- Выбор программ и навигация учитывают запоздавшие ответы, возвращают фокус к доступным элементам и блокируют действия при недоступном состоянии. Записи с одинаковым именем исполняемого файла различаются по полному пути.

### Журнал и диагностика

- Добавлен фильтр периода: сегодня, вчера, последние 7 и 30 дней либо за всё время. Близкие повторения и связанные изменения VPN объединяются с указанием количества, времени и уровня каждого события. Отдельные ручные действия остаются отдельными; копирование сохраняет обезличенную сводку.
- При изменении состояния или профиля прежний результат диагностики больше не считается актуальным. Для результата, соответствующего текущему контексту, показывается время проверки.

### Настройки и установка

- Чрезмерно большой новый профиль и некорректные новые HTTPS-адреса проверок отклоняются до сохранения. Загрузка существующего профиля и план правил WFP не изменены.
- Установщик сохраняет выбранный язык при запоздалой инициализации, предотвращает повторный запуск приложения и позволяет повторить закрытие отдельно.
- Справка точнее описывает повторный запуск после подтверждения защиты, аварийное отключение и ограничения привязки пузыря к VPN-серверу.
- Упаковка проверяет несовместимые имена и конфликты путей Windows, исключает включение архива в самого себя и поддерживает крупные ZIP64-элементы. Проверка комплекта сверяет версии исходников, компонентов, SBOM, сведения о сборке и тег, если он указан, а также наличие необходимых исполняемых файлов в архиве.

**Границы проверки:** сборка без цифровой подписи Windows. Автотесты и изолированные браузерные сценарии не являются подтверждением работы на установленной Windows, обрыва VPN или отсутствия сетевых утечек. Подробности — в отчёте `TEST_RESULTS.md`.

## 1.4.1 — локальный кандидат

- Tab и Shift+Tab остаются внутри активного диалога. При закрытии вводного экрана фокус возвращается к доступному элементу; закрывающийся слой перестаёт перехватывать управление.
- Справка установщика и Windows-архива содержит локальные страницы и иллюстрации для автономного чтения; ссылки в поставляемых копиях учитывают их расположение. Отдельный отчёт о проверках можно читать без соседних файлов.

## 1.4.0 — локальная инженерная сборка

- При потере маршрута незавершённая проверка политики отменяется; старый успешный статус не восстанавливается из устаревшей пробы.
- Просроченный запрос IPC не начинает изменение состояния. Подтверждение туннельной пробы сбрасывается при переподключении; сопоставление процессов учитывает экземпляр процесса. Повторный запуск закрытых приложений требует подтверждённой защиты.
- Подтверждение изменения привязки пузыря и точная проверка отдельных условий WFP усилены. Удержание по умолчанию для новых профилей — две секунды.
- Установщик отличает частичные ошибки регистрации и ярлыков, предупреждает о них и предлагает повтор. При откате сохраняет предыдущее состояние службы.
- Статусы приложения, CLI и отчётов различают подтверждённые правила, недостаток сведений и модельный режим. Аварийное восстановление не запускает неизвестный повтор автоматически.
- Проверка выпуска дополнительно сверяет содержимое, метаданные и цепочку исходников; документация точнее описывает ограничения. Стабильный выпуск требует приёмки на отдельной Windows.

## 1.3.3 — в работе

- Исправлено восстановление защиты после запуска Windows. Пузырь исключает VPN-клиенты и системные компоненты из автоматически запомненных файлов до применения правил.
- Список вспомогательных процессов проверяется по пути и времени запуска. Посторонний процесс со старым идентификатором больше не считается дочерним процессом выбранной программы.
- В окне видно, если выбранный файл относится к VPN или Nullora и должен оставаться вне пузыря. Подтверждение правил отдельно отражается в карточках программ.

## 1.3.2 — в работе

- Правила для каждого приложения формируются отдельно. Статус показывает, удалось ли сверить активные правила.
- Диагностика проверяет адреса фактического HTTPS-соединения. Короткий результат показывает имя проверочного сервера без параметров запроса.
- Исправлена обработка сбоев изменения защиты и сохранения настроек. Служба ограничивает время обмена с окном, а установщик проверяет, что имя службы принадлежит ожидаемой установке.
- Пакет связывает файлы, исходный коммит и контрольные суммы в одном манифесте. Автоматическая проверка сверяет архивы и комплект перед выдачей.

## 1.3.1

- Официальные выпуски доступны через GitHub Releases. Для загрузок доступны SHA-256, исходники той же версии и список лицензий.
- Обновлены инструкции по установке, восстановлению доступа и приватной отправке сообщений об уязвимостях. В политике конфиденциальности описано, как команда работает с обращениями.

## 1.3.0

- После обрыва VPN Nullora показывает, какие программы закрылись. Когда защита снова работает, можно вручную открыть выбранные программы или все доступные из списка.
- Если перед аварийным снятием правил программа осталась открыта, Nullora сохраняет ограничения и предлагает закрыть её вручную или повторить попытку с правами администратора.
- В установщике можно настроить движение. Начальный режим выбирает нагрузку автоматически. При обновлении установщик показывает обе версии и сообщает о сохранении настроек.
- Можно выгрузить отдельные пузыри, настройки и оформление в один профиль. Перед сохранением цветов есть предпросмотр. К шрифтам добавлен Manrope.
- Проверка различает активные туннели и системный прокси Windows. В списке известных клиентов появились INCY и v2RayTun.

## 1.2.3

- Если обновление программы убрало старый файл, Nullora повторяет применение правил по доступным файлам пузыря.
- Когда программу убирают из пузыря, Nullora пересчитывает правила для оставшихся программ и снимает заморозку с процессов, которые больше не входят в пузырь.

## 1.2.2

- Щит с орбитами на главной стал крупнее в обычном и компактном окне. Подпись и кнопки по-прежнему помещаются на экране без прокрутки.

## 1.2.1

- Служба восстанавливает правила по сохранённым путям до проверки связи. После входа в Windows значок запускается перед основным окном. Автозапуск значка можно отключить в общих настройках.
- При пропаже VPN ограничения в режиме пузырей действуют на выбранные программы. Режим закрытия приложений и их вспомогательных процессов теперь включается через удержание кнопки.
- Красная кнопка аварийного отключения показывает ход удержания. Кнопки в приложении и установщике откликаются на наведение и нажатие, а на основных действиях свет следует за указателем.
- Переключатели пузырей мягко меняют положение. Поиск реагирует на фокус, пункты меню появляются следом друг за другом, а галочка подтверждает копирование.
- На главной счётчик прокручивает цифры, когда меняется число пузырей. В установщике и мастере настройки анимированы галочки подтверждения.
- В приложении и установщике по умолчанию используется Inter. В разделе «Внешний вид» можно выбрать Golos Text, Onest или шрифт Windows.

## 1.1.1

- В компактной панели выделение плавно переходит к открытому разделу. Иконки приподнимаются при наведении.
- Быстрая проверка на главной показывает ход поиска туннеля и отмечает результат значком.
- Записи журнала плавно раскрывают подробности. В установщике и мастере настройки пройденные шаги отмечаются галочками.
- Обновлены библиотеки, которые читают настройки и сообщения приложения. В сборку вошли свежие исправления безопасности.

## 1.0.1

- Главная помещается в окно без прокрутки. «Весь ПК» и «Аварийное отключение» находятся внизу, рядом с быстрыми действиями. Список пузырей открывается отдельно.
- Кнопка «Проверить» на главной ищет VPN-туннель в Windows. Полная проверка запускается в своей вкладке и показывает, что требует внимания.
- Записи журнала раскрываются. Внутри видно, что произошло и как изменилось состояние защиты.
- В «О программе» появился анимированный знак Nullora. Обновлены карточки команды и блок ссылок на документы.
- Интерфейс и установщик используют Golos Text. В приложении также можно выбрать Onest или шрифт Windows. Установщик по умолчанию следует теме Windows и позволяет выбрать другую.

## 0.2.0

### Окно и первый запуск

- Добавлены общий эффект частиц для приложения и установщика, закреплённые разделы настроек и улучшенный перенос текста в компактном окне.
- В мастере настройки стало проще выбирать программы. Увеличены второстепенный текст и инструкции по восстановлению.
- На первом запуске приложение и установщик открываются на английском. В оформлении можно выбрать акцент и оттенок фона. В компактном окне подписи под щитом отделены от заголовка, а нижнее меню реагирует на наведение.
- В «О программе» появилась страница команды. В мини-окне можно держать перед собой статус и быстрые действия, а к предыдущему размеру вернуться из заголовка.
- В пузырях список программ прокручивается, длинные имена и пути читаются отдельно, а меню действий помещается в окно. Карточки участников занимают всю доступную ширину.
- Параметры внешнего вида можно сохранить в отдельный JSON и перенести на другой компьютер. Когда окно свёрнуто, уведомление Windows о проблеме открывает нужный раздел Nullora.

### Защита и данные
- Управление защитой доступно учётной записи, которой установщик предоставил доступ, и администраторам с нужными правами.
- В разделе «Безопасность» появились сведения о проверках, версия, SHA-256, подписи и очистка истории.
- Внешние проверки связи можно отключить. Уточнены формулировки о состоянии защиты и границах проверки.
- Проверка замечает изменение набора активных правил даже при прежнем количестве. При смене режима Nullora заменяет собственные правила одной операцией.
- Режим «Весь ПК» ограничивает прямые подключения программ и служб Windows. Для VPN настраиваются отдельные разрешённые подключения по адресу, порту и протоколу.
- На главной появилось аварийное отключение с подтверждением удержанием. Оно закрывает запущенные программы из пузырей перед снятием ограничений. На шаге восстановления в мастере можно потренироваться.
- «Весь ПК» и «Аварийное отключение» теперь доступны в начале главной страницы. При настройке «Весь ПК» можно посмотреть текущие TCP-подключения распознанных VPN-клиентов и выбрать нужное.
- Возле каждой программы в пузыре видно, применены ли для неё правила. «Проверка» подсказывает следующий шаг по текущему состоянию. В журнале появились поиск, фильтры и копирование выбранных записей, а в справке стало больше вопросов.
- В карточке пузыря можно раскрыть запущенные процессы и увидеть, для каких из них правила ещё не подтверждены. «Весь ПК» проверяет наличие туннеля и файлов VPN перед включением. После аварийного отключения можно увидеть закрытые программы и проверить системный VPN-туннель, даже если службу пришлось остановить.
- В журнале и разделе «Безопасность» можно собрать короткий или полный отчёт для поддержки. В «О программе» появилась ручная проверка стабильных выпусков. Она доступна в сборках с настроенным источником.

### Установка и материалы

- Установка проходит по шагам. Можно открыть лицензию и политику конфиденциальности, подтвердить согласие, выбрать ярлык и проверить параметры перед запуском. Во время установки щит и индикатор показывают ожидание, а сообщение о готовности появляется после завершения.
- Запуск значка вместе с Windows можно включить в установщике или в общих настройках Nullora.

- Установщик сохраняет настройки и журнал при обновлении. При удалении можно выбрать, оставлять ли их. Аварийное снятие правил оставляет защиту выключенной, пока вы не включите её снова.
- В сборку выпуска добавлены перечень компонентов, лицензии, исходники зависимостей и контрольные суммы.

Если вы переходите с 0.1.0, проверьте список программ в пузырях и учётную запись Windows, под которой открываете Nullora. Состояние этапов выпуска и испытаний приведено в отдельных документах. [Проверка загрузки](docs/RELEASE.md) · [Результаты испытаний](security/TEST_RESULTS.md).

## 0.1.0

Первая локальная сборка для Windows с мастером, выбранными группами программ, журналом и установщиком.

---

# Changes

## 1.12.0 - local candidate

### Bubble Organizer
- Staged multi-row copy/move of already configured applications, local search and selection, existing or new destination and one reviewed atomic policy change. Exact source ordinal and original selector remain separate, matching destination selectors keep the source, and single-row trash no longer removes identical sibling rows.
- New destination disabled and Auto by default; explicit enablement, source retained if empty, clear configured scope/binding/overlap review without claiming runtime coverage.

### Connection binding
- Configured Auto/pinned state always visible; configured value separate from bounded existing local TCP observations retrieved on explicit Refresh. Empty/error/partial/stale results distinct, selected exact observation rechecked before a guarded save and any requested confirmed retry.
- Disabled groups and Whole PC make binding read-only; known conflicts and globally reserved VPN transport selectors handled conservatively. Auto does not clear other groups' pins. The binding is a condition on the detected system tunnel, not independent per-app routing. Existing authoritative policy confirmation remains.

## 1.11.0 - local candidate

### Typography Lab
- Twelve verified open-license families plus a generic system option: seven bundled (including new Source Sans 3, Rubik and Exo 2) and five optional explicit downloads: IBM Plex Sans, Nunito Sans, Montserrat, Literata and JetBrains Mono.
- Actual Latin/Cyrillic specimens, before/after comparison, search and filter, four independent roles, supported variable weights and bounded scale. Drafts do not change app typography; explicit Apply, Cancel and Reset.
- Fixed pinned HTTPS sources, separate user confirmation, exact size/SHA-256 and format validation, local cache verification before activation; no Windows font installation or automatic download. Unavailable or corrupt fonts use honest fallback.
- Legacy critical text, protection settings and Motion Lab remain independent. Font licenses and expected file hashes accompany the release, with bundled/optional files clearly distinguished.

## 1.10.0 - local candidate

### Motion Lab
- Opt-in experimental motion for powerful PCs; explicit Apply, local finite preview, Replay/Play all/Stop, five visual styles, three intensities and five packs.
- Six independently configurable families provide 15^6 = 11,390,625 style/intensity combinations, rather than that many unique animations. 32 named event recipes have 480 tested parameter selections.
- Real transitions and UI feedback across navigation, surfaces, controls, state, actual waiting and lifecycle; immediate state, input, hold and exit are never gated by decoration.
- The common reduced-motion, visibility, power, device and measured-load ceiling applies to all manual and preview tiers. Bounded decorative layers, stop on interruption, no automatic demo loop. Compact settings retain accessible navigation and more usable scroll space.

## 1.9.0 — local candidate

### Staged application selection
- Search, selected rows, review and application are separate. Review an explicit set of exact file selectors or name-based selectors before one requested save; cancellation writes nothing.
- Same-basename executables at different paths remain separate. Catalog components are explicit, not guessed main-app paths. An unsupported or overlong path is rejected rather than silently broadened.
- Distinguish empty, failed, incomplete and capped searches; ignore stale responses. Recheck chosen exact files and the policy baseline before committing.

### File checks and path repair
- Each Bubble app row has a manual metadata check: found, missing, denied, unsupported or unknown. File presence is not executable authenticity, VPN evidence or proof of network protection.
- Review a specific old and new selector, choose a candidate explicitly, see configured overlap and replace only the intended row. Recheck the file again before a service-requested confirmed retry.
- Search uses bounded matching process and direct registry metadata, not installation-directory scans, executable content or icon extraction. Known icons come only from the bundled local SVG set.

## 1.8.0 — local candidate

### Guided diagnosis and recovery
- Fresh validated diagnostic rows explain the actual observed issue even when cached status disagrees. Incomplete, contradictory and historical evidence cannot be treated as a successful current check.
- The guide offers deliberate, safe navigation to relevant settings or an exact app, or a manual recheck; it never opens emergency release automatically.
- Compare two compatible checks to see individual outcomes that changed, improved or remain unknown. Changed configuration and stale results cannot imply confirmed recovery.

### Incidents and support reports
- A dedicated incident history shows recorded transitions, boundaries, duration only when known, actions and completion state. Missing boundaries and uncertain timestamps are explicit.
- A selected incident and diagnostic attempts can be included in short or full redacted reports. The preview is frozen; copying requires a separate action.
- Compact windows and 130% scaling keep warnings, navigation, content and actions accessible.

### Bubble app avatars
- Recognizable full-color SVG brand marks for supported apps are bundled locally; unknown apps get a neutral application pictogram. Duplicate executable names remain distinguishable by existing paths; row actions and exact navigation are unchanged.

## 1.7.0 — local candidate

### Profile import
- Choose a local JSON file or paste text. Validate the format, version, byte size and structure before displaying import categories and their effects.
- Bubbles, protection settings, interface and appearance can be selected independently. Existing bubbles are kept by default on collisions; choose individual replacements or all explicitly. Legacy full JSON uses a distinct explicit full-replacement confirmation.
- Export/import roundtrips support historically omitted default preferences. Interface preferences remain untouched on cancellation, rejection, observed staleness or unconfirmed write outcomes. Existing service gates and hold-to-confirm behavior remain intact.

### Home to the exact issue
- When a current authoritative observation identifies a concrete coverage gap, Home can link to the exact affected bubble/app row by ID and configured path, rather than a possibly duplicate display name.
- Missing or contradictory evidence, stale data and pending settings do not invent a culprit. A target that changes is not silently replaced or acted on.
- Compact views, keyboard focus and the non-scrolling Home page are preserved; cached diagnoses are invalidated when policy freshness is lost.

## 1.6.0 — local candidate

### Review before applying
- The existing protection-weakening confirmation now previews selected application, scope and group changes. Apps retained in other bubbles are shown separately; ambiguous executable selectors are not presented as confirmed rule coverage. The advisory review neither replaces the service gate nor changes the hold-to-confirm behavior when enabling program closing.
- Cancel or Escape sends no confirmed retry. Before retry, a fresh policy snapshot is checked; an observed change requires a new review. The native service protocol is unchanged.

### Interface reliability
- While a policy is being applied or the requested and reported modes differ, the shared verdict, cards and report do not present protection as confirmed. Actual alarms remain visible.
- Only current status and policy reads can replace the displayed snapshot; stale responses cannot restore data after an access denial.
- Diagnostics distinguish missing, unknown and optional observations. An empty or incomplete reply is not a successful check; relevant changes invalidate cached evidence.
- Onboarding distinguishes scanning, failure and a genuine empty response, supports retry or continuing without a scan, and drops late responses after leaving the step. Process/interface enumeration errors are not disguised as “nothing found”.

## 1.5.0 — local candidate

**A new update center, more reliable diagnostics and a more useful event journal.**

### Update center

- About, with a shortcut under Settings → General, now offers manual checks of official stable GitHub releases: installed and latest versions, attempt time and release description. Distinct states report an update, no newer release, a build ahead of the published release and metadata retrieval errors.
- Only the official page for a selected stable release is opened. Downloading and installing remain manual; release metadata does not replace checking the file, checksum and Windows signature.

### Application

- Fixed confirmation dialogs, first-run actions, settings tabs and notifications in compact and mini windows. The browser preview no longer reproduced the observed overlap at 130% text scale.
- App selection and navigation account for delayed responses, restore focus to available controls and disable actions when state is unavailable. Entries with the same executable filename remain distinct by full path.

### Journal and diagnostics

- Added date-range filters for today, yesterday, the last 7 and 30 days, or all time. Nearby repeated events and related VPN changes form expandable groups retaining each event's time and severity. Manual actions remain separate, and copied entries remain redacted.
- Previous diagnostics no longer count as current when their state or profile context changes. A context-matched result displays its check time.

### Settings and setup

- Oversized new profile submissions and malformed new HTTPS probe URLs are rejected before saving. Existing profile loading and WFP rule planning are unchanged.
- Setup preserves an explicit language choice during delayed initialization, prevents a duplicate application launch and allows Close to be retried separately.
- Updated help explains the confirmed-protection gate for reopening apps, emergency release and the limitations of VPN server binding.
- ZIP preparation rejects incompatible Windows names and path conflicts, prevents archive self-inclusion and supports large ZIP64 entries. Package verification cross-checks source and component versions, the SBOM, build metadata and the tag if present, and checks for required executables in the archive.

**Verification limits:** unsigned on Windows. Automated tests and isolated browser scenarios do not establish installed Windows behaviour, successful VPN interruption handling or the absence of network leaks. See `TEST_RESULTS.md`.

## 1.4.1 — local candidate

- Tab and Shift+Tab stay within the active dialog. Closing onboarding restores focus to an available control and prevents the departing overlay from intercepting keyboard input.
- The installer and Windows archive include offline help pages and artwork. Links in the shipped copies account for their location. The standalone test report can be read without companion files.

## 1.4.0 — local engineering build

- Losing the route cancels unfinished policy verification; stale probe results cannot restore the old success state.
- Expired IPC requests do not start a state change. Reconnection invalidates sample evidence; process attribution accounts for process identity. Reopening closed apps requires confirmed protection.
- Bubble-binding confirmation and exact WFP condition readback are hardened. New profiles use a two-second hold by default.
- Setup distinguishes partial registration and shortcut failures, explains them and offers a retry. Rollback preserves the previous service running state.
- App, CLI and report states distinguish verified rules, missing evidence and dry-run mode. Unknown emergency recovery outcomes do not trigger an automatic retry.
- Release checks cross-check contents, metadata and source provenance; documentation describes limitations more accurately. A stable release requires acceptance on a separate Windows test system.

## 1.3.3 — in development

- Fixed protection restoration at Windows startup. VPN clients and system components are removed from automatically learned bubble files before rules are applied.
- Helper processes are checked by executable path and creation time so reused process identifiers cannot attach older unrelated processes to a selected app.
- The window identifies VPN or Nullora files that must stay outside a bubble. App cards also reflect whether their rules have been verified.

## 1.3.2 — in development

- Each app gets its own filter rules. The status shows whether the active rules could be checked.
- Diagnostics checks the addresses of the actual HTTPS connection. The result shows the probe host without query parameters.
- Fixed error handling for protection changes and saved settings. The service bounds client I/O, and setup checks that the registered service matches the expected installation.
- The package links its files, source commit and checksums in one manifest. Packaging verifies the archives and release contents before delivery.

## 1.3.1

- Official builds are distributed through GitHub Releases with SHA-256 checksums, matching source and license notices.
- Updated the installation, recovery and private security reporting instructions. The privacy policy explains how the project handles support requests.

## 1.3.0

- Nullora lists the apps it closed during a VPN outage. Once protection is back, you can reopen selected apps or all available apps.
- If an app stays open during emergency release, Nullora keeps the restrictions in place and offers a manual close or an administrator retry.
- Setup now lets you choose its animation level. Automatic is the default. Update review shows both versions and confirms that settings will be kept.
- Export selected bubbles, settings and appearance in one profile. Preview colors before saving. Manrope is now available.
- Diagnostics distinguish active tunnels from Windows proxy settings. INCY and v2RayTun appear in the known clients list.

## 1.2.3

- When an app update removes an old executable, Nullora retries the bubble rules with the files still available.
- Removing an app from a bubble refreshes the rules for the remaining apps and resumes processes that are no longer in scope.

## 1.2.2

- The shield and its orbits are larger on Home in regular and compact windows. The caption and actions remain visible without scrolling.

## 1.2.1

- The service restores rules for known app paths before checking connectivity. The notification-area icon starts before the main window after sign-in. You can turn off the icon's startup in General Settings.
- When the VPN drops in Bubbles mode, restrictions apply to selected apps. Closing apps and their helper processes on a disconnect now requires a hold to enable.
- The red Emergency release button shows hold progress. Buttons in the app and installer respond to hover and press, and a highlight follows the pointer on primary actions.
- Bubble switches settle into place. Search responds to focus, menu items appear in sequence and a checkmark confirms a successful copy.
- The counter on Home rolls when the bubble count changes. Checkboxes animate in the installer and first-run wizard.
- Inter is the default in the app and installer. Golos Text, Onest and the Windows font are available in Appearance.

## 1.1.1

- In the compact navigation bar, the highlight slides to the selected page. Icons lift on hover.
- The quick VPN check on Home animates its progress and shows a result icon.
- Journal entries smoothly reveal their details. Setup and the first-run wizard mark completed steps with checkmarks.
- Updated the libraries that read settings and app messages to include the latest security fixes.

## 1.0.1

- Home fits the window without scrolling. Whole PC and Emergency release sit next to the quick actions. The bubble list opens separately.
- Check on Home detects a VPN tunnel in Windows. The full check runs on its own page and shows what needs attention.
- Journal entries expand to explain the event and any change in protection status.
- About shows the animated Nullora mark. The team cards and document links have a new layout.
- The app and installer use Golos Text. Onest and the Windows font are available in the app. Setup follows the Windows theme by default and lets you choose another.

## 0.2.0

### Window and first launch

- Added the shared particle effect in the app and setup, fixed settings navigation and improved text wrapping in compact windows.
- Improved the app selection step. Enlarged secondary text and recovery instructions.
- The app and installer open in English on first launch. Appearance settings offer a custom accent and window tint. Compact windows keep the caption clear of the main heading and animate the bottom navigation on hover.
- Added team credits under About. The mini window keeps status and quick actions visible and restores the previous size from the title bar.
- The bubble app picker scrolls, long names and paths have separate lines, and the action menu fits inside the window. Contributor cards use the available width.
- Save appearance settings in a separate JSON file to use on another computer. When the window is hidden, a Windows notification about a problem opens the relevant page in Nullora.

### Protection and data
- Protection controls are available to the Windows account granted access by setup and suitably elevated administrators.
- Added network check information, version, SHA-256, signatures and history clearing under Safety.
- External connectivity checks can be turned off. Protection wording now reflects the scope of the evidence.
- The integrity check detects changes to the active rules even when their count stays the same. Nullora replaces its own rules in a single operation when switching protection modes.
- Whole PC mode restricts direct connections from Windows services and apps. The user can set specific VPN connections by address, port and protocol.
- Home offers emergency release with hold-to-confirm. It closes the running bubble apps before removing restrictions. The recovery step in the setup wizard includes a practice button.
- Whole PC and Emergency release are at the top of Home. Whole PC setup can show active TCP connections from recognized VPN clients so you can select the right one.
- Each app in a bubble shows whether rules apply to it. Check suggests a next step based on the current state. History adds search, filters and copying of matching entries, and Help covers more questions.
- Expand a bubble to see running processes and any rules that still need confirmation. Whole PC can check for the tunnel and VPN executables before enabling protection. After emergency release, you can review which apps closed and check for a system VPN tunnel even if the service had to stop.
- Build and preview short or full support reports in History or Safety. About can check for stable releases manually in builds with a configured release source.

### Setup and release materials

- Setup guides you through the license, consent, desktop shortcut and final confirmation. The shield and progress indicator animate while setup runs. The completion screen appears once the operation finishes.
- You can opt to show the Nullora icon when you sign in to Windows, in setup or under Settings → General.
- Setup preserves settings and history during an update. Removal lets you choose whether to keep them. Emergency release leaves protection off until you turn it on again.
- Release preparation includes a software component inventory, notices, dependency source and checksums.

When updating from 0.1.0, review the program list in your bubbles and the Windows account you use to open Nullora. The release guide and test record cover the remaining verification. [Verifying a download](docs/RELEASE.md) · [Test results](security/TEST_RESULTS.md).

## 0.1.0

First local Windows build with setup, selected app groups, event history and an installer.
