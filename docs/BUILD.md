# Сборка Nullora

Это руководство для тех, кто собирает Nullora из исходников или проверяет соответствие материалов готовому выпуску. Если вам нужен установщик, начните с руководства по проверке загрузки. [Проверка выпуска](RELEASE.md).

## Что понадобится

- Windows x64, Rust 1.92 или новее для `x86_64-pc-windows-msvc` и Visual Studio Build Tools с компонентом «Разработка классических приложений на C++» и Windows SDK.
- PowerShell 7 и Python 3.11 или новее для создания архивов и перечня компонентов. Node.js нужен для тестов интерфейса.
- Microsoft Edge WebView2 Runtime для открытия готовых окон.

Файл `Cargo.lock` закрепляет версии зависимостей. Архив исходников для выпуска включает копии соответствующих пакетов и настройку Cargo на локальные исходники. При сборке из чистого Git checkout Cargo сначала получает зафиксированные зависимости. Скачивания Windows SDK, Rust и WebView2 относятся к установке инструментов.

## Команды

### Быстрая проверка проекта

Запускайте команды в корне исходников. Сначала пройдут автотесты Rust и интерфейса. Последняя команда соберёт готовый комплект.

```powershell
cargo test --workspace --locked
node --test crates/nullora-ui/tests/
.\packaging\build-release.ps1
```

Файлы программы, установщик, архив исходников, лицензии, перечень компонентов и SHA-256 появятся в `dist/<версия>`. Для уже распакованного архива исходников Cargo может работать с его локальными зависимостями. Используйте `cargo test --locked --offline --workspace`, чтобы проверить это.

Для сравнения сборок используйте одинаковые версии компилятора и Windows SDK. В `BUILD-INFO.json` указаны версии инструментов, дата сборки и коммит, если исходники привязаны к нему. Скрипт использует дату из метаданных исходного архива. Для самостоятельной сборки её можно задать переменной `SOURCE_DATE_EPOCH` в секундах с начала эпохи Unix. Контрольные суммы результатов сборки сравнивайте до цифровой подписи.

Если рядом запущена предыдущая сборка, укажите отдельную папку, например `-OutputDirectory .\dist\1.3.1`. Так новые файлы можно проверить рядом с прежними.

Для разработки достаточно команды `cargo build --locked`. Инсталлятор, готовый к использованию, собирается скриптом выпуска после сборки и проверки вложенных файлов. Тесты не устанавливают службу Windows.

В комплекте выпуска служба и консольная утилита используют статическое связывание MSVC runtime. Скрипт упаковки дополнительно проверяет, какие библиотеки запрашивают готовые EXE. WebView2 остаётся обязательным для пользовательского окна.

## Если сборка остановилась

При ошибке компоновщика проверьте Windows SDK и установленный набор C++ Build Tools. Если Cargo не находит зависимости без интернета, убедитесь, что рядом с исходниками есть каталог зависимостей из архива выпуска. Если собранное окно не открывается, проверьте наличие установленной среды WebView2 и запишите текст ошибки. [Поддержка](../SUPPORT.md).

---

# Building Nullora

This guide is for building Nullora from source or checking how the source matches a release. If you need the installer, start with the download verification guide. [Release verification](RELEASE.md).

## Prerequisites

- Windows x64, Rust 1.92 or newer for `x86_64-pc-windows-msvc`, and Visual Studio Build Tools with Desktop development with C++ and the Windows SDK.
- PowerShell 7 and Python 3.11 or later to produce archives and the component inventory. Node.js is needed for interface tests.
- Microsoft Edge WebView2 Runtime to open the built windows.

`Cargo.lock` pins dependency versions. The release source archive includes copies of the corresponding packages and Cargo configuration for these local sources. When building from a plain Git checkout, Cargo first fetches the locked dependencies. Obtaining the Windows SDK, Rust and WebView2 is part of installing the tools.

## Commands

### Check the project and create a bundle

Run these commands from the source root. The first two run the Rust and interface tests. The last creates the release bundle.

```powershell
cargo test --workspace --locked
node --test crates/nullora-ui/tests/
.\packaging\build-release.ps1
```

Application files, setup, source, licenses, the component inventory and SHA-256 will be written to `dist/<version>`. Cargo can use the local dependencies from an extracted source archive. Run `cargo test --locked --offline --workspace` to check this.

Use the same compiler and Windows SDK versions when comparing builds. `BUILD-INFO.json` records tool versions, the build date and the commit when the source is tied to one. The script uses the date recorded in the source archive. For a build from a checkout, set `SOURCE_DATE_EPOCH` to the desired date as a Unix timestamp in seconds. Compare checksums before signing the binaries.

For development, use `cargo build --locked`. The release script builds and verifies the files embedded in the ready-to-use installer. Tests do not install the Windows service.

The release service and command-line utility link the MSVC runtime statically. Packaging also checks the executable import tables. The window still requires WebView2.

### Diagnose a failed build

If a previous build is running, choose a separate folder with `-OutputDirectory .\dist\1.3.1`. That lets you check the new files alongside the previous build.

For linker errors, check the Windows SDK and C++ Build Tools installation. If offline Cargo cannot find a dependency, check that the source archive's dependencies directory is present. If a compiled window will not start, verify the installed WebView2 runtime and keep the error message. [Support](../SUPPORT.md).
