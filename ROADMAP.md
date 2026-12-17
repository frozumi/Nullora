# Направления развития

Порядок работ определяется результатами проверок и сообщениями пользователей. Страница описывает намеченные направления. За составом конкретной версии следите по журналу изменений. [Изменения](CHANGELOG.md).

| Направление | Что должно быть понятно по результату |
| --- | --- |
| Проверка при реальном обрыве VPN | Какие версии Windows, VPN и сетевые сценарии были проверены, когда выбранная программа теряет связь и когда снова получает доступ |
| Совместимость | Для каких конфигураций подтверждён системный туннель и где поведение ещё предстоит проверить |
| Восстановление после сбоя | Как вернуть связь после перезапуска, выхода из сна или остановки службы с сохранением выбора пользователя |
| Подлинность выпуска | Как узнать издателя, сверить подпись и контрольные суммы и сопоставить файл с результатами его испытаний |

## Что влияет на порядок работ

Разбор случая начинается с того, что можно повторить и измерить. Например, сведения о VPN, версии Windows и результате до и после смены сети полезнее общего описания «перестало подключаться». Предложения об интерфейсе также можно присылать как короткий сценарий с желаемым результатом. [Поддержка](SUPPORT.md) · [Результаты испытаний](security/TEST_RESULTS.md).

---

# Roadmap

Testing and user reports guide the order of work. This page describes the areas to investigate. The changelog covers the contents of individual versions. [Changelog](CHANGELOG.md).

| Area | What the result should explain |
| --- | --- |
| Live VPN interruption | Which Windows and VPN versions and network scenarios were observed, when a selected app loses access and when it gets it back |
| Compatibility | Which configurations have a verified system tunnel and where behavior still needs testing |
| Recovery after a failure | How users can get back online after a restart, wake or service stop while keeping their settings |
| Release authenticity | How to identify the publisher, verify the signature and checksums, and match the file with its test results |

## What guides the work

A case starts with a result that can be observed and repeated. For example, the VPN name, Windows version and behavior before and after a network change are more useful than “won't connect.” Interface suggestions can follow the same format: what you were trying to do and the result you wanted. [Support](SUPPORT.md) · [Test results](security/TEST_RESULTS.md).
