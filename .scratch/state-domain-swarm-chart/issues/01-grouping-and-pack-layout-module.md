# 01 — Grouping + nested pack layout module

> **Superseded in part** — the domain layer no longer uses `d3.pack()`. Domain circles are now placed by a `d3-force` layout (size-ranked vertically, spread across the width) with absolute sizing. Impact foci inside each domain still use `d3.pack()`. See `spec.md` → "Revision — organic layout & absolute sizing" for current behavior. Checkboxes below reflect the original ticket as delivered.

**What to build:** A pure, framework-agnostic module (`src/lib/swarm-chart.ts`) that turns a state's `by-state.csv` rows into a static (non-swarmed) layout skeleton: one non-overlapping circle per domain, sized by that domain's recipient total for the selected state, and — nested inside each domain circle — one non-overlapping focus point per impact, sized by that impact's recipient count. The domain's single highest-recipient impact is flagged as "largest." This ticket has no dots, no canvas, no Svelte wiring — it's the geometry seam the rest of the feature is verified against.

**Blocked by:** None — can start immediately

- [x] Given a set of rows for one state (or the unfiltered full dataset for "All states"), the module groups rows by `domain`, then by `impact_id` within each domain
- [x] `d3.pack()` is used over domain totals (`state_domain_recipients`) to produce non-overlapping domain circle centers + radii
- [x] A second `d3.pack()` runs within each domain circle over that domain's impact totals (`state_impact_recipients`) to produce non-overlapping impact foci positions, contained within their parent domain circle
- [x] For each domain, exactly one impact — the one with the highest recipient count — is flagged as "largest"; ties resolve via a documented, deterministic rule (e.g. first by `impact_id` sort order)
- [x] The module exports plain functions only (no classes), consistent with the repo's functional-style preference; no `d3.select` or any DOM/canvas code appears in this module
- [x] A unit test (colocated `*.spec.ts` or `*.test.ts`, matching whatever convention already exists in `src/lib/` at implementation time) asserts: domain circle radii ordering reflects recipient totals, every impact focus stays within its domain's circle bounds, and the "largest impact" flag lands on the correct impact for a constructed fixture with a known answer
