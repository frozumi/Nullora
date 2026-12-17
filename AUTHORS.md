# Команда Nullora

Nullora объединяет разработку сетевой защиты и дизайн приложения для Windows. Здесь описано, за какие части проекта отвечают авторы. В самом приложении этот список есть в разделе «О программе».

## Veyl Github · основатель и руководитель проекта

Создал Nullora и определяет, как она развивается. Veyl Github проектирует интерфейс, работает над анимацией и программирует новые возможности. В его зоне ответственности сетевые механизмы защиты и то, как они связаны с настройкой пузырей, проверкой подключения и управлением из окна.

При работе над интерфейсом уделяет внимание повседневным действиям. Статус защиты должен читаться сразу, а если VPN отключился, из окна должно быть понятно, где посмотреть подробности и как восстановить доступ.

## foreveryoung · разработчик механизмов защиты

Разрабатывает сетевые правила для выбранных программ и логику пузырей. Работает над поведением защиты при обрыве и восстановлении VPN. Его работа также включает разбор случаев, когда приложение может выйти в сеть в обход настроенных ограничений, и усиление защиты в этих ситуациях.

## west1k · дизайнер, аниматор и автор логотипа

Создал логотип Nullora, в котором силуэт щита объединён с призраком. Образ рассчитан и на большой экран, и на маленький значок Windows. west1k разрабатывает визуальный стиль и анимацию проекта. В его работе движение помогает прочитать смену состояния, а оформление остаётся спокойным и узнаваемым.

## Авторские права и условия распространения

Код Nullora распространяется на условиях [GPL-3.0-or-later](LICENSE). С согласия west1k оригинальный логотип, графика и анимации, которые он создал для Nullora, распространяются под той же лицензией вместе с исходниками и сборками. [Название и знак](TRADEMARK.md) · [Руководство для участников](CONTRIBUTING.md)

## Благодарности и сторонние компоненты

В работе над Nullora команде помогал Claude от Anthropic.

Спасибо сопровождающим Rust, Tauri и открытых библиотек, на которых работает Nullora, а также пользователям, которые присылают описания проблем и обезличенные результаты проверок. Права авторов сторонних компонентов и условия их лицензий описаны в комплекте поставки. [Сторонние компоненты](THIRD_PARTY_NOTICES.md).

---

# The Nullora team

Nullora brings together network protection development and the design of a Windows application. This page describes what each contributor works on. The same credits appear under About in the app.

## Veyl Github · founder and project lead

Created Nullora and leads its development. Veyl Github designs the interface, works on its animation and programs new features. His responsibilities include network protection and how it connects to setting up bubbles, checking your connection and managing the app.

His design work centers on everyday decisions. Protection status should be easy to spot, and after a VPN drop the app should show where to read the details and how to get back online.

## foreveryoung · protection developer

Develops network rules for selected programs and the logic behind bubbles. His work covers protection during VPN drops and reconnects. He also studies cases where an app could reach the network outside its configured restrictions and improves protection for those cases.

## west1k · designer, animator and logo creator

Created the Nullora logo, pairing a shield silhouette with a ghost. The mark is designed to work on a large screen and as a small Windows icon. west1k develops the visual style and animation. His use of motion makes status changes easier to recognize while keeping the design calm.

## Copyright and distribution terms

Nullora's code is distributed under [GPL-3.0-or-later](LICENSE). With west1k's consent, the original logo, artwork and animations he created for Nullora are distributed under the same license with the source and builds. [Name and mark](TRADEMARK.md) · [Contribution guide](CONTRIBUTING.md)

## Acknowledgments and third-party components

The team used Anthropic’s Claude as a development assistant for Nullora.

Thank you to the maintainers of Rust, Tauri and the open-source libraries behind Nullora, and to users who share clear bug reports and redacted results. Third-party authors' rights and license terms are described in the distribution. [Third-party components](THIRD_PARTY_NOTICES.md).
