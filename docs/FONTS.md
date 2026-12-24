# Typography Lab fonts

Nullora includes a fixed catalog of twelve licensed typefaces and a generic system option. The default continues to use the original legacy UI typography. Typography Lab is an explicit, local preference; it does not change Windows fonts, network rules or the protection service.

## Catalog and roles

| Typeface | Availability | Supported Lab roles |
| --- | --- | --- |
| Inter 4.1 | Existing bundled | Body/UI, heading, reader |
| Golos Text | Existing bundled | Body/UI, heading, reader |
| Onest | Existing bundled | Body/UI, heading, reader |
| Manrope | Existing bundled | Body/UI, heading, reader |
| Source Sans 3 | New bundled | Body/UI, heading, reader |
| Rubik | New bundled | Body/UI, heading, reader |
| Exo 2 | New bundled | Noncritical heading |
| IBM Plex Sans | Optional, manual download | Body/UI, heading, reader |
| Nunito Sans | Optional, manual download | Body/UI, heading, reader |
| Montserrat | Optional, manual download | Noncritical heading |
| Literata | Optional, manual download | Noncritical heading |
| JetBrains Mono | Optional, manual download | Technical/monospace |
| System | Generic local fallback, not distributed | Body/UI, heading, reader, monospace |

Heading/display, reader and monospace roles are deliberately scoped. Critical Home status, emergency actions, title bar/navigation and other critical controls retain established typography and sizing. Role scale applies only to designated readable, wrapping or scrollable surfaces; it does not override the application's separate zoom/accessibility setting or alter hold timing. The generic system option is not a verified exact font face.

## Source and licenses

The immutable manifest is `crates/nullora-ui/ui/fonts/catalog.json`. For each redistributed or optionally downloadable font it records the exact source revision and URL, byte length, SHA-256, license filename, license byte length and SHA-256, supported roles and original variable-font axes. The five optional font binaries are **not** bundled with the installer or source UI; their original license texts are included.

- Inter is the existing unmodified WOFF2 from [Inter 4.1](https://github.com/rsms/inter/releases/tag/v4.1); the existing exact binary was decoded to verify its cmap and variable-font axes.
- The other eleven licensed fonts come from [Google Fonts at commit `99c71a05dd6b9e1224bd42d3ecef52ad91f72f65`](https://github.com/google/fonts/tree/99c71a05dd6b9e1224bd42d3ecef52ad91f72f65/ofl). The three previously bundled Google Fonts and all eight new files were verified against the exact upstream file bytes. Unmodified TTF binaries and the original OFL notices are used; shortening the local filenames does not change the fonts or their internal names.
- All twelve typefaces are under the SIL Open Font License 1.1. Copyright and any Reserved Font Names remain in their corresponding original `*-OFL.txt` notices. These notices accompany the catalog; the release's third-party licenses archive preserves them. For the license text and conditions see [SIL Open Font License](https://openfontlicense.org/open-font-license-official-text/).

The inspected cmap of every one of the twelve files includes printable ASCII, Russian Cyrillic including Ё/ё, digits, №, ₽, typographic quotation marks, dashes, ellipsis and nonbreaking space. Other symbols or languages may use a system fallback; we do not claim complete Unicode coverage. Axis ranges are verified from the font's own fvar table (not inferred from a marketing label). Lab offers supported weight choices only; it does not expose arbitrary variable axes.

## Optional cache and activation

Optional downloading requires an explicit user action and a known catalog ID. The native source uses fixed commit-pinned HTTPS font URLs and checks the expected size, format and SHA-256 before storing the font in the app-owned cache. The renderer never fetches a remote CSS/font URL. It reads a bundled file or verified cache bytes using a known ID, checks the exact SHA-256 again, and loads a browser-scoped `FontFace` from the byte buffer. Explicit Apply verifies that the exact face is loaded for the requested supported weight. The system option is reported separately, not as verified font bytes.

Changing preferences while a face is loading cannot activate a stale selection. An unavailable, corrupt or unverified file falls back to the established family for that role. Preview loads remain scoped to the name used by the specimen; downloading or previewing a font alone does not apply the role. No font is installed into the operating system. There is no automatic request, retry loop or arbitrary font URL.

---

## Кратко по-русски

В каталоге 12 лицензированных гарнитур и системный вариант. Семь шрифтов встроены; пять загружаются только по явной команде. Декоративные гарнитуры применяются только к обычным заголовкам, а моноширинный шрифт — к техническому тексту. Аварийные функции, статус главной страницы, навигация и критические размеры сохраняют привычную читаемую типографику. При отсутствии или повреждении файла используется безопасный исходный шрифт; установка шрифтов в Windows не производится. Источники, размеры, контрольные суммы, роли и лицензионные сведения записаны в неизменяемом каталоге `crates/nullora-ui/ui/fonts/catalog.json`.

## Source checkout note (Windows)

The catalog pins the exact upstream license bytes, including their original line endings. A fresh checkout of this version or the matching source ZIP preserves them via `.gitattributes`. When upgrading an existing Git checkout from pre-1.11 with automatic CRLF conversion, the four existing OFL notices may retain old working-tree CRLF bytes even though their index blobs are correct. If a license hash check fails, use a fresh checkout/worktree or restore the exact tracked notice bytes after preserving any local changes; do not normalize the licenses, replace their hashes, or disable verification. The published Windows package has independently verified original license bytes.
