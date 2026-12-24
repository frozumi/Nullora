# Ограничения и отказ от гарантий

Редакция от 22 декабря 2026 г. Применяется к Nullora 1.12.0.

Откройте этот документ, когда хотите понять, что означает статус защиты и на какие условия распространяется лицензия. Если прямо сейчас нужно вернуть подключение, начните с восстановления. [Аварийное восстановление](docs/RECOVERY.md).

## Ваши права

Код Nullora выпускается на условиях GNU General Public License версии 3 или любой более поздней версии, обозначение `GPL-3.0-or-later`. Этот документ объясняет назначение и риски программы. Права запускать, изучать, изменять и распространять код определяются [лицензией в комплекте](LICENSE). См. также [GPLv3, разделы 7 и 10](https://www.gnu.org/licenses/gpl-3.0.en.html).

## Что проверяет Nullora

Nullora ограничивает сетевой доступ выбранных программ или всего ПК в пределах Windows. Туннель, шифрование трафика и внешний IP-адрес обеспечивает отдельно подключённый VPN-клиент. В окне Nullora видно, какие ограничения действуют и что удалось проверить. Последняя проверка относится к контрольному запросу на конкретный адрес.

Пользователь отвечает за соблюдение применимого законодательства и условий сторонних сервисов. Эти пояснения сохраняют права, предоставленные GNU GPL.

Nullora не обещает анонимность, непрерывную защиту, отсутствие утечек, сохранность данных или бесперебойную работу Claude и других сервисов. На доступ к аккаунтам и их блокировку влияют правила и решения самих сервисов. VPN, поддерживаемая конфигурация и Nullora не гарантируют сохранение аккаунта и не изменяют договорённости пользователя с третьими лицами.

Если программа остаётся видимой в окне, пока её сетевые запросы ждут ответа, откройте «Проверку» и посмотрите состояние туннеля. Можно дождаться подключения или воспользоваться аварийным снятием правил. После изменения состава пузыря отдельно сверяйте список защищаемых приложений. [Границы защиты](docs/THREAT_MODEL.md).

## Когда могут возникнуть проблемы

- Ошибка при выборе туннеля, программа вне списка защиты или изменение её файлов после обновления могут затронуть ожидаемые ограничения.
- После обновления Windows или VPN, пробуждения от сна, смены сети или подключения второго VPN перепроверьте состояние в Nullora. Сторонние сетевые фильтры и антивирусы могут мешать работе приложения.
- Правила Windows могут ограничить доступ к интернету или локальной сети для выбранных программ либо всего ПК. В разделе [«Аварийное восстановление»](docs/RECOVERY.md) описано, как вернуть доступ.
- Принудительное завершение приложения может привести к утрате несохранённых данных. Если Windows или служба аварийно завершилась во время заморозки, отдельные приложения могут продолжить выглядеть зависшими. Сначала сохраните работу, где это возможно. Затем восстановите связь и при необходимости перезапустите затронутую программу.
- Экспериментальные сборки предназначены для проверки. При зависимости от стабильной связи сначала проверяйте конфигурацию на запасном устройстве или в отдельной Windows-среде.

## Гарантии, ответственность и поддержка

В пределах, допустимых применимым правом, программа предоставляется на условиях разделов 15–17 GPLv3. Авторы не дают гарантий пригодности для конкретной задачи и не принимают на себя обязательств по поддержке, срокам её оказания или выпуску обновлений. Обязательные права и средства защиты, установленные применимым законодательством, сохраняются.

Nullora — независимый проект. Названия Windows, Claude и VPN-клиентов приводятся, чтобы пользователю было проще понять назначение и границы совместимости. См. [правила использования названия и знака](TRADEMARK.md).

---

# Limitations and warranty disclaimer

Revision dated December 22, 2026. Applies to Nullora 1.12.0.

Use this document to understand what a protection status means and which license terms apply. If you need connectivity back now, start with recovery. [Emergency recovery](docs/RECOVERY.md).

## Your rights

Nullora code is available under the GNU General Public License version 3 or any later version, identified as `GPL-3.0-or-later`. This document explains the software's purpose and risks. The [included license](LICENSE) governs your rights to run, study, modify and redistribute the code. See also [GPLv3 sections 7 and 10](https://www.gnu.org/licenses/gpl-3.0.en.html).

## What Nullora checks

Nullora restricts network access for selected apps or the whole PC within Windows. A separate VPN client provides the tunnel, traffic encryption and public IP address. Nullora shows which restrictions are in effect and what it could verify. Its latest check covers a test request to a specific address.

Users are responsible for complying with applicable laws and third-party terms. These explanations preserve the rights granted by the GNU GPL.

Nullora makes no promises of anonymity, uninterrupted protection, freedom from leaks, data preservation, or uninterrupted operation of Claude or other services. Services set their own account and suspension rules. A VPN, a compatible configuration and Nullora neither guarantee continued account access nor change your agreements with third parties.

If an app stays visible while its requests wait for a response, open Check and review the tunnel status. You can wait for the connection or release the rules. After changing a bubble's contents, verify the list of protected apps separately. [Protection limits](docs/THREAT_MODEL.md).

## When problems can occur

- Choosing the wrong tunnel, leaving a program outside the protected list, or changes to its files after an update can affect the expected restrictions.
- Recheck Nullora's status after Windows or a VPN update, waking from sleep, switching networks, or connecting a second VPN. Third-party network filters and antivirus software can interfere with operation.
- Windows rules can restrict internet and local network access in the selected scope. See [Emergency recovery](docs/RECOVERY.md) to restore access.
- Forcibly closing an app can destroy unsaved work. If Windows or the service crashes while an app is suspended, the app may remain unresponsive. Save what you can, restore connectivity and restart the affected app if necessary.
- Experimental builds are intended for evaluation. If stable connectivity is important, first check your configuration on a spare device or in a separate Windows environment.

## Warranty, liability and support

To the extent permitted by applicable law, the software is supplied under GPLv3 sections 15–17. The authors make no warranty of fitness for a particular purpose and give no undertaking to provide support, meet a response time or issue updates. Mandatory rights and remedies under applicable law remain in effect.

Nullora is an independent project. The names Windows, Claude and names of VPN products help users identify the purpose and boundaries of compatibility. See [Use of the Nullora name and mark](TRADEMARK.md).
