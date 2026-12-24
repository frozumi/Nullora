# Сторонние компоненты

Редакция от 22 декабря 2026 г. Применяется к Nullora 1.13.0.

Лицензия проекта относится к коду Nullora. Лицензии сторонних компонентов продолжают действовать для соответствующих материалов. К каждому комплекту сборки относятся три файла рядом с загрузкой.

| Файл | Содержимое |
| --- | --- |
| `Nullora-<версия>-LICENSES.zip` | Лицензионные тексты и уведомления из копий зависимостей этой сборки, сгруппированные по пакету и версии |
| `Nullora-<версия>-SBOM.cdx.json` | Список программных компонентов в формате CycloneDX |
| `Nullora-<версия>-source.zip` | Исходники Nullora, инструкции сборки и материалы зависимостей для соответствующей сборки Windows |

Nullora включает локальные шрифты Inter, Golos Text, Onest, Manrope, Source Sans 3, Rubik и Exo 2 под лицензией SIL Open Font License 1.1. Дополнительно пользователь может явно загрузить IBM Plex Sans, Nunito Sans, Montserrat, Literata и JetBrains Mono из фиксированной ревизии Google Fonts. Эти пять файлов не входят в сборку. Архив `LICENSES.zip` содержит оригинальные тексты лицензий всех двенадцати семейств и сведения о каталоге; SBOM отличает встроенные компоненты от необязательных загрузок. [Происхождение, размеры, контрольные суммы и лицензии шрифтов](docs/FONTS.md).

SVG-иконки Discord, Google Chrome, Telegram, Visual Studio Code и Firefox взяты из коллекции [SVG Logos, фиксированная ревизия](https://github.com/gilbarbara/logos/tree/875d71c5a8e4aa90a33f8b3ea15b8945de9cc183) с посвящением CC0 1.0; исходный текст лицензии включён вместе с файлами. Товарные знаки принадлежат их владельцам. Иконки обозначают приложения в списке, не подтверждают подлинность исполняемых файлов и не означают партнёрство или одобрение Nullora. Логотип Firefox является товарным знаком Mozilla.org в США и других странах. [Происхождение файлов и контрольные суммы](docs/APP_ICONS.md).

## Как найти лицензию конкретного компонента

Откройте перечень компонентов соответствующего выпуска и найдите имя и версию пакета. В архиве лицензий найдите папку с той же версией. Если одного текста оказалось мало, в исходниках выпуска есть материалы соответствующего пакета. Для распространения своей сборки сверяйте документы со своими зависимостями и соблюдайте условия каждого компонента. [Руководство по выпуску](docs/RELEASE.md).

Для MPL-2.0 доступен соответствующий исходный код этих компонентов в архиве исходников и в оригинальной версии пакета, указанной в перечне. Раздел о лицензиях в файле самого компонента сохраняет дополнительные разрешения и уведомления. [Документация Mozilla по MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

Файлы Microsoft Edge WebView2 Runtime распространяет Microsoft по своим условиям. Nullora использует установленную среду. Файлы системного шрифта Windows в пакет не включены. См. [WebView2 Runtime и условия Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) и [название и знак Nullora](TRADEMARK.md).

---

# Third-party components

Revision dated December 22, 2026. Applies to Nullora 1.13.0.

The project license applies to Nullora code. Third-party licenses continue to apply to their respective materials. Three files accompany each build.

| File | Contents |
| --- | --- |
| `Nullora-<version>-LICENSES.zip` | License texts and notices from the dependencies used in this build, grouped by package and version |
| `Nullora-<version>-SBOM.cdx.json` | The software component inventory in CycloneDX format |
| `Nullora-<version>-source.zip` | Nullora source, build instructions and dependency materials for the corresponding Windows build |

Nullora bundles Inter, Golos Text, Onest, Manrope, Source Sans 3, Rubik and Exo 2 under the SIL Open Font License 1.1. The user may explicitly download IBM Plex Sans, Nunito Sans, Montserrat, Literata and JetBrains Mono from a pinned Google Fonts revision. These five font binaries are not included in the build. The `LICENSES.zip` archive contains the original licenses for all twelve families and catalog provenance; the SBOM distinguishes bundled components from optional downloads. [Font origins, sizes, hashes and licenses](docs/FONTS.md).

SVG app marks for Discord, Google Chrome, Telegram, Visual Studio Code and Firefox are bundled from [the pinned SVG Logos collection](https://github.com/gilbarbara/logos/tree/875d71c5a8e4aa90a33f8b3ea15b8945de9cc183) under its CC0 1.0 dedication; the original license text accompanies the files. Trademarks remain the property of their respective owners. These icons identify apps in a list; they do not verify executables or imply endorsement or affiliation. The Firefox logo is a trademark of Mozilla.org in the U.S. and other countries. [File provenance and checksums](docs/APP_ICONS.md).

## Finding a component license

Open the inventory for the relevant release and look up the package name and version. Find the folder for the same version in the notices archive. The release source archive includes the package material if you need more context. If you distribute your own build, match the notices to your dependency versions and follow each component's license. [Release guide](docs/RELEASE.md).

For MPL 2.0 components, the corresponding source is available in the source archive and from the original package version identified in the inventory. The component's own license files retain its additional permissions and notices. [Mozilla's MPL 2.0 guidance](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

Microsoft distributes the Microsoft Edge WebView2 Runtime under its own terms. Nullora uses the installed runtime. Windows system font files are not included in the package. See [Microsoft WebView2 Runtime and terms](https://developer.microsoft.com/microsoft-edge/webview2/) and [use of the Nullora name and mark](TRADEMARK.md).
