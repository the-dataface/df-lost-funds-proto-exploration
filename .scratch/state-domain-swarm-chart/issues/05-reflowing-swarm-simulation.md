# 05 — Reflowing recipient-swarm simulation (retarget + fade lifecycle)

**What to build:** The recipient-swarm simulation can be *retargeted* from its current layout to a new one (the next state selection) instead of being rebuilt from scratch, so the existing dots reflow into the new shape. Given a new layout, it reconciles dots per `(domain, impactId)` group against what's currently on screen: survivors keep their live positions and re-point to their group's new focus, a shrunk group's surplus dots are marked dying, a grown group gains new dots at its focus, and appearing/disappearing groups are handled. Dying dots that are still visible when their group returns are reclaimable rather than resurrected as new. Every dot carries an `opacity`; the simulation is advanced by an elapsed-time delta that progresses both the force settle and the fade, and fully-faded unclaimed dots are culled. Advancing with a delta at or beyond the fade duration snaps straight to the settled/faded result (this is what the reduced-motion path in 06 uses).

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [x] The simulation exposes a way to retarget it to a new layout without discarding surviving dots; matching is per `(domain, impactId)` group
- [x] After retargeting and advancing past the fade and to convergence, the dot count for each `(domain, impactId)` equals that group's total in the new layout (groups that grew gained dots, groups that shrank lost dots, appearing/disappearing groups handled, dead dots culled)
- [x] Retargeting from a mid-transition state works: `retarget(B)` immediately followed by `retarget(C)` before settling converges to C's per-group counts, not B's
- [x] A dot stays in its `(domain, impactId)` group for its whole lifetime; only its opacity animates as it enters or leaves. (Its grey/orange *is* re-read on retarget, since "largest impact" is a per-selection property — a surviving group can legitimately gain or lose the accent between views; this snaps at transition start rather than interpolating.)
- [x] Each dot reports an `opacity`, and advancing with a delta ≥ the fade duration snaps opacity and settle to their final values

**Superseded (see spec "Revision — transition performance"):** the "advance with a delta ≥ fade duration ⇒ snap" behavior was the trigger for a frame-time→ticks death spiral on the ~17k-dot swarm, so snapping is no longer inferred from the delta. `advance` now always runs a fixed one tick per frame; the synchronous snap moved to a dedicated `settle()` method, which is what the reduced-motion path in 06 calls.
- [x] Once settled after a retarget, every dot sits within its new domain circle bounds
- [x] Unit check added to `swarm-chart.spec.ts` (plain input/output, matching existing style) covering: post-retarget per-group counts, the interruption case, post-settle containment, and the snap
- [x] `ponytail:` note on the hand-tuned fade-duration constant
