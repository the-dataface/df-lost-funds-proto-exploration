# 04 — Hover tooltip on impact sub-clusters

**What to build:** Hovering over an impact's sub-cluster of dots in the chart shows a tooltip with that impact's description and its recipient count for the selected state.

**Blocked by:** 03

- [x] Each impact sub-cluster's enclosing circle (centroid + radius, derived from the bounding extent of its dots) is available for hit-testing
- [x] On canvas `mousemove`, the pointer position is checked against sub-cluster enclosing circles (not individual dots, and not `d3.quadtree`) to determine which sub-cluster, if any, is being hovered
- [x] When hovering a sub-cluster, a tooltip appears showing that impact's `impact` description text and its recipient count for the currently selected state
- [x] Moving the pointer off all sub-clusters hides the tooltip
- [x] No click/drill-down behavior is added — hover-only

