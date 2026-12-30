# Historical Home animation transfer (Beta 4)
User requested the real previous animation, not an imitation or gallery-only sample. The port preserves the old controller, not just its style.

## Reference
The exact Beta 1 release source is `1b47ed63eaed69f77317557a98e49d20e82397fc`. 1.13.1 (`d514c38964ed960c760de6d87b4692c044c85672`) and 1.13.2 (`dcb18e0fa30d643f6a641cffa0462d444038197f`) share the old Stage, state descriptions and Symbol choreography with Beta 1. The Stage's old blob is `34017f2` and original symbol blob `f85b58c`. Beta 2 switched Glass Home to a bare static shield. Beta 3 introduced distinct expressions but an unrelated blink/look CSS loop. Beta 4's mounted Glass Home now owns a real `new Stage` and original `createSymbol` via an artwork/material adapter.

- Old face spring durations, delayed stroke drawing and dot scale, 260ms body bounce, 170ms blink, 650ms glint and 220ms idle-eligible intro use the original implementation.
- Old ring springs, sweeping checking beam, progress timing, tunnel probe/pulse, frost, crack, shatter/inhale, 0.9/.4/.5/1 ripple responses, idle, look, pointer tilt and drag are reused unchanged (6 guarded source blocks, including old symbol scheduler and Stage loop).
- App orbit is real: existing enabled-app snapshot and local cached app icons feed the Stage. The Bubbles button remains a separate keyboard-accessible equivalent to the orbit's pointer shortcut.
- The same legacy state scene is used unless a refined Beta 3 reading makes it misleading: stale→unknown, lost/failed→down, explicit missing on partial→down, malformed/unknown→unknown. These are conservative visual mappings only; the actual verdict text, mask reading and service evidence remain authoritative. No state or policy is changed by the artwork.
- New faces that share an old motion identity (active/compatibility use the old `ok`; checking/recovering/diagnosing use the old `checking`) switch their refined engraving with no newly invented body bounce or stroke transition. Independent reference test checks all 225 ordered old state transitions in both appearances.
- Cold startup may initially report unknown. Never briefly show a healthy symbol to manufacture the 220ms legacy intro. If the first eligible real pose arrives within four seconds, let its 260ms original body bounce finish and play the old intro once. New input, a route change, reduced motion, hidden window or a newer reading cancels the staged decoration.
- The old `off` outline-to-solid opacity transition was 240ms, ease; dry and released now retain this exact rim fade on return, while their distinct current pearl engravings stay visible. Entering is immediate as before. The legacy outline's old eye pair is not drawn over the new face.
- Settings' ordinary FX chooser uses this same real pearl symbol adapter in Glass and preserves the old explicit-only 600/950/850/650ms demo sequence, static preview, stop and actual capability gates. It is labeled a synthetic settings sample, not live protection.
- Secondary real Stage surfaces in Glass (Bubbles, Check idle/diagnosing/results, About and the Welcome/scan wizard) reuse the same local pearl artwork, original actual scene id and original constructor options / sizing. Diagnosing maps to its real historical checking face. Classic constructs the exact original Stage. The existing compact About layout may intentionally hide its art; no layout is enlarged or forced visible.
- Glass secondary artwork respects reduced-motion, forced-colors, reduced-transparency and high-contrast caps even before the deferred media event; the original Stage and Symbol controllers still cancel the finite animations and listeners normally.
- Old warning/critical channels snap; new critical faces also snap. The old alarm's red paint changes to current neutral ink so the approved Obsidian/pearl palette remains intact (only Emergency keeps its explicit red accent). This changes pigment, not timing.
- At 33–38 CSS px dock tiles, no unreadable peer stamps below 132 px or when the compact shield occupies over 62% of the stage; the orbit state still progresses and stamps return when space allows. Tick density fits the tiny canvas. The roomy Glass orbit fits the larger pearl by using .315 radii and .84 stamp scale; the original orbital angles, phase, drag and every timing/physics coefficient remain. Classic uses the exact original .255 radius and 1 scale. Dense two-ring sets use a smaller pearl so the historic inner orbit is not swallowed. The status shield must not shrink below readability just to fit peripheral ornament.

## Verification
Run from repo root:
- `node --test crates/nullora-ui/tests/motion-legacy-parity.test.mjs`
- `python -B crates/nullora-ui/tests/preview-live-mascot.py --mini`
- `python -B crates/nullora-ui/tests/preview-legacy-mascot-entry.py`
- `python -B crates/nullora-ui/tests/preview-pearl-fx-picker.py`
- `python -B crates/nullora-ui/tests/preview-secondary-pearl.py`
- `python -B crates/nullora-ui/tests/preview-legacy-stage-film.py --reference "<clean Beta1 checkout>" --candidate . --output "<receipt dir>" --ffmpeg "<ffmpeg path>"`

The film uses real browser entry with a synthetic service, combines actual temporally sampled screenshot frames, and retains measured capture times. It is not an installed native or live-routing claim. No external request or system change is needed.
