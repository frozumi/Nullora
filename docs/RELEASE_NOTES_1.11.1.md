# Nullora 1.11.1 for Windows x64

## Исправления

- Исправлен пустой экран установщика 1.11.0: в сборке не хватало файла, необходимого для отображения заголовка и кнопки «Далее».
- Сборка проверяет цепочку импортов JavaScript до упаковки интерфейса.
- Справка о значках приложений и шрифтах теперь входит в установщик, а не только в ZIP. Поведение VPN и правил защиты не менялось.

- При неполных данных от службы пузырь и весь ПК больше не помечаются как защищённые.

## Changes

- Fixed the blank Windows Setup window in 1.11.0. Setup now includes the required motion policy module and verifies the startup dependency graph before packaging.
- Restored locally referenced help for application icons and fonts in the installer. VPN and protection behavior is unchanged.

- Missing or malformed service evidence no longer shows a bubble or the whole PC as protected.

## Download

Use **Nullora-1.11.1-Setup-x64.exe**. Check **SHA256SUMS.txt** before running the installer. This is a patch for the 1.11 series, not a feature upgrade from a newer series.
