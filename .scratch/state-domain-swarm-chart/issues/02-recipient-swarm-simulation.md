# 02 — Recipient-dot swarm simulation

> **Superseded in part** — the swarm no longer uses a many-body/charge force (it hollowed large clusters into rings at ~20k dots), and radial containment now clamps each dot to its own **impact focus** circle rather than the whole domain circle, so high-recipient impacts settle into neat filled discs. See `spec.md` → "Revision — organic layout & absolute sizing". Checkboxes below reflect the original ticket as delivered.

**What to build:** Extend `src/lib/swarm-chart.ts` with the d3 force simulation step that expands each impact focus (from ticket 01) into `state_impact_recipients` individual recipient-dots, swarmed around that focus and contained within their domain's circle. The module exposes a way for a caller to advance the simulation (tick-by-tick, for animation) and to know when it has converged/settled. Still pure and framework-agnostic — no canvas or DOM code.

**Blocked by:** 01

- [x] For each impact focus, the simulation produces exactly `state_impact_recipients` recipient-dots (each carrying at least `{x, y, domainId, impactId}`)
- [x] A many-body/collision force keeps dots from stacking exactly on top of each other; a custom radial-containment force keeps every dot inside its domain's circle radius, even after many ticks
- [x] The module exposes a way to advance the simulation by one tick (or by N ticks) and a way to query whether it has converged (e.g. via `alpha`/`alphaDecay` thresholds), so a caller can drive an animation loop and know when to stop
- [x] Dots inherit the "largest impact" flag from their parent impact (from ticket 01) so a renderer can color them without recomputing anything
- [x] A unit test asserts: the total dot count per domain equals that domain's `state_domain_recipients`; after running the simulation to convergence, every dot's position is within its domain's circle bounds; running the same input twice with a seeded/deterministic simulation produces the same converged layout (or, if randomness is unseeded, at least the same invariants hold across multiple runs)
