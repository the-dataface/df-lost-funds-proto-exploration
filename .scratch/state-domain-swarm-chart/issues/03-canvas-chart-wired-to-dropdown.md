# 03 — Canvas swarm chart wired to the state dropdown

**What to build:** Render the swarm chart on the homepage, driven by the existing state dropdown in `+page.svelte`. This is the first end-to-end demoable slice: a visitor picks a state (or "All states") and sees a labeled, colored, animated swarm chart of that state's domain/impact/recipient breakdown.

**Blocked by:** 02

- [x] A `<canvas>` element in `+page.svelte` renders the layout computed by `swarm-chart.ts` (tickets 01+02) for whichever state is currently selected in the dropdown, including the "All states" option (~20k dots)
- [x] Rendering uses plain `CanvasRenderingContext2D` drawing calls only — no `d3.select` anywhere
- [x] Each domain's dots render grey, except the domain's flagged "largest impact" sub-cluster, which renders orange
- [x] Each domain circle has its name always visible as a label (name only, no counts)
- [x] A small caption/legend near the chart explains the orange accent ("largest impact by recipients in this domain")
- [x] The overall theme is light background / grey dots / orange accent (not the dark moodboard reference)
- [x] On initial load and on every dropdown change (including switching to/from "All states"), the simulation runs from an unsettled state and visibly animates into its settled layout — no snap-cut
- [x] Once the simulation converges, the simulation stops ticking and the canvas redraw loop pauses; it only resumes on the next dropdown change
- [x] The stray `$inspect(filteredRows)` debug call in `+page.svelte` is removed as part of this change
- [x] Manually verified in-browser: chart stays responsive (no freezing/crawling) when "All states" is selected
