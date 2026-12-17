# Сообщения об уязвимостях

Используйте этот порядок, если есть риск обхода настроенной защиты или получения доступа к данным из другой учётной записи. Обычные вопросы об интерфейсе, совместимости и установке можно разобрать с командой проекта по руководству поддержки. [Поддержка](SUPPORT.md).

## Куда написать

Откройте **Security → Report a vulnerability** в [официальном репозитории Nullora](https://github.com/frozumi/Nullora/security). Сообщение получит команда проекта. Если этот способ недоступен, запросите приватный контакт через [поддержку](SUPPORT.md#приватный-контакт). Подробности и файлы отправляйте после перехода в приватное обращение. [Приватные сообщения GitHub](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)

## Какие версии получают исправления

| Версия | Состояние |
| --- | --- |
| Последний стабильный выпуск из GitHub Releases | Получает исправления безопасности |
| Предыдущие выпуски | Архивные сборки |

## Что приложить

- Версию Nullora, версию Windows и название VPN-клиента.
- Краткое описание ожидаемого и наблюдаемого поведения. Уточните режим проверки и повторяется ли проблема.
- Минимальный обезличенный журнал или снимок, если он поможет понять проблему. Уберите секреты и идентификаторы до отправки.

Пожалуйста, проверяйте только на своей системе или в согласованной тестовой среде. Не нужны реальные аккаунты или данные третьих лиц. Если нужен дополнительный пример, договоритесь о его безопасной передаче приватно.

В первом сообщении обычно достаточно версии, наблюдаемого результата и краткого объяснения возможного влияния. Если у вас сохранились подробные материалы, согласуйте приватный канал обмена перед отправкой. [Как подготовить обезличенное обращение](SUPPORT.md).

## После получения

Сопровождающий по возможности подтвердит получение и уточнит данные для проверки. Срок ответа и исправления зависит от доступности сопровождающего и сложности проблемы. Подтверждённое затрагивание релизов будет опубликовано после согласования раскрытия. Состояние проверок и границы защиты приведены в [модели угроз](docs/THREAT_MODEL.md). Если сейчас нужен доступ к сети, воспользуйтесь [инструкцией по восстановлению](docs/RECOVERY.md).

---

# Reporting security issues

Use this process if you observe a potential way around configured protection or access to controls or data from another account. For ordinary questions about the interface, compatibility or installation, use the support guide. [Support](SUPPORT.md).

## Where to report

Open **Security → Report a vulnerability** in the [official Nullora repository](https://github.com/frozumi/Nullora/security). The project team receives your report. If this option is unavailable, [ask for a private contact](SUPPORT.md#private-contact) through support. Share details and attachments once you have a private channel. [GitHub private reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)

## Supported versions

| Version | Status |
| --- | --- |
| Latest stable GitHub release | Receives security fixes |
| Earlier releases | Archived builds |

## What to include

- Your Nullora version, Windows version and VPN client name.
- A short description of the expected and observed behavior, including the test mode and whether the issue repeats.
- A minimal, redacted log or screenshot if it helps explain the problem. Remove secrets and identifiers before sending.

Please test only on your own system or in an agreed test environment. Real accounts and data belonging to other people are unnecessary. If another example is needed, agree on a safe private transfer first.

A first message can usually focus on the version, observed result and possible impact. Agree on a private way to share any detailed material you kept. [Preparing a redacted report](SUPPORT.md).

## After you report

The maintainer will acknowledge the report and ask for verification details where possible. Response and resolution times depend on availability and the issue. Confirmed impact on releases will be published after coordinated disclosure. See the [threat model](docs/THREAT_MODEL.md) for what has been tested and protection limits. If you need connectivity now, see [emergency recovery](docs/RECOVERY.md).
