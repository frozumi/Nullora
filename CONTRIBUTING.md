# Как помочь Nullora

Начните с задачи, которую должен выполнить пользователь, и опишите текущий результат. Исправление текста, перевод или проверка конкретной конфигурации тоже полезны. Если вы обнаружили уязвимость, отправьте её описание приватно. [Поддержка](SUPPORT.md) · [Безопасность](SECURITY.md).

## Подготовка изменений

1. Соберите проект по руководству и убедитесь, что исходный сценарий воспроизводится. Для изменений интерфейса проверьте обычное и компактное окно, а для перевода — оба языка. [Сборка](docs/BUILD.md).
2. Если меняется поведение, добавьте тест на исправляемый случай. Автотесты должны работать без внешних запросов и без изменения сетевых правил реального компьютера. Сценарии с реальным VPN проверяются отдельно. [Испытания](docs/TESTING.md).
3. Запустите проверки из руководства по сборке. В запросе на слияние укажите, что видит пользователь, как это проверить и какие сценарии остались открытыми.
4. Подтверждайте происхождение новых вкладов командой `git commit -s`. Строка `Signed-off-by` фиксирует, что вы вправе передать изменение на условиях указанной лицензии. Ваше имя и адрес из подписи входят в историю публичных коммитов. Подтверждения для уже внесённых работ согласуются с авторами отдельно. Для заголовков используйте принятую схему Conventional Commits, например `fix:` или `docs:`. [Developer Certificate of Origin 1.1](https://developercertificate.org/).

## Перевод и зависимости

Сверяйте смысл русских строк с английскими. Особенно внимательно проверяйте подписи состояний, предупреждения и подтверждения паузы, карантина и аварийного снятия правил. Места для переменных должны совпадать в двух языках. Перечень допустимых лицензий проверяется через `cargo deny`. При добавлении зависимости укажите, для чего она нужна и какие уведомления требуется включить. [Сторонние компоненты](THIRD_PARTY_NOTICES.md).

---

# Contributing to Nullora

Start with the task the user wants to complete and describe the current result. Editing documentation, translating a label or testing a particular configuration all help. Report vulnerabilities privately. [Support](SUPPORT.md) · [Security](SECURITY.md).

## Preparing a change

1. Build the project and confirm you can reproduce the starting behavior. For interface changes check the normal and compact windows. For translation changes check both languages. [Build guide](docs/BUILD.md).
2. Add a regression test when changing behavior. Automated tests should need no external requests and should leave the computer's actual network rules alone. Test live VPN scenarios separately. [Testing guide](docs/TESTING.md).
3. Run the checks in the build guide. In the pull request describe what the user sees, how to verify it and which cases are still open.
4. Use `git commit -s` to sign off new contributions. The `Signed-off-by` line records your right to submit the change under the stated license. The name and email from your sign-off become part of the public commit history. Permissions for earlier work are confirmed with its authors separately. Use Conventional Commits subjects such as `fix:` or `docs:`. [Developer Certificate of Origin 1.1](https://developercertificate.org/).

## Translations and dependencies

Use English as the reference for Russian copy. Pay particular attention to statuses, alerts and confirmations for pause, quarantine and emergency release. Placeholders must agree across both languages. The allowed dependency licenses are checked with `cargo deny`. For a new dependency, explain why it is needed and what notices must be included. [Third-party components](THIRD_PARTY_NOTICES.md).
