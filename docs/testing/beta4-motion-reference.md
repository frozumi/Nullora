# Nullora Beta 4 — shared prior motion reference

## Provenance
Recent 1.13.1 d514c38964ed960c760de6d87b4692c044c85672, 1.13.2 dcb18e0fa30d643f6a641cffa0462d444038197f, 2.0.0 Beta1 1b47ed63eaed69f77317557a98e49d20e82397fc all have **identical** central mascot engine. Thus strongest recent reference is invariant 1.13.x→Beta1. Exact relative path crates/nullora-ui/ui/js/ and blobs:
- symbol.js f85b58cfbafe222b79a72ec20eca3ffc050db37a
- stage.js 34017f2ce857c41457fb6a73d854d22f224e91e9
- stage-states.js 0a9d50fe36333d8cccbf2dfffc79a49aa2115608
- motion.js d6d7988ce65ddc671b9b190afab06a8bd00fa9a2
Also scene.js, pages/home.js, CSS fx.css, base.css.
Beta2 5d21bb388 preserves Classic Stage, changes symbol only to add pearl material, replaces Glass Home Stage with direct createSymbol idle:false. Hence no old Stage, idle, pointer, pulse, particles, frost, orbit. Beta3 ba94a3c has separate live mascot, 18 truthful poses and stricter reading; new CSS infinite blink/look/breathe and engraving not original trajectory. Preserve this better status validation, new large shield material, layout and user-approved palettes. Bring actual original motion onto them, not old geometry. OpenUI re-read; no invented metric or safety claim.

## Exact recent WAAPI motion
| Call | Target | Timing | Frames |
|---|---|---|---|
| bounce | svg origin50%55% | 260ms cubic-bezier(.2,.8,.2,1) | scale(.96),scale(1.035)@.55,scale(1) |
| blink | .eyes fill-box center | 170ms ease-in-out | scaleY(1),scaleY(.08)@.45,scaleY(1) |
| glint | clipped rect .glint |650ms cubic-bezier(.4,.1,.3,1)|translateX(0) skewX(-14deg)→translateX(130px) skewX(-14deg)|
| intro|svg once on Home|220ms ease-out, min tier1|scale(.95)→1|
| shake|span|240ms ease-out|translateX(0),−3px@.2,+3px@.45,0|
| glitch|span|180ms ease-out|translateX(0),−3px@.3,+3px@.6,0; no active alarm effect|
| glance|svg CSS vars|Stage dt interpolation|--ex=dx*1.6px,--ey=dy*1.2px|
| sleep|svg CSS var|idle after45s only active/compat|max(.08,1−amount*.92)|
CSS path outgoing dashoffset1 transition220ms cubic-bezier(.5,0,.9,.4); active dashoffset0 in520ms --ease delayed160ms+index*70ms. Circle/rect outgoing scale0 160ms ease-in; active scale1 640ms --spring delayed140ms+index*60ms. Ease cubic-bezier(.2,.8,.2,1), spring linear(0,.42 6%,.86 14%,1.06 22%,1.1 28%,1.06 36%,1.01 46%,.99 58%,1 72%,1). Outline/solid opacity240ms ease; minimal90ms no delay. Never leave stale healthy glyph visible in newer adverse state! Install actual pose synchronously and only animate decoration where safe. Idle blink2600+random*4200ms, glint7000+random*5000ms. Visible foreground connected hero + tier≥2 active, 45s idle suppresses timers. Same-channel cancellation and destroy. Old criticalFaces down/warn/lockdown/breach/off or alarm tone blocks WAAPI. Preserve newer safe behavior incl forced colors/reduced motion.

## Exact original Stage mechanics and trigger inventory
stage.js constructor 108–195; interactions/wake/tier221–318; set/moment/pulse/burst329–449; spend/idle/pointer451–566; draw568–913; scheduler926–963.
- Canvas + central .symbol.stage-sym, resize/visibility, one-time Home intro. Original symbol width34% or mini46%; do not shrink approved new larger logo. Scale decorative outer effects separately within available geometry and inspect compact.
- 15 scene states exact targets in oracle JSON (gate/frost/open/lock/dry/dim/sweep/crack/invite/alarm/face/tone). Use real verdict ID; new missing/lost/stale/failed retain distinct truthful observations, never imply measured route or protected state.
- Tier0 snap, tier1 lerp dt*9 cap1, tier2/3 springs gate70/11 open60/10 lock120/12 crack90/12 default38/12.5, dt≤.032, position+velocity settle .002. FPS cap 0/20/30/60, particles cap0/0/48/150.
- Ring radius S*.36*(1-.1*lock+.04*open+.014*beat), 96 tick marks hero (48 mini), dashed open/dry/unknown, setup invite sin(now/520). Real pause progress easing dt*6; sweep rotation dt*2.6rad/s. Actual icon orbit derives enabled bubbles via scene.js, first10 + second counterrotating6, overflow +N; hover spring220/17, icon scale1+.42*hover. No invented app icons.
- Drag threshold>5 canvas px; angle clamp±π, velocity weight.6/.4 cap±9; exponential damping exp(-dt*1.5). Mean spin .14 tier3 / .09 tier2 times state & sleep factor. Pointer follow reach max(host width,420), interpolate dt*8 to dx*2/dy*2; outside decay .92. Tier3 parallax perspective1100px approx ±5°X ±6°Y, spring120/15. Click shield non-icon blink+bounce+ripple.7; click icon triggers Bubbles with ripple.5. Wake blink+glint+ripple.6. Stage tooltip enter140ms --ease.
- Actual Home hooks feed(stage,enabled), stage.set({id:verdict.id,progress:real pause/portal fraction}), pulse(note==='found') on Quick VPN Check completion and new observed check timestamp(age decreases) pulse(!!lastCheck.ok). Both pulses missing in Beta3 new Glass; restore actual hooks, not gallery.
- Pulse beat1 and decay1.6*dt; max4 pulses. Positive t+=.95*dt ends1.05; failed t+=.7*dt ends.6 and shatter at.42 exactly once. Trail length .14. Up to5 ripples speed .9*dt, ease-out 1-(1-p)^3.
- Measured actual fixture transitions: active→down ripple.9+24 shatter particles life1.4s, no WAAPI shake in current hardened version (critical face blocks it); down→active ripple1+24 inhale life.9s+bounce/blink/glint; active→paused ripple.5+bounce; active→lockdown/breach/error stops effects with zero particles/ripple/WAAPI; active→checking ripple.4+bounce; setup→active same recovery; active→compat ripple.4, no bounce because face unchanged; partial→active ripple.4+bounce. Other transitions per exact source Stage.moment.
- Frost seeded fractal seed11/30 branches recursion5; cracks seeded5/7 lines/9 points; not blur/filter on text. Full tier3 calm visible non-idle dust interval>.16s, life5s, cap.6*150. Lock/shards burst branches and flash field are not old actual alarm callsites; don't count dormant API as live motion. Illustrative motion is not telemetry.
- Old visible connected host cancellation, detached destroy, no idle redraw after settled. 12 FPS when asleep >.9. StopEffects snaps, removes particles/pulses/ripples, clears flash/beat/sleep/dust/parallax/eyes. No interval work on hidden/inactive. Current stricter gates may cancel earlier.

## Safety and animation compatibility
Older pre-1.10 generations used more theatrical outline drawing, longer motion and clipping. The recent common renderer deliberately replaced these with shorter non-blocking gestures and instant critical poses. Do not restore masking or delaying important evidence. Historical decorative variants, if offered, must be distinct opt-in visuals and must not change or hide current protection state.

## App-wide Lab/lifecycle audit
1.13.1 32 explicit named recipes have source hooks and all remain registered/equivalent calls present in Beta3; new Glass Home substitutes different renderer and lost Stage core. Old shell startup shell-reveal on titlebar symbol +220ms Stage intro, visibility shell-wake. Ordinary close always immediate, old pointerdown caption exit-cue base145ms, no timed close wait.
Beta1 adds16 gallery recipes; only7 have direct runtime source calls. Nine not invoked: provider-row, catalog-enter, plan-select, plan-dismiss, look-switch, inspector-reveal, scope-filter, history-detail, more-open. More-open obsolete for direct Glass Dock; inspect other genuine interaction sites optionally, don't imply prior live. Beta2 five long signatures engine-remap shell-reveal→glass-awaken, route-enter→glass-glide, inspector-reveal/disclosure-open→glass-focus, catalog-save→glass-seal, exit-cue→glass-release. Cinema enabled only max tier; Beta3 adds Studio and bounded optional window-departure. Preserve old ordinary cues and new opt-in separately. Never call gallery combinations individually authored distinct animations.
Reference measurement used the pinned Beta1 production entry in an isolated Chromium fixture and direct invocation of its genuine Stage methods: 6 WAAPI keyframes, 15 scene values, 10 transitions, measured wake/pulse and critical block; no real VPN/native bridge/installer/OS actions. Not live network proof.

### Reproducing the reference
Check out the above pinned source revision separately. From its tree, the existing crates/nullora-ui/tests/preview-motion-lab-acceptance.py fixture provides isolated browser entry, memory-only preview service data, WAAPI recording, and calls log. In that fixture import ./js/stage.js, choose the connected Home .hero-stage in allStages(), then exercise the reference symbol methods and state changes. Inspect Animation.effect.getTiming()/getKeyframes(), Stage target/ripple/pulse/particle properties and visual state. Use a separate fixture for subsequent versions; do not alter the installed application or run an actual network action. These measurements establish the shared previous-version timing and dispatch reference, not Beta4 production validation.
