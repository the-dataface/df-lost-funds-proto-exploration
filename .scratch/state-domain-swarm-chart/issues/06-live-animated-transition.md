# 06 — Live animated transition wired to the dropdown

**What to build:** Changing the state dropdown (or resizing the window) visibly reflows the on-screen swarm into the new selection's shape instead of blinking to it. The chart keeps one persistent simulation for the life of the component and animates by retargeting it, so surviving dots flow to their new homes while newcomers fade in and departing dots fade out. Domain name labels glide and fade to their new positions over a short, snappy transition. The chart stays interactive and correct while transitioning, and honors the visitor's reduced-motion preference by snapping instead of animating.

**Blocked by:** 05

**Status:** ready-for-agent

- [x] The simulation and the single animation loop are created once (on the effect's first qualifying run; torn down on destroy); selection/width changes feed the persistent simulation a new layout rather than rebuilding it
- [x] A selection change reflows the current swarm into the new shape: surviving dots flow across, new dots fade in, departing dots fade out — no clear-and-refill blink
- [x] The animation loop freezes when at rest and is re-kicked by a retarget (no perpetual idle animation)
- [x] Domain labels glide and fade to their new positions over ~350 ms with an ease-in-out; labels for appearing/disappearing domains fade in/out
- [x] Canvas height holds at the larger of the old and new layout heights during the transition and snaps to the new height once it completes (no clipping mid-flight)
- [x] Dots render with their per-dot opacity so fades are visible
- [x] Hover is cleared on a selection change and re-tests against the new selection's impact clusters; tooltip content matches the new selection
- [x] With `prefers-reduced-motion: reduce`, transitions snap to the final layout (no fly/fade); the preference is read reactively so toggling it mid-session is respected
- [x] Rapidly scrubbing the dropdown stays fluid (each change re-aims from wherever the swarm currently is)
- [x] `ponytail:` note on the hand-tuned 350 ms / easing constants

**Note:** the "once on mount" seam moved into the effect's first qualifying run (guarded by `sim` existing) rather than a literal `onMount`. This sidesteps a Svelte-5 ordering hazard between `onMount` and `$effect` and the `innerWidth`-still-`undefined` deadlock; teardown stays in `onDestroy`. Same guarantees (built once, persistent, torn down on destroy).

**Follow-up (transition performance):** as first shipped, this animation froze the tab for up to ~10s on any transition to/from "All states" (~17k dots), violating spec user story 12. The per-frame loop scaled force ticks by frame duration, which spiralled into a full synchronous settle. Fixed by pacing the settle at one tick per frame, moving the reduced-motion snap to an explicit `settle()` (the `sim.advance(SNAP_MS)` calls here are now `sim.settle()`, and the `SNAP_MS` constant is gone), speeding convergence via `ALPHA_DECAY`, and batching the canvas draw. Full write-up in spec.md → "Revision — transition performance."
