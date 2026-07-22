Status: ready-for-agent

# State domain-impact swarm chart

## Problem Statement

The homepage lets a visitor pick a state from a dropdown, but the picked state's data isn't visualized anywhere — `filteredRows` is computed and immediately thrown away (`$inspect`-only). A visitor has no way to *see* how a state's lost federal funding breaks down across domains (education, health, housing, etc.) or which specific impacts within a domain affect the most recipients. The underlying `by-state.csv` encodes this richly (17 domains, 56 impacts, per-state recipient counts) but none of it is rendered.

## Solution

Add a swarm-style chart to `+page.svelte` that, for the state selected in the existing dropdown (including an "All states" aggregate), renders one cluster per domain. Each domain is placed by a `d3-force` layout — spread across the available width and ordered top-to-bottom by recipient count (fewest up, most down) so scrolling down reads as "more and more people affected." Inside each domain, a `d3.pack()` over its impacts produces impact foci, which become the centres for a second `d3-force` swarm of individual recipient dots — one dot per recipient, each contained within its own impact focus so it reads as a neat filled disc. Circle sizes are **absolute** (a fixed area-per-recipient shared across every view), so a single state renders proportionally smaller than the national picture. The domain with the largest impact (that domain's own hardest-hit sub-group) is colored orange as a wayfinding accent; everything else is grey. Changing the dropdown recomputes and re-settles the whole layout.

## User Stories

1. As a visitor, I want to pick a state from the existing dropdown, so that the chart shows only that state's data.
2. As a visitor, I want an "All states" option, so that I can see the national picture before narrowing to one state.
3. As a visitor, I want the chart grouped into one visual cluster per domain (education, health, housing, etc.), so that I can compare how many recipients are affected domain-by-domain.
4. As a visitor, I want each domain cluster's size to reflect that state's total recipient count in that domain, so that bigger clusters visually mean bigger impact.
5. As a visitor, I want each dot in a cluster to represent one recipient, so that the density of the swarm communicates scale intuitively rather than through a number alone.
6. As a visitor, I want recipients grouped into sub-blobs by which impact affects them, so that I can see that a domain's harm isn't monolithic — it's made of distinct, separately-described impacts.
7. As a visitor, I want the domain's largest impact (by recipient count) visually called out in orange, so that I have an entry point into "what's the single biggest thing hurting this domain."
8. As a visitor, I want a small legend/caption explaining what the orange accent means, so that the callout isn't a mystery.
9. As a visitor, I want each domain labeled with its name, so that I know what I'm looking at without hovering.
10. As a visitor, I want to hover over a sub-cluster (an impact's blob of dots) and see a tooltip with that impact's description and recipient count, so that I can get specifics without leaving the chart.
11. As a visitor, when I change the selected state, I want the chart to visibly re-settle into its new shape, so that the transition itself communicates "this state's picture is different from the last one."
12. As a visitor, I want the chart to stay responsive when "All states" is selected (~20k dots), so that picking the broadest view doesn't freeze or crawl the page.
13. As a maintainer, I want the pack/force layout math isolated in a pure, framework-agnostic module, so that it's unit-testable without mounting the Svelte component.
14. As a maintainer, I want the geometry math covered by a regression test, so that a future refactor can't silently break "dot counts per domain sum to the state's recipient total" or "sub-clusters stay within their domain's bounds."

## Implementation Decisions

- **Data shape.** Reuse `data.rows` from the existing `+page.ts` load (`ByStateRow[]`). No changes to the load function or CSV.
- **Grouping hierarchy.** For the selected state (or all rows, unfiltered, when "All states" is selected): group by `domain`, then by `impact_id` within each domain. A domain's weight is `state_domain_recipients`; an impact's weight is `state_impact_recipients`. Each impact expands into `state_impact_recipients` synthetic recipient-dots (these dots have no independent identity/data beyond "belongs to this impact").
- **New module `src/lib/swarm-chart.ts`** (functional style, `const` function declarations, no classes): pure functions that take the grouped rows and viewport width and return computed layout data (domain circles with labels, impact sub-cluster foci and enclosing radii, the total canvas `height` the layout needs, per-dot `{x, y, domainId, impactId}` positions, and which impact is flagged as "largest" per domain). No DOM/canvas/`d3.select` code lives here — only `d3.hierarchy`/`d3.pack`/`d3-force` math and plain data transforms.
- **Absolute sizing.** A domain circle's radius comes from a fixed `AREA_PER_RECIPIENT` constant shared across all views (`r = sqrt(total * AREA_PER_RECIPIENT / π)`), *not* from `d3.pack` normalizing to fill the canvas. This makes a single state render genuinely smaller than "All states" and gives every dot the same breathing room at every scale — which is what keeps the per-impact sub-bundles legible even at ~20k dots.
- **Layout algorithm:**
  1. **Domain placement — `d3-force`, not `d3.pack`.** Each domain circle (absolute radius, above) is pulled to a vertical target set by its *size rank* (fewest recipients up, most down, spread evenly so clusters fill downward instead of clumping small ones at the top with a lone giant at the bottom) and to a horizontal target spread across the full width (evenly spaced slots, seeded-shuffled for an organic feel so wide screens fill their whitespace). `forceCollide` keeps circles from overlapping. The module then measures the settled extent and returns the required canvas `height`.
  2. Within each domain circle, a `d3.pack()` over that domain's impacts (`state_impact_recipients` per impact) → non-overlapping impact foci positions, contained within the domain circle.
  3. A `d3-force` simulation swarms each impact's recipient-dots around its focus: `forceCollide` for spacing plus a gentle pull toward the focus centre, and a custom radial-containment force clamping each dot to **its own impact focus circle** (not the whole domain), so a high-recipient impact settles into a filled disc rather than collapsing into a crescent against the domain boundary. No many-body/charge force — its cumulative outward push doesn't scale and hollows large clusters into rings.
  4. Per domain, the impact with the highest recipient count is flagged; its dots render orange, all others grey.
- **Rendering.** `<canvas>` in `SwarmChart.svelte`, sized to the layout's returned `height` (adaptive, floored at one viewport so a tiny state isn't a stubby sliver), with an imperative draw loop reading the computed layout from `swarm-chart.ts` — an explicit, scoped exception to the "declarative Svelte template for D3 DOM work" house style, justified by the ~20k-dot "All states" case where SVG would not stay smooth. No `d3.select` is used anywhere; canvas drawing is plain `CanvasRenderingContext2D` calls.
- **Theme.** Light background, grey dots, orange accent for the domain's largest-impact sub-cluster. No ring/stroke is drawn around domains (the domain circle is an invisible containment/placement region only). Domain name labels always visible, drawn as a heading *above* each cluster (name only, no counts).
- **Legend.** A small caption near the chart explaining the orange accent ("largest impact by recipients in this domain").
- **State selection lifecycle.** Changing the dropdown (including to/from "All states") re-runs the full grouping + layout pipeline and restarts the force simulation, which visibly animates into its new settled shape (no snap-cut). Once the simulation's `alphaDecay` converges, the simulation stops ticking and the canvas redraw loop pauses; the next dropdown change restarts both.
- **Interactivity.** Hover hit-testing is per impact sub-cluster, not per dot: each sub-cluster's enclosing circle (centroid + radius, derived from its dots' bounding extent) is checked against the pointer position on canvas `mousemove`; whichever sub-cluster's enclosing circle contains the pointer shows a tooltip with that impact's `impact` text and its recipient count for the selected state.
- **"All states" handling.** Kept as a fully supported option (not dropped, not placeholder-collapsed), rendering the full ~20k-dot national swarm — this is the case that motivated choosing canvas over SVG.

## Testing Decisions

- Only the pure geometry module (`src/lib/swarm-chart.ts`) gets a unit test, per AGENTS.md ("unit tests only and only if there's a critical reason"). No component or e2e tests, and no test for the canvas draw loop itself (implementation detail, not worth mounting a canvas for).
- What the test should assert (external behavior of the module's public functions, not internal simulation mechanics):
  - For a given state's grouped rows, the number of dots produced per domain equals that domain's `state_domain_recipients`.
  - Every dot's computed position falls within its domain's circle bounds (containment holds — dots are clamped to their impact focus, which is itself packed inside the domain circle).
  - Domains are ordered vertically by recipient total (a smaller-total domain sits above a larger one), and the returned `height` is at least the requested minimum.
  - Exactly one impact per domain (the one with the highest recipient count) is flagged as "largest"; ties can resolve arbitrarily but deterministically (document the tie-break rule chosen).
- Prior art: `src/lib/vitest-examples/greet.spec.ts` (colocated `*.spec.ts`, `describe`/`it`/`expect` from `vitest`) and `scripts/export-by-state.test.ts` (colocated `*.test.ts` testing a pure exported function with plain input/output assertions, no mocking). Either colocated naming convention is acceptable; match whichever sibling files in `src/lib/` already use by the time this is implemented.

## Out of Scope

- Any change to `scripts/export-by-state.ts`, the CSV schema, or the Airtable source data.
- Click/drill-down interactions on sub-clusters (hover-only tooltip).
- Per-dot precision hit-testing (e.g. `d3.quadtree`) — sub-cluster-level hit-testing only.
- Using `amount_disrupted` (dollar figures) anywhere in this chart — it's populated for only 63 of 2227 rows (all in the `environment` domain), too sparse to encode reliably; the "largest impact" accent is recipient-count-based instead.
- A perpetual/idle animation once the simulation has settled (it freezes at rest).
- Dark theme (explicitly decided against in favor of light, despite the moodboard reference screenshot being dark).
- Mobile/responsive layout tuning beyond "it renders on the current page" — no specific breakpoint behavior was decided.

## Further Notes

- The reference screenshot that inspired this (a dense, dark, circle-packing-style moodboard image) was treated as a style reference only, not a literal spec — labels in it are largely illegible and its domain groupings don't match the real 17-domain list exactly.
- `amount_disrupted`'s sparsity (63/2227 rows) was the key data-reality finding that ruled out a "highlight known dollar amounts" version of the orange accent, in favor of "largest impact by recipient count," which is always computable.
- Per-state recipient totals range from 7 to 1,868; the "All states" aggregate is ~20,467 — this spread is why canvas was chosen over SVG and why a state's chart is expected to feel lightweight while "All states" is the deliberate stress case.

## Revision — organic layout & absolute sizing

The original build placed domains with an outer `d3.pack()`, sized every view to fill a fixed `4×`-viewport canvas, drew a ring around each domain, clamped dots to the whole domain circle, and used a many-body force in the swarm. Reviewing it on larger portrait/desktop screens surfaced four problems, all now fixed:

1. **Domains clustered toward the centre.** The outer `d3.pack()` was replaced with a `d3-force` placement that spreads domains across the width and orders them top-to-bottom by recipient rank (small up, large down), so scrolling down is a "reveal" of ever-larger affected populations.
2. **Every view looked the same size.** `d3.pack` normalizes to fill the canvas, so a single state's circles looked as big as the national ones. Sizing is now **absolute** (fixed `AREA_PER_RECIPIENT`), and canvas height is **adaptive** (floored at one viewport) rather than a fixed `4×`.
3. **"All states" pooled instead of showing sub-bundles.** Two causes: dots were clamped to the *domain* circle (so big impacts smeared into crescents against the boundary), and the swarm's many-body/charge force — negligible at state scale — hollowed large clusters into rings at ~20k dots. Fixed by clamping each dot to **its own impact focus** and removing the charge force. State-level and national views now share the same visual grammar: neat filled discs per impact.
4. **No ring / labels as headings.** The per-domain circle stroke was removed (the circle is now an invisible placement/containment region), and labels render above each cluster.

Two hand-tuned constants live in `swarm-chart.ts` and are safe to nudge: `AREA_PER_RECIPIENT` (domain spacing/envelope) and the domain-placement `forceX`/`forceY` strengths (how strictly size-ordered vs. organic the spread feels).

## Revision — transition performance (fixes user story 12)

The animated transition from 06 broke user story 12 for any selection involving "All states" (~17k dots): switching to or from it froze the tab for up to ~10s. State↔state stayed smooth, which localized the fault to dot count, not the animation itself. Root cause and fixes (all in `swarm-chart.ts` / `SwarmChart.svelte`):

1. **Death spiral in the frame loop.** `advance(elapsedMs)` scaled the number of force ticks by the frame's wall-clock duration (`round(elapsedMs / MS_PER_TICK)`). At ~17k dots a heavy frame lengthened the next `dt`, which requested more ticks, which lengthened the frame further — until `dt` crossed the fade duration, flipped the inferred `snapping` on, and dumped a full `MAX_TICKS` settle over 17k dots in one synchronous block. Fix: `advance` now runs a fixed **one tick per frame** (`TICKS_PER_FRAME`); fades stay wall-clock-driven, the settle is frame-rate paced and can never balloon. (Chrome DevTools confirmed the freeze was a handful of multi-hundred-ms synchronous frames, not sustained load; a canvas-op timing probe put drawing at only ~11% of the cost and the d3 `forceCollide` tick at ~89%.)
2. **Snap is now explicit, not inferred.** The old "advance with a delta ≥ fade duration ⇒ snap" behavior was the trigger for (1). Replaced with a dedicated `settle()` (complete fades + converge synchronously) that the reduced-motion path calls directly, so a slow/dropped animation frame can never be misread as "snap to the end."
3. **Snappier convergence.** The settle ran to full alpha rest (~300 ticks ≈ ~14s of visible reflow at 17k dots). `ALPHA_DECAY` (hand-tuned for ~80-tick convergence) makes the reflow ~4× shorter with visually equivalent packing; `MAX_TICKS_PER_ADVANCE` was lowered to match, which also cut the reduced-motion snap cost.
4. **Batched canvas draw.** Fully-opaque dots (the steady-state majority) render as one path per colour (two `fill()` calls) instead of ~17k; only mid-fade dots draw individually.

Result (measured, 17k-dot swarm, reduced-motion off): worst frame during an All-states transition dropped from ~466ms–~10s to ≤75ms; the reflow now runs ~2.9s at ~27fps with the page interactive throughout. State↔state (max ~17ms) and rapid dropdown scrubbing (max ~59ms) are unaffected.

Three hand-tuned constants now govern the transition feel: `TRANSITION_MS` (label glide + fade clock, mirrored by the sim's `DEFAULT_FADE_DURATION_MS`) and `ALPHA_DECAY` (reflow snappiness vs. packing tightness).
