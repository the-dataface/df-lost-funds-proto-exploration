import {
	forceCollide,
	forceSimulation,
	forceX,
	forceY,
	greatest,
	hierarchy,
	max,
	min,
	pack,
	randomLcg,
	rollup,
	sum,
	type SimulationNodeDatum
} from 'd3';

/** The subset of `ByStateRow` (see `src/routes/+page.ts`) this module needs. */
export interface SwarmChartRow {
	state: string;
	domain: string;
	impact_id: string;
	impact: string;
	state_impact_recipients: number;
	state_domain_recipients: number;
}

export interface DomainCircle {
	domain: string;
	x: number;
	y: number;
	r: number;
	total: number;
}

export interface ImpactFocus {
	domain: string;
	impactId: string;
	impact: string;
	x: number;
	y: number;
	r: number;
	total: number;
	/** Highest-recipient impact in its domain; ties break by ascending `impactId`. */
	isLargest: boolean;
}

export interface SwarmChartLayout {
	domains: DomainCircle[];
	impacts: ImpactFocus[];
	/** Total canvas height the placed layout needs (>= the requested minimum). */
	height: number;
}

interface ImpactTotal {
	domain: string;
	impactId: string;
	impact: string;
	total: number;
}

/** Recursive shape `d3.hierarchy`/`d3.pack` expect: leaves omit `children`. */
interface ImpactNodeDatum extends Partial<ImpactTotal> {
	children?: ImpactNodeDatum[];
}

/**
 * `state_domain_recipients` is denormalized: it repeats on every row of a
 * domain for a given state, so it must be deduped per (domain, state) before
 * summing across states (relevant when rows span multiple states, e.g. "All
 * states"). `state_impact_recipients` has no such duplication since each row
 * is already unique per (impact_id, state).
 */
export const groupRowsByDomainAndImpact = (rows: readonly SwarmChartRow[]) => {
	const domainStateTotals = rollup(
		rows,
		(rowsForState) => rowsForState[0].state_domain_recipients,
		(row) => row.domain,
		(row) => row.state
	);
	const domainTotals = new Map(
		[...domainStateTotals].map(([domain, byState]) => [domain, sum(byState.values())])
	);

	const impactsByDomainMap = rollup(
		rows,
		(rowsForImpact): ImpactTotal => ({
			domain: rowsForImpact[0].domain,
			impactId: rowsForImpact[0].impact_id,
			impact: rowsForImpact[0].impact,
			total: sum(rowsForImpact, (row) => row.state_impact_recipients)
		}),
		(row) => row.domain,
		(row) => row.impact_id
	);
	const impactsByDomain = new Map(
		[...impactsByDomainMap].map(([domain, byImpactId]) => [domain, [...byImpactId.values()]])
	);

	return { domainTotals, impactsByDomain };
};

const largestImpactId = (impacts: readonly ImpactTotal[]) =>
	greatest(impacts, (a, b) => a.total - b.total || b.impactId.localeCompare(a.impactId))?.impactId;

/**
 * Circle area allotted per recipient, expressed as a multiple of a dot's *own*
 * area so the whole layout scales with `dotRadius`: enlarge the dots and the
 * domain/impact circles grow to match, keeping dot density constant instead of
 * overflowing circles sized for smaller dots. This is also what makes sizing
 * *absolute*: "All states" renders large and a single state renders
 * proportionally small, with identical density everywhere (which keeps the
 * per-impact sub-bundles legible even at ~20k dots). ~3.2x a dot's own area
 * leaves airy gaps between bundles (≈40px² at the r=2 default).
 * ponytail: hand-tuned multiple; nudge up for airier clusters, down for denser.
 */
const AREA_PER_RECIPIENT_MULTIPLE = 3.2;

/** Dot radius the layout assumes when a caller doesn't specify one. */
const DEFAULT_DOT_RADIUS = 2;

const areaPerRecipient = (dotRadius: number) =>
	AREA_PER_RECIPIENT_MULTIPLE * Math.PI * dotRadius * dotRadius;

/**
 * Fraction of the canvas that placed circles are expected to occupy; drives the
 * height estimate before the force settle. Lower = taller/airier, higher =
 * shorter/denser (uses more horizontal space on wide views). Only bites for
 * dense views like "All states" — sparse single-state views stay bounded by the
 * viewport height regardless.
 * ponytail: hand-tuned; a dense view can't go below ~totalArea/width tall no
 * matter how high this goes, so raising past ~0.7 stops helping.
 */
const FILL_FRACTION = 0.5;

/** Vertical room reserved above the topmost cluster for its heading label. */
const LABEL_SPACE = 20;

const domainRadius = (total: number, dotRadius: number) =>
	Math.sqrt((total * areaPerRecipient(dotRadius)) / Math.PI);

interface DomainSimNode extends SimulationNodeDatum {
	domain: string;
	total: number;
	r: number;
	targetX: number;
	targetY: number;
}

/** Seeded in-place Fisher-Yates shuffle so horizontal slot assignment is organic yet reproducible. */
const shuffle = <T>(items: T[], random: () => number): T[] => {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[items[i], items[j]] = [items[j], items[i]];
	}
	return items;
};

/**
 * Places domain circles with a force layout instead of `d3.pack`. Vertical
 * position is set by *size rank* (fewest recipients up, most down) spread
 * evenly across the extent, so clusters fill downward organically instead of
 * clumping the small ones at the top with a lone giant at the bottom.
 * Horizontal targets are spread across the full width (shuffled for an organic
 * feel) so wide screens fill their whitespace rather than stacking in a
 * center column. Collision keeps circles from overlapping. Returns settled
 * circles plus the vertical extent used.
 */
const placeDomains = (
	domainTotals: Map<string, number>,
	width: number,
	minHeight: number,
	padding: number,
	seed: number,
	dotRadius: number
): { domains: DomainCircle[]; height: number } => {
	const entries = [...domainTotals.entries()];
	if (entries.length === 0) return { domains: [], height: minHeight };

	const withR = entries.map(([domain, total]) => ({
		domain,
		total,
		r: domainRadius(total, dotRadius)
	}));
	const maxR = max(withR, (d) => d.r) ?? 0;
	const totalArea = sum(withR, (d) => Math.PI * d.r * d.r);
	const estHeight = Math.max(minHeight, totalArea / (width * FILL_FRACTION));

	const random = randomLcg(seed);
	const count = withR.length;

	// Vertical target by size rank, evenly spread — small at top, large at bottom.
	const bySize = [...withR].sort((a, b) => a.total - b.total);
	const yTop = LABEL_SPACE + maxR;
	const yBottom = Math.max(yTop, estHeight - maxR);
	const targetYByDomain = new Map(
		bySize.map((d, i) => [d.domain, yTop + (count < 2 ? 0.5 : i / (count - 1)) * (yBottom - yTop)])
	);

	// Horizontal targets: each domain gets an evenly-spaced slot fraction across
	// the width (shuffled for organic spread), mapped through its *own* radius so
	// small domains reach the edges while large ones stay central. Clamping each
	// target by its own circle (not the global maxR) is what lets a wide view use
	// its horizontal space instead of stacking every domain in a narrow central
	// column behind the single largest circle.
	const xFractions = shuffle(
		withR.map((_, i) => (count < 2 ? 0.5 : i / (count - 1))),
		random
	);
	const targetXFor = (r: number, fraction: number) => {
		const span = Math.max(width - 2 * r, 0);
		return span > 0 ? r + fraction * span : width / 2;
	};

	const nodes: DomainSimNode[] = withR.map((d, i) => {
		const targetX = targetXFor(d.r, xFractions[i]);
		return {
			domain: d.domain,
			total: d.total,
			r: d.r,
			targetX,
			targetY: targetYByDomain.get(d.domain)!,
			x: targetX,
			y: targetYByDomain.get(d.domain)!
		};
	});

	forceSimulation(nodes)
		.randomSource(random)
		.force('x', forceX<DomainSimNode>((d) => d.targetX).strength(0.18))
		.force('y', forceY<DomainSimNode>((d) => d.targetY).strength(0.35))
		.force('collide', forceCollide<DomainSimNode>((d) => d.r + padding).strength(1))
		.stop()
		.tick(320);

	for (const node of nodes) {
		node.x = Math.min(width - node.r, Math.max(node.r, node.x ?? width / 2));
	}

	const topEdge = min(nodes, (n) => (n.y ?? 0) - n.r) ?? 0;
	const shift = LABEL_SPACE - topEdge;
	for (const node of nodes) node.y = (node.y ?? 0) + shift;

	const bottomEdge = max(nodes, (n) => (n.y ?? 0) + n.r) ?? 0;
	const height = Math.max(minHeight, bottomEdge + LABEL_SPACE);

	const domains: DomainCircle[] = nodes.map((node) => ({
		domain: node.domain,
		x: node.x ?? 0,
		y: node.y ?? 0,
		r: node.r,
		total: node.total
	}));

	return { domains, height };
};

export const computeSwarmChartLayout = (
	rows: readonly SwarmChartRow[],
	width: number,
	minHeight: number,
	padding = 4,
	seed = 0.5,
	dotRadius = DEFAULT_DOT_RADIUS
): SwarmChartLayout => {
	const { domainTotals, impactsByDomain } = groupRowsByDomainAndImpact(rows);

	const { domains, height } = placeDomains(
		domainTotals,
		width,
		minHeight,
		padding,
		seed,
		dotRadius
	);

	const impacts: ImpactFocus[] = domains.flatMap((domainCircle) => {
		const domainImpacts = impactsByDomain.get(domainCircle.domain) ?? [];
		const largestId = largestImpactId(domainImpacts);

		const impactRoot = pack<ImpactNodeDatum>()
			.size([domainCircle.r * 2, domainCircle.r * 2])
			.padding(padding)(
			hierarchy<ImpactNodeDatum>({ children: domainImpacts }).sum((d) => d.total ?? 0)
		);

		return (impactRoot.children ?? []).map((node) => ({
			domain: node.data.domain ?? '',
			impactId: node.data.impactId ?? '',
			impact: node.data.impact ?? '',
			x: (node.x ?? 0) + domainCircle.x - domainCircle.r,
			y: (node.y ?? 0) + domainCircle.y - domainCircle.r,
			r: node.r,
			total: node.value ?? 0,
			isLargest: node.data.impactId === largestId
		}));
	});

	return { domains, impacts, height };
};

/**
 * Hit-tests a pointer position against each impact's enclosing circle (its
 * pack-layout centroid + radius, already sized to bound that impact's dots).
 * Sub-clusters never overlap (packed within their domain), so at most one
 * match exists.
 */
export const findHoveredImpact = (
	impacts: readonly ImpactFocus[],
	x: number,
	y: number
): ImpactFocus | undefined =>
	impacts.find((impact) => Math.hypot(x - impact.x, y - impact.y) <= impact.r);

export interface RecipientDot {
	domain: string;
	impactId: string;
	isLargest: boolean;
	x: number;
	y: number;
	/** 0-1 fade level: rising for entering dots, falling for departing ones. */
	opacity: number;
}

export interface RecipientSwarmSimulation {
	/** Advance the force settle by `n` ticks (default 1); does not touch fades. */
	tick: (n?: number) => void;
	/**
	 * Advance one animation frame: progress entering/departing fades by
	 * `elapsedMs` of wall-clock, cull finished departures, and step the force
	 * settle by a single tick. Deliberately frame-rate paced (one tick per call)
	 * rather than wall-clock paced, so a slow frame never balloons into a
	 * multi-hundred-tick synchronous settle — see `TICKS_PER_FRAME`.
	 */
	advance: (elapsedMs: number) => void;
	/**
	 * Jump straight to the finished state in one synchronous call: complete every
	 * fade (culling departures), then run enough ticks to fully settle. This is
	 * the reduced-motion / "snap" path; never call it from the animation loop.
	 */
	settle: () => void;
	/**
	 * Reconcile the live swarm to a new layout, matched per `(domain, impactId)`:
	 * survivors keep their current positions and re-aim at the new focus, surplus
	 * dots start departing, deficit dots are spawned entering at the new focus,
	 * and departing-but-still-visible dots are reclaimed if their group returns.
	 */
	retarget: (layout: SwarmChartLayout) => void;
	/** True once the force settle is at rest *and* no dot is mid-fade. */
	hasConverged: () => boolean;
	/** Current recipient-dot positions and fade levels. */
	dots: () => RecipientDot[];
}

type FadeState = 'entering' | 'stable' | 'dying';

interface RecipientNode extends SimulationNodeDatum {
	/** `(domain, impactId)` identity used to match across retargets. */
	key: string;
	domain: string;
	impactId: string;
	isLargest: boolean;
	focusX: number;
	focusY: number;
	focusR: number;
	opacity: number;
	fade: FadeState;
}

/**
 * Default wall-clock length of an enter/leave fade, mirroring `SwarmChart`'s
 * transition. ponytail: hand-tuned; keep in step with the component's clock.
 */
const DEFAULT_FADE_DURATION_MS = 350;

/** Physics ticks per animated frame — frame-rate paced, not wall-clock paced. */
const TICKS_PER_FRAME = 1;

/**
 * How fast the settle cools to rest. d3's default (~0.0228) takes ~300 ticks to
 * converge; at ~17k dots that is ~14s of visible reflow. A steeper decay lands
 * the swarm in ~80 ticks, which reads as the "short, snappy" transition the
 * feature calls for and cuts the total per-frame force work ~4x. The collision
 * force still hard-packs each disc every tick, so fewer ticks costs packing
 * quality only marginally (validated visually against the full-rest layout).
 * ponytail: hand-tuned for ~80-tick convergence; raise for airier/looser
 * settles, lower (toward 0.0228) for tighter packing at more ticks.
 */
const ALPHA_DECAY = 0.083;

/** Ticks per snap `settle()` — enough to fully converge at `ALPHA_DECAY`. */
const MAX_TICKS_PER_ADVANCE = 90;

const groupKey = (domain: string, impactId: string) => `${domain}\u0000${impactId}`;

/**
 * Hard-clamps every node back into its own *impact focus* circle each tick.
 * Containing at the impact level (not the whole domain) is what keeps each
 * impact reading as a neat, filled disc instead of collapsing into a crescent
 * against the domain boundary when an impact has many recipients.
 */
const radialContainmentForce = (nodes: readonly RecipientNode[], dotRadius: number) => () => {
	for (const node of nodes) {
		const dx = (node.x ?? node.focusX) - node.focusX;
		const dy = (node.y ?? node.focusY) - node.focusY;
		const distance = Math.hypot(dx, dy);
		const maxDistance = Math.max(node.focusR - dotRadius, 0);
		if (distance > maxDistance) {
			const scale = distance === 0 ? 0 : maxDistance / distance;
			node.x = node.focusX + dx * scale;
			node.y = node.focusY + dy * scale;
		}
	}
};

const spawnNode = (
	impact: ImpactFocus,
	random: () => number,
	dotRadius: number,
	opacity: number,
	fade: FadeState
): RecipientNode => {
	const angle = random() * 2 * Math.PI;
	const jitter = random() * Math.max(impact.r - dotRadius, 0);
	return {
		key: groupKey(impact.domain, impact.impactId),
		domain: impact.domain,
		impactId: impact.impactId,
		isLargest: impact.isLargest,
		focusX: impact.x,
		focusY: impact.y,
		focusR: impact.r,
		opacity,
		fade,
		x: impact.x + Math.cos(angle) * jitter,
		y: impact.y + Math.sin(angle) * jitter
	};
};

/**
 * Expands each impact focus (from `computeSwarmChartLayout`) into its
 * `state_impact_recipients` recipient-dots, swarmed around and contained
 * within that impact's focus circle. `seed` (0-1) drives the simulation's
 * internal randomness so identical input reproduces an identical converged
 * layout. The simulation persists across selection changes: feed it new
 * layouts with `retarget` rather than rebuilding it, so the swarm reflows.
 */
export const createRecipientSwarmSimulation = (
	{ impacts }: SwarmChartLayout,
	dotRadius = DEFAULT_DOT_RADIUS,
	seed = 0.5,
	fadeDurationMs = DEFAULT_FADE_DURATION_MS
): RecipientSwarmSimulation => {
	const random = randomLcg(seed);

	// Initial dots exist immediately (opacity 1); only later transitions fade.
	const nodes: RecipientNode[] = impacts.flatMap((impact) =>
		Array.from({ length: Math.max(Math.round(impact.total), 0) }, () =>
			spawnNode(impact, random, dotRadius, 1, 'stable')
		)
	);

	// No charge/many-body force: collision alone spaces the dots, and a gentle
	// pull toward each focus centre packs them into a filled disc. (Many-body
	// repulsion doesn't scale — with thousands of dots per impact its cumulative
	// outward push hollows the centre into a ring/crescent.)
	const simulation = forceSimulation(nodes)
		.randomSource(random)
		.alphaDecay(ALPHA_DECAY)
		.force('collide', forceCollide(dotRadius))
		.force('focusX', forceX<RecipientNode>((d) => d.focusX).strength(0.15))
		.force('focusY', forceY<RecipientNode>((d) => d.focusY).strength(0.15))
		.force('containment', radialContainmentForce(nodes, dotRadius))
		.stop();

	const retarget = ({ impacts: nextImpacts }: SwarmChartLayout) => {
		const survivorsByKey = new Map<string, RecipientNode[]>();
		for (const node of nodes) {
			const bucket = survivorsByKey.get(node.key);
			if (bucket) bucket.push(node);
			else survivorsByKey.set(node.key, [node]);
		}

		const seen = new Set<string>();
		for (const impact of nextImpacts) {
			const key = groupKey(impact.domain, impact.impactId);
			seen.add(key);
			const target = Math.max(Math.round(impact.total), 0);
			const existing = survivorsByKey.get(key) ?? [];
			const keep = Math.min(existing.length, target);

			for (let i = 0; i < keep; i++) {
				const node = existing[i];
				node.focusX = impact.x;
				node.focusY = impact.y;
				node.focusR = impact.r;
				// "largest" is per-view, so a survivor's colour tracks the new selection.
				node.isLargest = impact.isLargest;
				// Reclaim a reappearing (mid-departure) dot by ramping it back up.
				node.fade = node.opacity >= 1 ? 'stable' : 'entering';
			}
			for (let i = keep; i < existing.length; i++) existing[i].fade = 'dying';
			for (let i = existing.length; i < target; i++) {
				nodes.push(spawnNode(impact, random, dotRadius, 0, 'entering'));
			}
		}

		for (const [key, bucket] of survivorsByKey) {
			if (seen.has(key)) continue;
			for (const node of bucket) node.fade = 'dying';
		}

		// Re-index forces over the mutated node set (recomputes forceX/Y targets
		// from the updated foci) and reheat so the swarm actually reflows.
		simulation.nodes(nodes);
		simulation.alpha(1);
	};

	/** Progress fades by `fadeStep` (0-1 of full fade) and cull dead departures. */
	const progressFades = (fadeStep: number) => {
		let anyFinishedDying = false;
		for (const node of nodes) {
			if (node.fade === 'entering') {
				node.opacity = Math.min(1, node.opacity + fadeStep);
				if (node.opacity >= 1) node.fade = 'stable';
			} else if (node.fade === 'dying') {
				node.opacity = Math.max(0, node.opacity - fadeStep);
				if (node.opacity <= 0) anyFinishedDying = true;
			}
		}
		// Only pay the O(n) compaction on frames where a departure actually ended
		// (the swarm sits at ~20k dots, so most frames must skip this).
		if (anyFinishedDying) {
			for (let i = nodes.length - 1; i >= 0; i--) {
				if (nodes[i].fade === 'dying' && nodes[i].opacity <= 0) nodes.splice(i, 1);
			}
			simulation.nodes(nodes);
		}
	};

	const advance = (elapsedMs: number) => {
		progressFades(fadeDurationMs > 0 ? elapsedMs / fadeDurationMs : 1);
		// Exactly one physics tick per frame, independent of frame duration. The
		// old `elapsedMs / MS_PER_TICK` catch-up fed a death spiral on the ~17k-dot
		// "All states" swarm: a heavy frame lengthened the next dt, which requested
		// more ticks, which lengthened the frame further, until dt crossed the fade
		// duration and (via the old inferred-snap) dumped a full 320-tick settle in
		// one multi-second synchronous freeze. Fades stay wall-clock-driven; the
		// settle is frame-rate paced and can never balloon.
		// ponytail: settle wall-clock duration is now frame-rate dependent (quicker
		// on 120Hz than 60Hz). Fine for a cosmetic reflow; if it ever must be
		// wall-clock exact, use a fixed-timestep accumulator capped at a small tick
		// budget — never the unbounded dt→ticks catch-up.
		simulation.tick(TICKS_PER_FRAME);
	};

	const settle = () => {
		progressFades(1);
		simulation.tick(MAX_TICKS_PER_ADVANCE);
	};

	return {
		tick: (n = 1) => {
			simulation.tick(n);
		},
		advance,
		settle,
		retarget,
		hasConverged: () =>
			simulation.alpha() < simulation.alphaMin() && !nodes.some((node) => node.fade !== 'stable'),
		dots: () =>
			nodes.map(({ domain, impactId, isLargest, x, y, opacity }) => ({
				domain,
				impactId,
				isLargest,
				x: x ?? 0,
				y: y ?? 0,
				opacity
			}))
	};
};
