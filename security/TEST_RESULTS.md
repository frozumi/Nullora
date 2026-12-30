# Nullora 2.0.0 Beta 3 / interaction checks

These checks used disposable browser contexts on Windows, with synthetic service responses, inert native calls and blocked external requests. The screenshots in the release guide are views of the production HTML, not photographs of an operating VPN. Do not treat them as traffic evidence.

- All 298 app JavaScript tests, 6 Setup JavaScript tests, 32 packaging fixtures, Rust formatting and offline locked compilation of the workspace test targets passed. The independent Control Center suite passed 45/45 scenarios.
- The critic exercised all ten direct routes in six language, window and contrast configurations: 60 route views and 600 center hit tests. The adaptive dock was measured in 80 layouts; compact target growth, edge dragging, keyboard restoration, ordering and save/reopen were tested. The actual 420 x 330 Mini preset and the shorter 380 x 320 viewport were tested at 130%. The left and right rails were checked across ten routes in both languages.
- Live Home received real-shaped synthetic observations on the same mounted surface: unavailable, previously seen adapter lost, stale/unknown, paused and recovering are not permanently painted as healthy. The same visible pose still carries meaning when motion is disabled. Repeated transitions do not stack notifications over Home; an unrelated action notice stays independent.
- Global Find and Settings results were checked for keyboard focus, actual hit target and lack of policy mutation. Inputs, dialogs, modifier chords and repeated key events do not trigger numeric page navigation.
- Motion Studio contains 77 named recipes, including 29 long signatures. Twenty-four new scores were checked at two rendered phases each (48 distinct frames); short and cinematic samples were distinguished. A guarded explicit caption close used a bounded fold only in the healthy, opt-in case; stale/unsafe, reduced-motion and ordinary closes dispatched immediately in the fixture. A later safety action cancels the optional fold, never the safety action.
- No test here installed the app, exercised an actual VPN or asserted full routing, firewall enforcement, privacy or leak protection. Earlier entries below concern their own named versions and do not expand Beta 3's verification scope.

---

# Nullora 2.0.0 Beta 2 / offline verification

### Neutral Dark revision

- Cloud Chromium headless with fixture-only IPC: 80 route views, 800 dock hits and 48 Home hits, plus an independent 18-state compact contrast gate testing rest, hover, keyboard focus, reduced/forced material and three viewport/zoom combinations. Minimum measured foreground/background contrast at actual dock glyphs: 8.32:1 in the regular tested palette. All urgent controls and ten destinations remained directly reachable. Light and wide Dark were pixel-identical when rechecking the compact-only fix.
- 282 JavaScript cases, 45 Control Center cases (with the six shell layouts repeated after the compact fix), 6 Setup and 7 first-run browser-only cases passed. Release-asset fixtures: Windows 32/32 before the dark-only changes; cloud thereafter 30 passed and two Windows-only skipped. No installer executable or VPN data-plane was tested for this final revision.

- Real frontend entry in isolated headless Edge with intercepted, synthetic IPC: all ten direct routes. Geometry pass: forty route views, 400 dock hit tests and 24 Home checks, including RU compact at 130%. Classic compatibility and 45/45 Control Center cases passed.
- First-run scenarios: 7/7. Setup wizard fixture: 6/6. Update Center preview: 4/4. Windows update metadata: 7/7 Rust unit tests. The 32 release-manifest and packaging checks exercise fixtures, not a signed release.
- Motion coverage includes five opt-in light sequences at three captured phases, distinct optical/temporal selections, and cancellation on critical commands or system accessibility changes.
- None of these checks installs the service, verifies a production VPN or measures per-app routing/leak prevention. Static application screenshots use synthetic data.

## Earlier Beta 1 / offline verification

25 December 2026. Source-level tests on Windows and isolated browser fixtures only. The new local catalog, restricted VLESS preparation, DPAPI vault, history retention and offline advice were exercised with synthetic data. The Xray 26.12.22 reference validator accepted synthetic TLS and REALITY configs without starting the server. The 1.13.2 live evidence and reviewed recovery fixes are integrated; no installed service, actual VPN, per-app data plane, or live IP-leak certification is claimed. [Beta release notes](../docs/RELEASE_NOTES_2.0.0.md).

# Проверка кандидата 1.13.1 / Windows Setup startup fix

24 декабря 2026 г. / December 24, 2026. **Actual 1.13.0 failure reproduced:** the Windows installer opened its themed shell with no welcome heading and a disabled Continue button. No installation was initiated from that screen. The setup frontend omitted a module imported by the shared FX code. The same source dependency was absent from the setup staging lists in 1.10.0–1.12.0.

- **Source fix:** include the motion policy in the setup's curated frontend; check the staged entry script's transitive static imports during build and fail on missing modules. No network/protection policy or driver behavior changed.
- **Regression (before / after):** reproduced the specific blank 1.13.0 startup in an isolated browser. With the new production-generated setup frontend, 5/5 startup scenarios pass, including visible text, enabled Next, English/Russian, compact display and explicit handling of delayed or rejected initial information. The tests use the artifact's staged local assets, not an unrestricted UI source tree. No system install is performed by these tests.
- **Packaging and UI:** four module-graph tests pass, including the missing transitive dependency and actual generated directory. 252/252 app UI tests, 6/6 setup UI tests and 27/27 package tests pass. All four Update Center scenarios passed after the version bump. The embedded installer file list includes the existing application icon, typography, Bubble Organizer and Process Inspector guides. Rust formatting and locked metadata passed.
- **Scope:** the desktop UI, installer and source reports distinguish frontend startup, real Windows installation and live VPN/WFP acceptance. A startup test, successful build or hash comparison does not certify network protection. (Historical release notes: 1.13.1)..

---

# Проверка кандидата 1.13.0 / Candidate 1.13.0 checks

24 декабря 2026 г. / December 24, 2026. Base source: `9d70d8edb74fcef5ead2631b843020a81d8fb59e` (1.12.0). This release introduces a read-only inspector. The checks below use isolated fixtures, not a customer's machine or network as a live test target.

- **UI and packaging:** 252/252 Node UI tests, 6/6 setup UI tests and 27/27 package tests. Both GUI manifests and all ten workspace packages report 1.13.0. Rust formatting and locked workspace metadata passed. The inspector guide is included in flat help and covered by the package fixture.
- **Service:** 8/8 focused evidence tests and 1/1 policy persistence/rollback test in nullora-svc; strict offline Clippy for all service targets passed. Tests exercised the actual cached Status request with synthetic data, the optional status size cap, incomplete/retained outcomes, exact membership before legacy first-PID deduplication and rollback. No new system scan is initiated by the inspector and the observational result is not input to enforcement.
- **Meaning of observations:** ten pure model tests cover duplicate owners, PID reuse and 64-bit starts, boundaries, disabled/whole/dry/offline states, exact rule context, invalid paths, compatible comparisons and the allowlisted report. Stale, partial or retained observations cannot provide positive live path-rule evidence or fresh sample differences. A verified path rule describes an OS path condition, not the route of a process's packets.
- **Real UI entry on isolated synthetic transport:** 29/29 browser scenarios. Configured, descendant and shared rows; opt-in private details; aging in place; permission/offline/partial/retained states; stable selection; bounded paging; compare and report drift; count-only clipboard; keyboard flow; cancel and reopen with no persistent sample. The inspector's Check button navigates without executing a probe.
- **Layout:** 8/8 real-browser cases across English/Russian, dark/light, 380×320 to 1100×720, 100–130% scaling, optional typography and up to 256 observation rows. Footer actions, focus and compact Home stayed usable. Checks confirm layout for these fixtures, not every possible Windows display.
- **Scope:** no native installation, real VPN routing, live WFP acceptance, or production process/traffic observation was performed. [User guide](../docs/PROCESS_INSPECTOR.md).

---

# Проверка локального кандидата 1.12.0 / Local candidate 1.12.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `20722177f398179b772614f4613a359efbca6cd9` (1.11.0, complete hosted CI/build and public prerelease verified). Checks concern this source and controlled fixtures, not a live installed app.

- Final Node UI 239/239, setup 6/6, packaging 27/27 including curated new Bubble Organizer guide, JS syntax, Rust formatting, workspace metadata 10/10 packages at 1.12.0, Git whitespace. Hosted CI/package pending. No new native rule/driver/probe implementation; existing service policy authority unchanged.
- Actual baseline browser reproduced old duplicate-path trash removing both identical rows, missing Organizer, and automatic TCP hint request at binding editor open. New Organizer model 11/11 groups: frozen full baseline and exact row ordinal/raw selector, one complete Copy/Move draft, matching configured selector Keep/Skip (global drop explicitly rejected), disabled Auto new target with explicit choice, retained empty source and all unrelated fields, 32/50/256KiB caps, configured-only overlaps and uncertain legacy paths, global known transport reservations including disabled and Whole PC stored peers, focused configured distinct pin collision blocked, unresolved/preexisting effects not falsely independent. Pure synthetic max 1550 existing rows+50 selected (~138 KiB) plan took 118.5–127.1ms before precomputed classification, then 7.1–14.3ms same five-run fixture; not a hardware performance claim.
- Binding pure 9/9 groups: IPv4-mapped/IPv6 canonical peer, full program path and port, strict observed TCP recognized names, Whole PC UDP accepted only configured context, malformed/oversize/stale results distinct, explicit Auto only one field with no hint request, existing passive Refresh up to12 observations not exhaustive, exact selected peer recheck same pipe and baseline, known conflicts/global reserved transport blocked, broad/env/Auto overlap warning, stale same-ID snapshot cannot report another pin, disabled/Whole/mismatch read-only, no per-app route claim.
- Independent actual isolated browser 21/21 unique cases (8 Organizer+12 binding + final observed-status truth; final targeted 3/3 Auto/Pin/status). Exact duplicate sibling preserved, distinct path and env/broad copy, target collision Keep, Cancel zero accepted writes, backend challenge `confirm:false` then explicit true (one accepted), known overlap/reserved no mutation, stale no write, pending rollback not reported applied, Whole PC configuration-only. Binding explicit Refresh and no auto-selection/open call; stored pin separate from current candidates, stale/malformed/error/empty/nonexhaustive, peer disappeared/mismatched pipe no write, selected peer recheck before first write and challenged retry (gone between -> no confirmed retry), disabled/Whole PC/busy/offline read-only. Reported readiness true only coherent fresh verified evidence; stale checks/lost verification unknown, dry test distinct. Local raw details only explicit, no external requests.
- Owner supplemental actual browser 6/6: exact single ordinal trash, one Move new disabled Auto/no pin, target50 cap, all-duplicate no-op Save disabled, duplicate display destination ordinal and mode mismatch guard. Prior preview-functional 8/8 rerun (stale scan, removal after refresh, duplicate/offline, popup removal, dialog focus, staged picker, target validation, diagnosis staleness).
- Designer visual 7/7 combined real isolated viewport cases, final compact RU380x320/130% with 32 groups, actual Source Sans3 600/120% body and Exo2 heading 600/110%, opt-in reduced Motion, full Copy/Move label text ranges, before/after counts in view, safe visible footer, binding status words unbroken, no overlap or Home scroll. Wide collision Move source 6→4/destination 1→3, 2 moved, 1 exact duplicate retained, explicit local details. I18n 4/4. Prior broad layout 20/20 preview scenarios, 70 captures, 0 failures; Update Center 4/4 after numeric version bump. FAQ truth test now 4/4.
- User-facing behavior is an atomic **configured policy draft** using the existing authoritative guard/confirmation; changing grouping/pinning does not prove process identity, protection, actual packet path, TCP future state or independent VPN tunnels. No actual user files, process or TCP enumeration, service IPC, network traffic, WFP, installer, firewall or OS settings executed in QA. Browser used synthetic intercepted local routes only; native installed acceptance pending.

---

# Проверка локального кандидата 1.11.0 / Local candidate 1.11.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `4314d37b2897045c9fa3c29fd470b0d5648b65a1` (1.10.0, hosted CI/build passed and public prerelease verified). These checks concern the 1.11.0 source and controlled fixtures, not a live installed app.

- Final Node UI 217/217, setup 6/6, packaging 27/27 (four additional font inventory/evidence groups); all production JS syntax, Rust formatting, workspace metadata 10/10 packages at 1.11.0, Git whitespace. Hosted native UI compile and package pending.
- Twelve exact licensed families plus generic system. Seven bundled binary hashes and all twelve unmodified OFL license byte hashes independently checked, five optional binaries deliberately absent from the bundled tree. Eight new Google Fonts pinned to immutable commit; separate independent public-source file retrieval verified actual bytes, sizes, SHA-256, license and cmap/variable axes. Original Inter 4.1 WOFF2 independently decoded; all required Latin and Russian Cyrillic characters including Ё/ё covered, existing symbol fallbacks retained. Actual asset provenance in [FONTS.md](../docs/FONTS.md). Packaging inventory marks bundled as required and optional download separately, includes expected hashes and all license files; independent source ZIP/catalog/license/SBOM consistency verifier rejects missing/tampered/incorrectly bundled evidence.
- Pure typography policy 7/7 groups, runtime/API 11/11 scoped, runtime+policy 13/13: explicit local latest-token Apply, immutable ID/weight/scale config, role restrictions and exact loaded-face proof, stale result/failed storage abort, legacy appearance/profile v1 compatibility, missing/corrupt optional fallback and no auto download. Local cache IPC FIFO bounded, strict cache recheck cannot reuse a non-rechecking memory face, consented download not queued/retried after contention, no arbitrary URLs or CSS family input.
- Native pure Rust model 7/7 via direct rustc test with fake source/cache; mocked API 5/5, targeted actual compile-only `cargo clippy --locked --offline -p nullora-win --all-targets -- -D warnings` passed. Native UI cache typechecked with inert Win helper stubs; independent Python manifest/model/transport crosscheck exact all five optional pins, including correction of a missing Nunito Sans axis in the transport allowlist. Actual hosted UI build pending. Dedicated explicit fixed-host HTTPS WinHTTP client honors OS proxy settings, no application fallback/bypass, redirects/cookies/auth disabled; expected size, format and SHA-256, bounded 1MiB and 15-second IPC deadline. One active native job, checked app-only cache `font-cache-v1` (8MiB cap), content-addressed regular files, reparse/hardlink checks, scoped temporary publish and re-open/hash. These checks reduce filesystem substitution risks; they do not prove safety against arbitrary concurrent same-account modification or compromised OS. No actual user filesystem cache was accessed in QA.
- Actual all-face isolated Chromium 192/192 CDP checks: 12 exact real licensed font faces x four selected weights (400/500/600/700) x English/Russian specimens x two viewports (1100 dark +380 light), platform reported actual custom face with no required-script fallback; actual canvas metrics differ, exact optional bytes provided only by mock cache. Scoped Body/Heading/Reader/Mono activation verified while title/nav/critical controls keep baseline family/size.
- Independent actual isolated browser 9/9 overall; initial 7/9, two optional test fixture ID omissions corrected then targeted 4/4. Explicit download consent (cancel zero requests), actual pinned IBM Plex 537244-byte mock loaded and separate Apply, reload zero network, nine terminal failures/bad SHA reply, late close no prefs, corrupted-cache fallback, tampered bytes at Apply rehash refused/no auto repair. Actual app body CDP+Canvas Inter sample width 243.848 versus Source Sans 3 212.756, exact role/critical scope, v1 import no automatic activation, compact RU/EN with 32 bubbles and Motion Lab.
- Designer actual 3/3 visual/layout interaction tests: RU dark 380x320/130% with 32 bubbles, EN light 420x640/130%, RU dark 1100x720. Search/filter, actual specimen/role, current-vs-draft, consent cancellation, local OFL hash text, explicit Apply, no horizontal overflow and footer controls visible. Previous broad layout regression rerun 20/20 preview scenarios, 70 captures, 0 failures; Update Center 4/4 preview flows after version bump. All screenshot/demo names and paths synthetic.
- No native app installation, OS font installation, live runtime font download, real VPN/WFP or original user cache/network configuration tested or modified. Browser requests intercepted to local mock assets; independent retrieval of pinned public assets is build-data verification, not a real application download test. Native package and live Windows acceptance pending.

---

# Проверка локального кандидата 1.10.0 / Local candidate 1.10.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `80653271d4fe1214a79dda5f9af02469075daa3c` (1.9.0; corrected push and PR CI passed). These checks concern the 1.10.0 source and controlled fixtures, not a live installed app.

- Final Node UI 198/198, setup 6/6, packaging 23/23, all production JS syntax, Rust formatting, metadata 10/10 packages at 1.10.0 and Git whitespace checks. Native hosted CI and package pending. Version rule retains major 1 and numeric SemVer.
- Motion policy 7/7 test groups: canonical versioned local-only preferences, explicit immutable atomic Apply, no imported appearance/profile activation or generic setter changes, five style packs and six genuinely independent families, five styles and three intensities per family. No setting is a network-policy setting. Default Off, Reset+Auto, reduced/hidden/power/device/performance fallback and finite occurrence budget.
- Actual fx runtime 5/5 synthetic-clock tests: manual Max/forced preview respect OS motion reduction, hidden/static stops sampling, battery/device caps, one frame sampler and measured sustained load downshift, even delayed media-change event cannot report active tier or schedule another decorative frame.
- Engine 7/7 pure/runtime tests; 32 catalog IDs x five styles x three intensities = 480 actual distinct parameter selections. Six independent family settings = 15^6 = 11,390,625 possible combinations, not separate handcrafted animations. 244/244 isolated Edge sampled trajectories in 1100x720 dark and 380x320 light, real paused-frame screenshots; 50 rapid triggers per viewport peaked at three active overlay records, zero added JavaScript animation-frame callbacks from the recipe engine, no overflow/hitbox change or leaked overlay. Cancel on scroll/detach/reduced/hidden/critical or budget downgrade. These are fixture observations, not GPU benchmarks.
- Real hooks cover all 32 named UI events. Independent actual isolated browser 9/9 combined acceptance gates (final targeted 3/3 after live reduced-motion and compact settings corrections), 12 sampled actual UI recipes across all six families, 20 immediate route swaps peak two overlays, no native exit wait. Actual mock command parity: `emergencyRelease(true)`, `exit_app` under Off/Lab/OS reduced; hold 2007–2036ms and exit call 0.2–1.6ms observed in that fixture only. No desktop service, VPN, WFP or system policy executed. Actual loading-step follows first real mock response, loading-cancel marks stale reply discard rather than fake cancellation. Additional actual state/Check hook test 2/2 (row/log change, heartbeat no repeat, loading start/step/discard, instant routes, no lingering overlay and Settings ambient quiet).
- Settings/Gallery 3/3 actual isolated visual and interaction checks after final fixes (380x320 RU dark 130%, 420x640 EN light 130%, 1100x720 EN dark 100%): draft/no writes, independent selectors, finite actual WAAPI sample, pinned footer, explicit Apply, no horizontal overflow. Compact native section selector frees vertical room; previous compact profile import smoke passed. Previous broad layout regression rerun: 20/20 preview scenarios, 70 captures, 0 failures, including onboarding and emergency/Whole PC dialogs. Screenshots are synthetic, not actual user state.
- All QA browser requests routed only to local inert mock assets. Native Windows installer execution, actual exit/tray behavior, live VPN/WFP, real power/driver and hardware FPS acceptance not performed. No audio or external runtime dependencies introduced.

---

# Проверки локального кандидата 1.9.0 / Local candidate 1.9.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `95d938b58430d10e6be9dc6a8f610bdaa555e0f4` (1.8.0 with curated packaging correction). This evidence concerns the 1.9.0 source and controlled fixtures, not a live installed app.

- Final Node UI 178/178, setup 6/6; all 10 workspace package versions at 1.9.0, Rust formatting, JS syntax, Git whitespace and curated source packaging regression checked. Numeric version regression explicitly checks 1.9.0 versus 1.10.0; Rust native version test added for hosted CI.
- Pure selector plan 12/12 groups: exact paths retained, Unicode scalar boundaries 80/260, UTF-8 total serialized policy cap 256 KiB, explicit broad names, same-basename distinct paths, configured-only overlap, exact-row replacement, no silent helper substitution or overlong basename fallback. Review metadata is not actual coverage.
- Exact store 31/31 mocked tests: optional selected candidate check before first policyGet/confirm:false and again before a service-requested confirmed retry. Failed, stale, rejected, pending or unknown outcome cannot report applied. Baseline read is not atomic CAS. Decorative path hints never choose the first of multiple observed installations.
- Native pure Rust classifier/provider test 8/8 via direct rustc --test (fake provider, no actual Win32 or filesystem probing) and inert IPC test 5/5. Rejects remote/device/relative/ADS/env/dot/reparse path shapes, nonfixed drives and unknowns. Selected batch max50; four-second budget checked between paths. Native path limit is conservative UTF-16 ≤260, stricter than policy scalar count; unsupported is not missing. Prefix metadata checks reduce reparse traversal risk, not an atomic file identity guarantee (filesystem TOCTOU possible). No executable content/resource reads; source search bounded and name filtered before path metadata, direct DisplayIcon only from matching registry entries; no InstallLocation directory guessing. Native adapter compilation and live behavior await hosted CI/acceptance. The first hosted Clippy gate flagged a manual arithmetic lint in the registry adapter; the forward correction uses the standard numeric predicate and a descriptive process-query error type. Targeted `cargo clippy -p nullora-win --all-targets --locked --offline -- -D warnings` and direct pure-model Clippy plus 8/8 tests passed; the full hosted gate was rerun.
- Independent actual isolated browser 18/18: 10 repair + 8 staged picker. Includes no mount probe, no preselected candidate, found/missing/denied/unsupported/unknown, candidate and policy stale, exact original row preserved with sibling, overlap review, service gate cancel and explicit retry, rejected/pending outcome, search late replies/partial/truncated/errors, exact/broad difference, Cancel/Escape zero writes, compact RU130%.
- Picker owner browser 2/2 (including 32 then 50 selected, 51st rejected, exactly one batch of selected metadata and one policySet confirm:false, compact Search/Review and zero writes on cancel). Design final visual 3/3 real isolated browser viewports: 380×320 RU130%, 420×640 EN130%, 1100×720 EN100%; matched app SVGs fit, path wraps, new exact path and found status before decision, safe initial focus and footer buttons reachable, Save does not split, broad warning present.
- Known real SVGs retain verified bundled byte hashes and local capability only; additional pure orbit icon test, no external or executable-derived URL.
- No live native application, real app paths, process/registry enumeration, network/probe, installer execution, VPN, WFP or system policy mutation performed in QA. All browser requests were intercepted to local mock assets. Native 1.9.0 compile/CI and Windows package are pending.

---

# Проверки локального кандидата 1.8.0 / Local candidate 1.8.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `a6fdb0c402cb41754393670361c0dbee444a2b98` (1.7.0; hosted CI 8/8 passed). These checks concern the 1.8.0 source snapshot, not an installed application.

- Final Node UI 148/148 and setup 6/6; Rust formatting, workspace metadata (10 packages at 1.8.0), JS syntax and Git whitespace checks passed. The same source will be checked by hosted CI.
- Guided Check: pure guide 8/8 test groups, normalized diagnostic regression 10/10; 8/8 actual isolated-browser guide lifecycle scenarios plus 4/4 existing diagnostic browser paths. Fresh failed rows drive a safe action despite cached OK, current/historical distinction, coverage target exact focus with stale invalidation, explicit recheck and same-config comparison. No automatic emergency or false restoration on incomplete evidence.
- Incident timeline: 17/17 targeted model/journal/i18n and 2/2 own browser paths. Recorded transition and known boundaries, separate close-in-time incidents, uncertain clocks and missing/interrupted ends, selected immutable snapshot, explicit Check navigation. No invented cause or duration.
- Independent actual isolated browser end-to-end: 12/12 (9 Check, 3 History). Included same-target and stale-target flows, selected short/full report normalized rows and chronology, no unrelated episode in selected report, exact clipboard text equal to the frozen preview, cancellation with no copy. No raw address/path/app name leakage in selected reports.
- Visual QA: 21/21 actual captures/checks across 380×320 RU dark 130%, 420×640 EN light 130%, 1100×720 EN dark 100%. Independent image review and reachable controls, no horizontal overflow. Compact Check intentionally scrolls. Report initial focus/header and footer, History mode navigation, long comparison and selected incident details verified.
- Bundled full-color Bubble SVG icons: 4/4 pure tests of exact allowlisted basename matching, original upstream byte hashes, safe static SVG loading and generic fallback. 4/4 isolated browser cases (380×320 RU 130%, 1100×720 EN, both themes) load all five real SVGs with exact focus/actions and no horizontal overflow; previous exact coverage regression 3/3 after icon correction. Same-name paths remain separate; unknown apps get neutral window glyph. Independent XML validation passed for all five assets (no DTD/script/events/external resources, valid local references). See [APP_ICONS.md](../docs/APP_ICONS.md) for pinned source, CC0 dedication and third-party trademark notes. No local executable extraction or remote icon lookup in the configured Bubble rows. Release inventory includes five icon hashes with pinned provenance and CC0 license/brand notes; 22/22 pure packaging regression passed, including a test reproducing the first hosted package failure (curated source missing APP_ICONS.md), then passing after adding that exact document and the byte-preserving .gitattributes to the package source. Full checkout help staging also passed.
- No live native application, real profile, Windows process scan, network probes, installer execution, VPN, WFP or system policy mutation. Browser tests use synthetic state and block external requests. Native release acceptance and 1.8.0 package are pending.

Итог: проверены полноценные сценарии «диагностика → безопасное действие → повторное сравнение» и «инцидент → выбранный отчёт → явное копирование», плюс SVG-аватарки. Все числа относятся только к указанным проверкам; это не подтверждение реального сетевого фильтра.

---

# Проверки локального кандидата 1.7.0 / Local candidate 1.7.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `85cfc9418533ede150d4503fc64c69b63d0315f2` (1.6.0; its hosted CI was green, not native live acceptance).

- Final independent Node: 122/122 UI; 6/6 setup; rustfmt and Git whitespace checks passed. All ten workspace packages and corresponding lockfile/config/preview versions agree on 1.7.0. Exact pure parser/plan 8 groups, exact store 25 Node cases, coverage/diagnostic/verdict/report/i18n scoped regression 35/35 before final all-tests rerun.
- Real local isolated browser fixture: settings profile source/export 5/5 paths; independent actual Import→preview→apply and Home→target integration 16/16 (including Cancel, individual/all collision semantics, default Keep, explicit legacy confirmation, fresh/stale/denied/pending/rollback, hold cancellation with no confirmed request, verified exact app focus, stale target and no writes). These are synthetic browser/backend responses, not installed app IPC.
- Designer review geometry 15 states across 380×320 / RU 130%, 420×640 / EN 130%, desktop normal; initial compact blocker fixed and final compact 5/5, other viewport 10/10. Independent visual review confirmed safe default Apply disabled/Cancel focus, conflict text wraps, no horizontal overflow. Coverage 3/3 synthetic functional scenarios and final compact rerun passed, including stronger actual text geometry, no Home scroll/caption overlap and critical dock controls visible. Independent coverage 2/2.
- Import envelope bound 512 KiB, raw/merged policy bound 256 KiB measured in bytes; near-cap roundtrip tested, no silent defaulting of incomplete raw backup. Old omitted boolean defaults normalized; explicit false preserved. Fresh pre/post authoritative mock read required before applying preferences; no automatic retry or atomic backend CAS guarantee. Exact coverage only from current, coherent, explicit evidence; contradictory/absent maps suppress target and stale positive.
- No live native application, real profile, process scan, settings writes, VPN/WFP or network probes used. No local release build of 1.7 performed; hosted CI pending at source-candidate preparation. Previous 1.6/1.5 evidence below pertains to those exact versions only.

---

# Проверки локального кандидата 1.6.0 / Local candidate 1.6.0 checks

24 декабря 2026 г. / December 24, 2026. Base source candidate `e82f0f1549806adc8ebc9cda3f5eef0a2b49c19b` (1.5.0). The previous candidate's successful GitHub CI does not establish this version's acceptance.

## Source and isolated UI

- 98/98 Node UI tests (including 18 real store module deferred-IPC cases, 15 policy review model cases, 6 onboarding scan cases and 9 diagnostic result cases), 6/6 Node setup tests. All 10 workspace package versions, lockfile, both Tauri config versions and version-dependent preview fixtures agree on 1.6.0. Rust formatting and Git diff whitespace checks passed.
- Review: designer's actual CSS/dialog component isolated browser checks passed 24/24 states at EN/RU 100%/130%, light/dark, 380×320 to 1100×720. The latest compact-copy check passed 6/6. An independent screenshot review confirmed visible warnings, Cancel focus and reachable actions. No absolute configuration paths in the dialog.
- Integrated Bubbles review fixture: three assertion paths passed (Enter cancels without a confirmed retry; explicit Apply sends one confirmed retry with the reviewed immutable draft; a synthetic changed service policy prevents retry and reloads). The browser cleanup stalled under host contention after all three assertions; the runner was stopped, so this is not a clean process-exit assertion. Exact fixture: `tests/preview-policy-review-functional.py`.
- Onboarding: 7/7 isolated Edge paths passed (error, genuinely empty/unknown, stale generations, retry, skip, compact EN/RU and larger layout). Malformed and thrown scan responses do not appear as “no VPN”. A generic error is now returned by the native scanner on process/interface enumeration failure; this version's native Rust compile and actual OS enumeration were not run locally.
- Diagnostics: 3/3 initial isolated Edge render/behavior scenarios and final compact RU130 overflow scenario passed; pure diagnostic tests cover missing, malformed, contradictory, optional and stale evidence. Latest 98-test Node suite passed after all changes. The repeat broad previous-browser suite was interrupted to release machine load from the concurrent 1.5.0 package; a full clean repeat remains pending.
- No live native UI/IPC, Windows configuration changes, WFP filter changes, VPN disconnect, installation or internet probes in this version. Tests simulate service data and block external browser routes. No compare-and-set revision is added to the service protocol: the fresh policy re-read catches observed changes before confirmation, not an atomic guarantee against another concurrent controller. The previous service safety gate and existing explicit hold confirmations are preserved.

## Статус

98/98 Node приложения, 6/6 Node установщика, форматирование и diff-check пройдены; 24/24 визуальных сценария диалога + 6/6 финальных компактных, 7/7 сценариев мастера, 3/3 диагностики и отдельная компактная проверка. В реальном интерфейсе браузерного mock три сценария предпросмотра подтвердили отмену, один подтверждённый повтор и отказ при устаревших настройках; после assertions закрытие браузера задержалось, runner остановлен. Нативная Rust сборка актуального сканера, повтор полного браузерного набора, WebView2, установка и независимая VPN/WFP-приёмка пока не проверены. Результаты прежних версий ниже относятся только к их исходным сборкам.
- Follow-up P0: previous false-active verdicts for pending policy, mismatching bubble/Whole PC scopes and missing status scope were reproduced. Shared verdict, cards, report and announcements now decline a green verdict until scope is consistent and settled; known actual alarms still remain alarms. Targeted verdict/report 14/14 and full Node 98/98 passed.

---

# Проверки локального кандидата 1.5.0 / Local candidate 1.5.0 checks

24 декабря 2026 года / December 24, 2026. Windows x64, исходная база / baseline `aa1cba6` (1.4.1). Локальная неподписанная сборка, не опубликованный выпуск. / Local unsigned candidate, not a public release.

- Изменения интерфейса и упаковки не меняют план WFP, работу установленной службы, VPN, автозагрузку и конфигурацию Windows. В текущем исходном коде добавлена отдельная проверка объёма **нового** профиля до сохранения. Загрузка существующего профиля не изменена. / The UI and packaging changes do not modify WFP planning or the running service, VPN, Windows startup, or machine configuration. A guard for oversized **new** profile submissions is added before saving; existing profile loading is unchanged.
- В старом сохранённом коде воспроизводился выход диалога аварийного отключения за пределы компактного окна при 130%, перекрытие нижних действий уведомлением, исчезновение панели настроек при малой высоте. Исправления проверялись на инертном preview в headless Microsoft Edge с подменёнными данными и блокировкой всех внешних запросов. Это настоящий браузерный рендер, но не WebView2 установленного приложения. / The original preview reproduced overflow of the emergency dialog at 130% scale, toast obstruction and settings navigation collision in the smallest window. Fixes were checked in headless Edge using synthetic, non-Tauri data and intercepted requests. This is browser rendering, not the installed program's WebView2.
- Rust: 64 чистых теста core/policy (38+26), `cargo check --locked --offline -p nullora-svc` и `cargo clippy --locked --offline -p nullora-policy -p nullora-svc -- -D warnings` пройдены. Все 10 локальных crates согласованы на 1.5.0. / Rust: 64 pure tests passed, service compilation check and scoped Clippy passed. All ten workspace packages resolve to 1.5.0.
- Живое применение WFP, реальные сетевые переходы, DNS/UDP/IPv6, VPN, открытие установщика для установки, права ACL, HKCU, перезапуск, удаление, независимая проверка и подпись не проверялись в текущей версии; результаты прошлых версий ниже относятся только к тем версиям. / Live WFP, VPN transitions, DNS/UDP/IPv6, installer lifecycle, ACL/HKCU, reboot, independent network acceptance and signing were not run for this candidate. Earlier evidence below applies only to its original versions.
- Integrated regression run: 40/40 Node application tests; 6/6 Node installer regression tests; 13/13 Python packaging tests; 8/8 functional isolated browser paths; history browser integration passed; 20 visual scenarios, 70 browser captures, 0 failures; 6/6 responsive installer previews passed. EN/RU at 100%/130%, light/dark, 380×320 through 1360×860, synthetic dense bubbles and critical states. `cargo fmt --all -- --check` and `git diff --check` passed. The former 420×330/130% emergency modal ended at y=397.8; after correction it ended at y=317 (visible). At 380×320 the first-run actions now end around y=309.61, previously y=376.95.
- Независимая повторная проверка: 40/40 Node приложения, 6/6 Node установщика, 13/13 Python упаковки, 8/8 браузерных функциональных сценариев, отдельный браузерный сценарий журнала, 20 визуальных сценариев/70 кадров/0 ошибок, 6/6 адаптивных сценариев установщика. Форматирование Rust и проверка diff пройдены. Включая исправление устаревшей диагностики при разрыве соединения: прежний успешный результат теперь недоступен как актуальная диагностика. Тесты не задействовали реальный сетевой интерфейс или действующую службу.

- Additional 1.5.0 update-center cycle: 6 isolated Rust metadata-parser test groups (exact production metadata.rs included by path, pinned serde/serde_json; not a native Tauri/WinHTTP integration test); 48/48 Node application tests and 6/6 Node setup tests; 21/21 full Python packaging tests, including wrong workspace/Tauri/SBOM/provenance versions and missing program files; 4/4 isolated browser Update Center functional scenarios; 4 additional visual viewports with 104 captures and 0 failures (English/Russian, 100%/130%, dark/light, 380×320 to 1360×860). Verified no automatic check on entry; pinned repository/strict version and release tag; official release link only via explicit action; errors clear stale release; plain bounded notes. All browser calls were simulated with external traffic blocked. Real native GitHub request, operating system browser launch, installed WebView2, service and VPN/WFP remain untested. A separate read-only GitHub CLI repository query confirmed the public stable v1.3.1; this is not a native updater test.
- Дополнительный цикл центра обновлений: 6 групп чистых Rust-тестов точного модуля разбора release metadata, 48/48 Node приложения, 6/6 Node установщика, 21/21 Python упаковки, 4/4 функциональных браузерных сценария центра и 104 кадра без ошибок в 4 размерах/темах/локалях. Метаданные получены только из имитированного ответа при тестировании. Реальные нативные запросы и действия системы не выполнялись.

---

# Проверки кандидата 1.4.1 / Candidate 1.4.1 checks

Изменения 1.4.1 включают офлайн-справку в установщике и Windows ZIP. Результаты для 1.4.0 ниже относятся только к той сборке. Дополнение к записи от 22 декабря: две отложенные фикстуры HKCU затем прошли отдельно; итог 1.4.0 — 193 Rust + 20 Node + 7 Python. Это не результат повторного прогона 1.4.1. Для нового кандидата сверяйте версию, commit и SHA-256 с отдельным протоколом приёмки. Автотесты не заменяют проверки в изолированной Windows и независимое измерение трафика.

Version 1.4.1 changes the offline help delivered in setup and in the Windows ZIP. The 1.4.0 results below apply to its original bytes only. The two HKCU fixtures deferred on December 22 subsequently passed in a separate run (1.4.0 total: 193 Rust + 20 Node + 7 Python). Do not carry these counts forward as 1.4.1 results. Match any new acceptance evidence to the candidate’s version, commit and SHA-256. Automated tests are not evidence of live Windows installation or network isolation.

23 декабря 2026 г., Windows x64, проверка исходников 1.4.1: 192 из 193 Rust-тестов прошли (186 в общем прогоне и 6 отдельно: два временных HKCU-ключа, три сценария локального обмена и чтение состояния служб). Временные ключи отсутствовали после каждого запуска. Тест TCP через localhost не выполнялся. Пройдены 29 тестов Node, 9 тестов упаковки Python, rustfmt и Clippy. Для диалогов проверена модель клавиатурного фокуса, не фактический WebView. Установка 1.4.1, проверка VPN, подписание и публичный выпуск этими результатами не подтверждаются.

December 23, 2026, Windows x64 source checks for 1.4.1: 192 of 193 Rust tests passed (186 in the main run and six separately: two temporary HKCU fixtures, three local IPC cases and a read-only service-state check). Fixture keys were absent after each run. The localhost TCP test was not run. All 29 Node and nine Python packaging tests passed, as did rustfmt and Clippy. Modal keyboard behavior was checked in a model, not an actual WebView. These results do not establish installation of 1.4.1, live VPN behavior, signing or readiness for a public release.

23 декабря отдельный тест исходного установщика 1.4.0 в Windows Sandbox остановился до установки: WebView2 Runtime не удалось обнаружить, хотя папка среды присутствовала. Полноценная установка 1.4.0 в госте и повторная проверка 1.4.1 не выполнены. Документация дополнена требованием зарегистрированной среды для запуска установщика и приложения; оно не является результатом успешной установки.

On December 23, a separate Windows Sandbox trial of the original 1.4.0 setup stopped before installation: WebView2 Runtime could not be detected even though its folder existed. A completed 1.4.0 guest installation and a 1.4.1 guest retest remain unverified. Documentation now clarifies the registered-runtime prerequisite for launching both setup and app; this is not evidence of a successful installation.

## Методика приёмки

Запишите версию Windows и точный хеш установщика, ожидаемое поведение и наблюдаемый результат. Для установки используйте отдельную Windows; для сети нужен независимый наблюдатель. Сетевой сценарий без измерений оставьте непроверенным. Полная инструкция: `docs/TESTING.md` от корня архива исходников или Windows ZIP; в установленной 1.4.1 — `NLR-HELP-TESTING.md` рядом с приложением. Если скачан только этот отчёт, инструкции находятся в соответствующем архиве той же версии.

## Acceptance method

Record the Windows version, exact installer hash, expected behavior and independent observations. Use a separate Windows guest for installation and an independent observer for network tests. Leave unmeasured scenarios unverified. In the source or Windows ZIP open `docs/TESTING.md` from the archive root; in an installed 1.4.1 copy open `NLR-HELP-TESTING.md` next to the executable. If you have only this report, the full guide is in the matching archive.

---

# Проверки локальной инженерной сборки 1.4.0 / Local engineering build checks

22 декабря 2026 г. / December 22, 2026. Windows x64, исходная база / baseline `3818b6ee5b084cd38563b7cb07757c77ec678d0b` (1.3.3). Это не стабильный публичный релиз и не независимая сетевая приёмка. / This is not a stable public release or independent network acceptance.

- Rust: 186 проверок в изолированном прогоне и 5 отдельных проверок локального IPC, loopback и чтения состояния Windows прошли на тех же скомпилированных тестах (191 результат). Две фикстуры записи HKCU намеренно не запускались на рабочем компьютере. Первый запуск пяти системных фикстур в ограниченной среде вернул ошибки доступа; повтор с разрешённым доступом подтвердил все пять. / 186 isolated Rust tests and 5 separate local IPC, loopback and read-only Windows status fixtures passed (191 results). Two HKCU-mutating fixtures were deliberately deferred. Initial sandbox access failures for five fixtures were resolved by rerunning the same test binary with permitted access.
- 20 проверок интерфейса Node, 7 проверок упаковки Python, rustfmt и Clippy с `-D warnings` прошли. Проверены 234 локальные ссылки и изображения в 27 Markdown-файлах, четыре двуязычных редакции и сведения о лицензиях шрифтов. / 20 frontend tests, 7 packaging tests, formatting and Clippy passed. Verified 234 local links/images across 27 Markdown files, four bilingual document scopes and font notices.
- Cargo-deny 0.22.3 без доступа к сети: advisories, bans, licenses, sources — exit 0; пять предупреждений о дублировании версий и три о неиспользуемых допустимых лицензиях. База RustSec от 17 декабря 2026 г., не свежая онлайн-проверка. / Offline dependency checks passed using a December 17 advisory database, with five duplicate and three unused-license warnings; not a current online vulnerability guarantee.
- Незавершённые проверки политики при обрыве, просроченные IPC-команды, проба после переподключения, атрибуция TCP, неопределённые правила и результаты восстановления, предпросмотр обезличенных отчётов, частичные ошибки установки и согласованность комплекта проверялись в синтетических сценариях. / Synthetic cases cover interrupted policy verification, expired IPC requests, stale probe results, TCP attribution, unverified rules, uncertain recovery, redacted reports, partial setup and release consistency.
- Реальные WFP-фильтры, VPN, служба и установка на рабочем компьютере не менялись. Сетевая матрица (IPv4/IPv6, TCP/UDP/DNS и переходы), разные Windows SID, UAC, сбои установки, перезагрузка, чистое удаление, независимые наблюдения приватности и проверка конечного установщика на чистой Windows остаются требуемыми. / Live filtering, network transitions, different Windows users, installer lifecycle, reboot, independent privacy monitoring and clean-VM acceptance are pending. Do not treat source tests as network safety proof.

Материалы ранних версий ниже сохранены для истории; их результаты не следует переносить на 1.4.0. / Earlier evidence below is historical and does not carry over automatically.

---

# Проверки локальной сборки 1.3.3

В этой версии добавлены автономные сценарии восстановления старого списка вспомогательных файлов. Тестируются исключение Happ, службы Happ, Xray, указанного VPN-клиента и службы Nullora до применения правил, сохранение правил для выбранных файлов и проверка времени запуска дочерних процессов. Полная перезагрузка Windows с установленной 1.3.3 и живой обрыв VPN требуют отдельной приёмки.

This version adds offline tests for restoring previously learned helper files. They cover excluding Happ, the Happ background service, Xray, the configured VPN executable and the Nullora service before applying rules, keeping the selected app's rules and checking child-process creation times. Reboot and live VPN interruption with an installed 1.3.3 build require separate acceptance testing.

Впоследствии локальное обновление с 1.3.1 на 1.3.3 завершилось на одной Windows 11 при уже подключённом Happ. Сохранились два пузыря; служба сообщила о правилах для трёх явно выбранных файлов. Это не измерение трафика этих программ. Независимые и общие вспомогательные процессы не считаются автоматически покрытыми. Холодный старт, обрыв и восстановление связи на этой версии отдельно не измерены.

A subsequent local upgrade from 1.3.1 to 1.3.3 completed on one Windows 11 installation with Happ already connected. Two bubbles were retained and the service reported rules for three explicitly selected executables. This was not a traffic measurement of those applications. Coverage does not automatically extend to independent or shared helper processes. Cold boot, interruption and recovery were not separately measured for this build.

# Проверки локальной сборки 1.3.2

18 декабря 2026 года автономные тесты Rust и интерфейса выполнены на Windows 11 Pro x64, build 26300.10251. Испытания охватили модель сетевых правил, поведение при отказах службы, синтетические настройки и локальный обмен по именованному каналу. Живые испытания VPN, установки, обновления, перезагрузки и восстановления на отдельной Windows для этой версии ожидаются.

On December 18, 2026, self-contained Rust and frontend tests ran on Windows 11 Pro x64, build 26300.10251. They covered the filter plan, service error handling, synthetic settings and local named-pipe exchange. Live VPN, setup, upgrade, reboot and recovery tests on a dedicated Windows environment are pending for this build.

# Испытания 1.3.1

В 1.3.1 обновились подготовка выпуска и документация. Правила сетевой защиты и закрытия программ используют тот же код, что и в 1.3.0. Ниже приведены результаты живого теста предыдущей сборки.

## Живая проверка 1.3.0 с Happ

17 декабря 2026 года обновили Nullora 1.2.3 до 1.3.0 на Windows 11 Pro x64, сборка 26300. Настройки и автозагрузка сохранились. При отключении Happ тестовая программа в пузыре потеряла доступ к двум HTTPS-адресам по IPv4. Контрольная программа открыла оба адреса по обычному Ethernet.

Во втором прогоне включили закрытие программ с отдельным подтверждением. При обрыве завершились тестовая программа и её дочерний процесс. Независимый контрольный процесс продолжил работать. После возврата адаптера Happ переподключили вручную и подтвердили успешный HTTPS-запрос через туннель. По завершении восстановили исходные настройки Nullora.

Владелец проекта подтвердил работу режима «Весь ПК» и восстановления на своём компьютере. Измерения IPv6, DNS, UDP и QUIC в описанных прогонах не проводились. Порядок проверок для других конфигураций приведён в [методике приёмки](#методика-приёмки).

## Испытания 1.2.3

Автотест проверяет удаление программы из включённого пузыря. Обновлённые правила исключают эту программу и её прежний вспомогательный файл, а сохранённый список путей больше не содержит этот файл. Отдельные тесты плана правил проверяют, что при отсутствии VPN ограничения действуют по путям программ из включённых пузырей.

## Испытания 1.2.2

Проверены размеры щита, орбит и подписи в обычном, компактном и мини-окне. Главная с 32 тестовыми пузырями помещается без прокрутки на русском и английском языках, в том числе при масштабе 130%.

## Испытания 1.2.1

Проверены отклик кнопок, переключатели пузырей, поиск, меню, копирование и счётчик пузырей. Меню доступно с клавиатуры, галочка копирования появляется после записи в буфер. Соглашение в установщике можно подтвердить с клавиатуры при уменьшенном движении и системной высокой контрастности.

В режиме пузырей проверен набор правил для IPv4 и IPv6 при недоступном туннеле. Он ограничивает указанные исполняемые файлы. Сценарий закрытия программ проверен на тестовых данных. Для включения требуется полное удержание кнопки, а отключённые пузыри исключаются из списка целей.

Сравнение с архивной версией при одинаковом размере сцены подтвердило форму оригинального щита, орбиты, градиент и параметры движения. Главная с 32 тестовыми пузырями помещается в обычном, компактном и мини-окне на обоих языках. Отдельный сетевой прогон на чистой Windows остаётся частью [приёмки](#методика-приёмки).

## Испытания 1.1.1

Результаты публикуются по версии программы и описывают наблюдаемое поведение. Автоматические тесты проверяют обработку настроек, состояния защиты и сценарии установки на тестовых данных. Открытие окна и успешный запуск диагностического запроса не подтверждают отсутствие сетевых утечек.

Независимый прогон с реальным обрывом VPN и проверкой IPv4, IPv6, DNS и UDP для этого выпуска пока не приложен. Цифровую подпись надо сверять у скачанного файла, а независимую проверку — по опубликованному отчёту. Методика приёмки описана в [TESTING.md](#методика-приёмки).

## Что подтверждают материалы испытаний

| Этап | Предмет проверки |
| --- | --- |
| Автотесты Windows | Пройдены тесты состояния защиты, прав управления, настроек и установки на тестовых данных. Проверка целостности различает наборы правил с одинаковым количеством записей |
| Режим «Весь ПК» | Автотесты проверяют блокирующий план для IPv4, IPv6 и пересылаемого трафика. Отдельно проверены точные исключения для VPN и закрытый режим без туннеля |
| Аварийное отключение | Проверены выбор программ из всех пузырей, завершение отдельного тестового процесса и отказ снимать правила, если процесс остался открыт. Проверка на действующих правилах Windows входит в приёмку |
| Вёрстка приложения | Проверены обычное и компактное окно, русский и английский тексты, масштаб 100% и 130%, список программ с длинными именами и инструкции восстановления. Главная с 32 тестовыми пузырями помещается в обычном, компактном и мини-окне. Быстрая проверка возвращает ответ на главной, полная запускается отдельно. Проверены движение индикатора, анимация результата и раскрытие записей журнала |
| Установщик и удаление | В готовом файле Windows проверены целостность вложений, открытие документов, обязательное подтверждение и параметры до запуска. Сохранение выбора, анимация установки и переход к завершению проверены с тестовыми данными |
| Запуск вместе с Windows | В готовом приложении проверен запуск в область уведомлений. Повторный запуск открыл уже работающую программу. Выбор в установщике и переключатель в настройках проверены отдельно |
| Служба в тестовом режиме | Готовая служба ответила на диагностику в отдельном запуске с выключенными внешними проверками. Проверены подтверждение режима «Весь ПК», проверка параметров VPN, пауза, снятие правил и возврат к пузырям |
| Состав комплекта | Microsoft Defender проверил четыре исполняемых файла без обнаружения угроз. Проверка зависимостей прошла, исходные файлы проверены на секреты. Зависимости из архива разрешились без подключения к сети |
| Приёмка на чистой Windows с VPN | Наблюдение за подключением выбранных программ при включении защиты, обрыве, возврате VPN и снятии правил. Публичный результат пока не приложен |

## Наблюдение за установленной Nullora

5 декабря 2026 года на Windows 11 x64, сборка 26300, отдельно проверили ранее установленную Nullora 0.2.0 с работающим Happ. Во всех пяти чтениях за 16 секунд служба сообщала о включённой защите и успешном ответе проверочного адреса через туннель. Для одной программы было настроено 20 правил. Сама программа в это время была закрыта. Дополнительные сетевые запросы вручную не запускали.

Проверили права службы и локального управления. Доступ соответствовал учётной записи, которой его предоставили при установке, и системным правам. Независимая сверка правил Windows и проверка входа под другой обычной учётной записью остаются в приёмке на отдельной машине. [Сценарии приёмки](#методика-приёмки).

16 декабря 2026 года повторно прошли автоматические проверки на Windows x64. Отдельные тесты открыли локальные соединения IPv4 и IPv6 и подтвердили, что Nullora читает их адреса и порты. Тестовый процесс проверил приостановку, возобновление и закрытие. Другие программы при этих проверках не закрывались. Это не испытание на утечки с обрывом VPN. Системное уведомление и переход из него входят в ручную приёмку установленной сборки.

Проверили передачу списка закрытых программ между двумя процессами Windows. В проверке интерфейса с тестовыми данными после снятия ограничений была доступна проверка системного VPN-туннеля при остановленной службе. Ручная приёмка включает аварийное отключение с запросом прав администратора.

---

# 1.3.1 test results

Version 1.3.1 updates release packaging and documentation. Its network protection and app closure rules use the same code as 1.3.0. The live results below are from that earlier build.

## Live Happ test on 1.3.0

On December 17, 2026 we upgraded Nullora 1.2.3 to 1.3.0 on Windows 11 Pro x64, build 26300. The upgrade preserved settings and the Windows startup preference. When Happ disconnected, the test app inside a bubble lost access to two HTTPS addresses over IPv4. A control app reached both addresses through ordinary Ethernet.

For the second run, app closure was enabled with its separate confirmation. The disconnect closed the test app and its child process. The independent control process kept running. After the adapter returned, Happ was reconnected manually and an HTTPS request over the tunnel succeeded. The original Nullora settings were restored.

The project owner confirmed Whole PC mode and recovery on his PC. These runs did not measure IPv6, DNS, UDP or QUIC. The [acceptance guide](#acceptance-method) covers testing other configurations.

## 1.2.3 test results

An automated test removes an app from an enabled bubble. The updated rule plan excludes the app and its former helper, and the saved list drops the helper's path. Separate rule-plan tests check that restrictions without a VPN are scoped to executables in enabled bubbles.

## 1.2.2 test results

Checked the shield, orbits and caption in regular, compact and mini windows. Home fits 32 sample bubbles without scrolling in Russian and English, including at 130% scale.

## 1.2.1 test results

Checked button feedback, bubble switches, search, menus, copy buttons and the bubble counter. Menus are keyboard accessible and the copy checkmark appears after a clipboard write. Setup consent remained keyboard accessible with reduced motion and system high contrast.

Checked the IPv4 and IPv6 rules produced in Bubbles mode when the tunnel is unavailable. The rules target selected executables. Sample data confirmed that enabling app closure requires a full hold and that disabled bubbles are excluded from closure targets.

At matching scene widths, the archived and current builds used the same shield, orbit geometry, gradient and motion parameters. Home fit 32 sample bubbles in regular, compact and mini windows in both languages. A live network run on clean Windows remains part of [acceptance testing](#acceptance-method).

## 1.1.1 test results

Results are published per version and describe observed behavior. Automated tests cover handling settings, protection states and installation flows with test data. Opening the window and receiving a diagnostic response do not establish that the network is free of leaks.

An independent live VPN drop test covering IPv4, IPv6, DNS and UDP is not attached for this version. Verify the signature on the file you actually downloaded and consult the independent report when one is published. See [TESTING.md](#acceptance-method) for the acceptance procedure.

## What the evidence covers

| Stage | What it covers |
| --- | --- |
| Windows automated tests | Protection states, authorization, settings and installation passed automated tests with test data. The integrity test distinguishes rule sets with the same number of entries |
| Whole PC mode | Automated tests cover the blocking plan for IPv4, IPv6 and forwarded traffic. They also check exact VPN exceptions and the blocking plan when the tunnel is missing |
| Emergency release | Tested the selection of apps across all bubbles, termination of a dedicated test process and retention of rules when app closure fails. Testing with live Windows rules is part of acceptance |
| App layout | Checked normal and compact windows, Russian and English text, 100% and 130% scale, long app names in the chooser and recovery instructions. Home fits 32 fixture bubbles in the regular, compact and mini windows. Quick VPN detection stays on Home. The full check runs separately. Checked the navigation highlight, result animation and opening and closing journal entries |
| Setup and removal | Checked embedded file integrity, opening documents, required consent and the review screen in the Windows executable. Choice retention, progress animation and completion were checked with test data |
| Start with Windows | The production app started in the notification area. Launching it again reopened the running window. The options in setup and Settings were checked separately |
| Service in test mode | The production service answered diagnostics in an isolated dry run with external checks disabled. The run covered Whole PC confirmation, VPN connection validation, pausing, rule release and returning to app bubbles |
| Package contents | Microsoft Defender scanned four executables and reported no threats. Dependency checks and the source secret scan passed. Cargo resolved the archived dependencies offline |
| Acceptance on clean Windows with a VPN | Observe selected apps when enabling protection, during a drop and reconnect, and after releasing rules. No public result is attached yet |

## Observations from an installed copy

On 5 December 2026, we inspected an earlier installation of Nullora 0.2.0 on Windows 11 x64, build 26300, with Happ running. Across five status reads over 16 seconds, the service reported active protection and a successful connectivity probe through the tunnel. It reported 20 rules for one selected program. The selected program was closed during observation. We issued no additional network probes.

We inspected permissions for the service and its local controls. Access matched the Windows account authorized during setup and the system roles. An independent check of the Windows rules and an access test from a second standard account remain part of acceptance on a separate machine. [Acceptance scenarios](#acceptance-method).

On 16 December 2026 the automated checks passed again on Windows x64. Dedicated tests opened local IPv4 and IPv6 connections and verified that Nullora can read their addresses and ports. A dedicated process was suspended, resumed and closed. Other apps were outside the test. These results cover local behavior. A live VPN drop test and clicking through a Windows notification on the installed build remain part of acceptance.

Two Windows processes transferred a list of closed apps in a dedicated test. The interface was tested with sample data after an emergency release with the service stopped and could still check for a system VPN tunnel. Manual acceptance includes emergency release with a Windows administrator prompt.
