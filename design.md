# OpenUI Design Plan

## Beta 4: restore the original choreography on the new shield and show the real window lifecycle

The user rejected Beta 3's animation substitution and the absence of recognizably animated application launch and close. Preserve the approved Glass/Dock/Pearl/Obsidian design, text emphasis, the new shield geometry, compact settings and accessibility. Beta 4 is a restoration of the genuine old motion, not a count of additional examples. Where requirements conflict, this Beta 4 design controls.

- **Reference is the old implementation.** Inventory 1.13.1/1.13.2, Beta 1 and Beta 2 by actual Git source and playback. Keep old choreography keyframes, equations, timing, phase, order, particle/icon behavior, pointer and idle/sleep responses on the new logo when practical instead of guessing. Clearly distinguish truly preserved motion from necessary geometry/hosting adapters and newly authored startup/exit. Reproduce every actual state and motion trigger found, not merely gallery previews. Compare the same input, duration and frame positions. Record omissions honestly.
- **Mascot.** Current new silhouette/face/state semantics remain; the original Stage behaviors operate on them. Pending, missing, lost, stale, inconsistent and verified states cannot be conflated. An animation cannot certify protection or delay updated evidence. Keep the recognizable old frozen, falling, recovery and calm effects in the primary viewport where applicable, responsive and clipped inside their own surface. The original Classic remains intact.
- **App lifecycle.** First paints of the actual packaged app show a coherent branded loading surface (not blank), then a perceptible complete entrance of the application under default motion. Screen composition stays stable until actual first render; no pretend percentage or lengthy sleep for spectacle. The host and front end coordinate first visible paint and reveal rather than running all startup frames hidden. Close and hide are perceptible for ordinary user caption requests by default, with a bounded visual transition and direct/native fallback. Emergency, explicit safety actions, native OS close/shutdown, repeat intent, unsafe/stale evidence and reduced-motion requirements take precedence. Never delay or mask commands, change protection policy or manipulate the real service. Test the physical native host visibility/close path using inert isolated fixtures; a browser preview alone does not certify native lifecycle.
- **Motion controls.** User and OS reduced-motion/off/forced-colors remain immediate. Preserve existing controls and settings. Startup/exit effects must read as spatial whole-window transitions, not small glyph pulses; no text blur or moving red safety control, no stale frame of state. Experimental settings still affect only discretionary effects.
- **Evidence.** Screen captures of real source with named fixtures in RU and EN, desktop, 380x320/130% mini, 420x330/130% and 420x640/130%, light/dark and Classic. Record matched old/new animation phases and lifecycle video in an isolated host; check each frame for absence of unsafe/incorrect assertions, blank/overflow, frame timing, input hit areas, and distinguish optical changes from actual window events. Verify two deliberate rounds of visual review and regression tests; retain exact ref, commands, screenshots, videos and proof limitations. Do not touch installed application, WFP, any real VPN or user network.


## Beta 3: a living shield and an adaptable workspace

The Beta 2 pearl and neutral Obsidian material are approved. Preserve their tones and Classic; this pass changes the reading and interaction model, not their colors. The sections below describe the inherited design. Where they conflict, this Beta 3 contract controls.

- **Home.** The original shield is a status instrument, not decoration. Its shape, eyes, silhouette or mark must visibly distinguish a missing tunnel, a lost connection, a pending check and fresh evidence where those states are supported. Treat unknown or expired evidence as unknown; never infer that all traffic is safe. Keep a plainly named state, including in compact mode and without motion or color. Emphasize the primary verdict by weight rather than making every label bold.
- **Dock.** Start with the familiar bottom dock. Let the user choose where it lives and size its controls. Moving, resizing, collapsing and restoring must be understandable without dragging and persist locally. Never cover the independent emergency and whole-PC controls; constrain positions to the usable area on resize. At very small sizes keep comfortable targets and a reachable restore, not miniature unreadable labels.
- **Motion.** Launch, changing views, real state transitions, showing or hiding the dock, and closing the interface should read as different events. Experimental must be visibly different on the first meaningful interaction. Document authored scenes separately from parameter combinations. The gallery is browsable, previews are harmless, and choosing or previewing a scene never runs a real action. User or OS reduced-motion settings take precedence. Never hold an urgent action, or suggest that a visual effect proves protection.
- **Findability.** Group settings around actual tasks, with short search terms in English and Russian. Search can take the user to the relevant settings or route but must never execute, confirm, connect or change policy. Keep the current panel position, icon size and key text controls easy to find, with keyboard support and clear reset behavior.
- **Proof.** Test actual UI entry with isolated mock data, RU/EN, pearl/Obsidian, Classic and Glass, high contrast and reduced motion, 1100x720 and 380x320/130%, keyboard/pointer, persistence, cancel and restore. Verify visible changes in response to real input snapshots; do not substitute recipe counts, decorative samples or numeric metrics for interactive acceptance. No installer, administrator action or live VPN/network test on the user's machine as part of this design review.

## Direction 1 — Dock (implementation direction)

### Resolved inputs
- Topic: the current state and scope of Nullora's local Windows protection.
- Offer: see what the service actually knows, then check or adjust a specific scope.
- Audience: a Windows user who needs a fast, comprehensible answer, not an expert dashboard.
- Primary action: run the existing Check. Existing review, confirmation and emergency hold remain exactly as before.
- Deliverable: the real offline Tauri UI in Glass appearance. A private synthetic composition study precedes it; never use the study to claim runtime behavior.
- Style: Apple-inspired Liquid Glass controls floating over a quiet uninterrupted content canvas. This is an original WebView material, not Apple framework code.
- Tone: daylight pearl stays unchanged. In Dark, use deep neutral black and graphite with neutral ivory/silver edges on clear glass, not a blue-gray canvas or colored reflection. Reserve red for Emergency; no multicolor health meter or invented safety color.
- Icon policy: use single-weight local line symbols, short text labels for every destination and existing original Nullora shield. No Apple logos, SF Symbol exports, faux macOS traffic lights or fake OS window.
- Proof assets: no made-up network or app data. The existing service verdict and exact evidence are the only authority. Fixtures remain fixtures; screenshot provenance belongs in the caption outside the app.
- Motion: restrained by default. Optional long material-response/route transitions animate decoration only, cancel on critical state, respect reduced motion and high contrast; never wait for the animation to close, navigate or act.

### Composition contract
- Archetype: centered, continuous surface with the small original sculpted shield, a single readable live verdict and the relevant Check action. Purposeful controls, not a marketing hero, pseudo instrument or framed object.
- First viewport: retain Windows caption area. Body stretches edge-to-edge. Place shield and status together near the visual center, optionally a single short reason only when needed to avoid deception. Put the existing scope and urgent controls on a separate accessible instrument row. Pin one glass navigation dock at the bottom in its own reserved layout track. No fabricated “all traffic protected”, IP, process names, onboarding slogan or decorative evidence labels.
- Navigation: 10 first-level routes (home, bubbles, connections, check, history, privacy, safety, settings, help, about), all visible, separately hit-testable at rest and reached in one activation. No drawer, Index, More button, hidden mode toggle, default collapsed group, horizontal scroll or hover prerequisite. Desktop: one beautiful floating shared pane, 10 locally drawn icons and labels, active item shown via contrast + soft inset. Compact: 5 columns × 2 rows, short genuine translations where necessary; preserve accessible full names. At desktop and 380×320/130% every destination must fit. When width/height is scarce, hide decorative art first. Keep essentials above the reserved dock and never shrink an interactive target underneath a transparent layer.
- Primary visual asset: the original shield with distinctive eyes and small N cutout. Use a shallow pearlescent ceramic or translucent rendering of the *existing outline*, not a skeuomorphic imitation of Apple. Its face may follow actual verdict via existing logic. No halos that imply measured route or safety.
- Material: regular, readable glass on functional dock, dialog chrome, or switch/primary control only when it needs separation. Use underlay luminance change, a restrained positive upper edge, narrow internal shadow and grounded outer shadow for actual depth. Active accent is a subordinate optical light/pressed state, not glass stacked over glass. Text itself is never blurred or textured. Moving substrate must not weaken contrast; solid-adaptive equivalents for forced colors, weak devices and explicit transparency reduction.
- Interaction: navigation is immediate; every destination button keeps keyboard semantics and a visible focus ring independent of hover. Check uses current exact action, no automatic test. Existing scope/urgent actions preserve review and 2s hold. All ten pages, first-run and installer adopt the calm material/chrome where appropriate; diagnostic and ledger content remain legible structured rows, not decorative tiles.
- Reuse boundary: keep real Classic layout, provider/native service, truth model, command dispatch, confirmations and app-local assets. Change new-mode shell and actual information architecture, but not policy semantics. No approved network operation follows from visiting any route.

### Filled generation prompt
Design the real offline Nullora window for a person trying to see and control scoped network protection. Show one truthful, digestible state and one primary next action. Use a pearl/graphite optical backdrop and one freely floating, weighty glass dock with every destination visible from the start. Prove depth at the dock edge against the substrate, not through blurred writing, generic rounded cards or fake telemetry. Original shield and its real state carry identity. Give content the widest view; show a concrete reason only where it changes what a user should do. Remove chapter/plate/folder language, padded route numbers and ornamental subheads. Do not surface fixture text such as instructions about Claude. Use normal decimal digits for actual counts and step order. Make all routes directly available at every window size. The service, permission, evidence and emergency semantics must remain unchanged. Test both languages, both appearances, compact and keyboard, reduce-motion and high-contrast. Capture and inspect actual route/UI screenshots with identical fixture data, not screenshots of the composition study.

### Output targets
- Production: existing crates/nullora-ui/ui shell, Home, styles and setup view; engineer owns exact implementation paths.
- Study: private Dock screenshot; not packaged or served to the UI.

## Direction 2 — Workbench (composition study; not a second shipped theme)

### Resolved inputs
- Topic: glanceable protection for a user switching frequently between scopes and diagnostics.
- Offer: a direct command shelf at the top and a clearly separated content work area.
- Audience: frequent local operator; primary action still Check, never an unreviewed change.
- Deliverable: one private visual study for comparison under identical inert service state.
- Style and tone: horizontal two-tier glass palette, daylight and deep neutral, local single-weight symbols.
- Proof: same existing shield and same finite synthetic state as Direction 1; no inferred health.
- Motion: first-paint stable, no missing destination; pressed feedback within the control surface.

### Composition contract
- Archetype: asymmetric. Short status at leading edge and existing mascot as a wide restrained relief to the right, rather than a centered shield and verdict stack.
- First viewport: compact title row; two horizontal groups of exposed tools below it on a broad glass sheet; an uninterrupted flat status field, a narrow adjacent facts column, and a fixed scope/action line. All ten named destinations directly available without any disclosure.
- Primary visual: local shield on the right; meaningful service state to its left. Interaction feedback changes only the directly pressed target and does not animate the status text.
- Reuse boundary: same source data, commands, existing icon library and semantics only. Do not copy the bottom dock, center stack or floating island of Direction 1. At compact width retain an accessible 2×5 top palette rather than a hidden menu.
- Selection: Direction 1 is the default. The dock is close to the lower activation area and leaves the working canvas clear; Workbench is the alternative if the user prefers top-mounted navigation.

### Filled generation prompt
Create a compact local Windows workstation for reading verified network scope and navigating ten real destinations. Arrange operations across an exposed top glass palette and the state into a wide left-to-right reading composition. Render the same fixture as the Dock study. Use genuine glass depth, restrained local symbols and one clear heading; omit campaign-style language, counters, slogans and fabricated app names. Preserve sharp text in both contrast modes and visible check/scope/emergency actions. Compare the two studies at equal desktop dimensions.

### Output target
- Private Workbench screenshot for layout selection only. Do not merge two competing navigation systems into the default shell.

## Copy and accessibility acceptance
- No navigation ordinals. Where steps or amounts are meaningful use 1, 2, 3, not 01/02/03. Never strip padding from valid times, versions, hashes, addresses, diagnostic codes or filenames.
- Normal user states contain zero example app names, no Claude-specific process suggestion, no printed route IDs, staging metadata, mock captions, marketing slogans, decorative descriptor, station label or redundant “click here”. Do not suppress the user's own legitimate app named Claude, consent text, deadlines, genuine warnings, or legally required terms.
- A route sweep must find all ten enabled visible nav buttons before any click, then independently activate each one (keyboard and pointer), verify selected page, and restore focus correctly. Hiding a destination in Basic, compact, the overflow menu or settings does not pass.
- Geometric tests: 1100×720 and 900×630; 420×640 and 380×320 at 130% with RU/EN, glass/classic and light/dark. No covering safety actions, nav, overdue state or text. Use robust hit testing and meaningful visibility, not element count alone.
- Static and moving visual checks: test no data, service off, pending, partial, actual healthy and alarm fixtures; use no “protected” claim from configured state alone. Reduced motion/high contrast fallbacks leave the entire main menu and controls reachable. Operator never waits for a decorative effect. Test installation UI separately from real lifecycle or traffic.
- Reference (principles, not licensed assets): Apple Human Interface Guidelines Materials, https://developer.apple.com/design/human-interface-guidelines/materials ; Meet Liquid Glass, https://developer.apple.com/videos/play/wwdc2025/219/ ; Apple Color, https://developer.apple.com/design/human-interface-guidelines/color . OpenUI design workflow pinned to IamJimtheFish/openui commit ce1ca05a5965f9b95e6d4bfa143bd46615c18c32, design-skill SHA256 7d3332a3d8d7dacb2987e7a39c858c5368213a356a4e08aab3885a3e4884e618.
