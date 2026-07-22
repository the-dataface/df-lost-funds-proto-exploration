<script lang="ts">
	import {
		computeSwarmChartLayout,
		createRecipientSwarmSimulation,
		findHoveredImpact,
		type DomainCircle,
		type ImpactFocus,
		type RecipientSwarmSimulation,
		type SwarmChartRow
	} from './swarm-chart';
	import { easeCubicInOut } from 'd3';
	import { onDestroy } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { innerWidth, innerHeight, devicePixelRatio } from 'svelte/reactivity/window';

	const DOT_RADIUS = 4;
	const DOT_COLOR = '#9ca3af';
	const LARGEST_COLOR = '#f97316';
	const LABEL_COLOR = '#334155';
	const MAX_WIDTH = 1440;
	// The layout height grows with DOT_RADIUS² (packing ~17k non-overlapping dots
	// needs area ∝ r²), so a large radius can demand a multi-GB canvas that blows
	// past the browser's ~32767px dimension cap and OOMs the tab. Clamp the
	// backing store to a safe dimension and pixel budget.
	// ponytail: the full "All states" swarm (~17k dots) can't stay crisp above
	// ~r=3 — past the cap the chart degrades to lower resolution instead of
	// crashing. Upgrade path: tile/virtualize the canvas for large radii.
	const MAX_CANVAS_DIM = 16384;
	const MAX_CANVAS_PIXELS = 256 * 1024 * 1024;
	// ponytail: hand-tuned transition length; keep in step with swarm-chart's fade clock.
	const TRANSITION_MS = 350;

	let { rows }: { rows: readonly SwarmChartRow[] } = $props();

	const reduce = new MediaQuery('(prefers-reduced-motion: reduce)');

	let canvas: HTMLCanvasElement | undefined = $state();
	let cssWidth = $state(0);
	let cssHeight = $state(0);
	let impacts: ImpactFocus[] = $state([]);
	let hovered: ImpactFocus | undefined = $state();
	let pointer = $state({ x: 0, y: 0 });

	// Imperative render state — deliberately outside the reactive graph so the
	// draw loop can mutate it every frame without scheduling effects.
	let ctx: CanvasRenderingContext2D | null = null;
	let sim: RecipientSwarmSimulation | undefined;
	let renderWidth = 0;
	let displayHeight = 0;
	let targetHeight = 0;
	let renderDpr = 1;
	let rafId = 0;
	let lastTs = 0;
	let labelStart = 0;

	interface Label {
		domain: string;
		x: number;
		y: number;
		opacity: number;
		fromX: number;
		fromY: number;
		fromOpacity: number;
		toX: number;
		toY: number;
		toOpacity: number;
	}
	let labels: Label[] = [];

	const labelAnchor = (d: DomainCircle) => ({ x: d.x, y: d.y - d.r - 4 });

	/**
	 * Reconcile labels to the new domain set: survivors glide from their current
	 * spot to the new anchor, appearing domains fade in at their anchor, departing
	 * ones fade out in place. `snap` jumps straight to the resolved state.
	 */
	const buildLabels = (domains: readonly DomainCircle[], snap: boolean) => {
		const prev = new Map(labels.map((l) => [l.domain, l]));
		const seen: Record<string, true> = {};
		const next: Label[] = [];

		for (const domain of domains) {
			seen[domain.domain] = true;
			const anchor = labelAnchor(domain);
			const from = prev.get(domain.domain);
			next.push({
				domain: domain.domain,
				x: from?.x ?? anchor.x,
				y: from?.y ?? anchor.y,
				opacity: from?.opacity ?? 0,
				fromX: from?.x ?? anchor.x,
				fromY: from?.y ?? anchor.y,
				fromOpacity: from?.opacity ?? 0,
				toX: anchor.x,
				toY: anchor.y,
				toOpacity: 1
			});
		}
		for (const l of labels) {
			if (seen[l.domain]) continue;
			next.push({
				...l,
				fromX: l.x,
				fromY: l.y,
				fromOpacity: l.opacity,
				toX: l.x,
				toY: l.y,
				toOpacity: 0
			});
		}

		if (snap) {
			labels = next
				.map((l) => ({ ...l, x: l.toX, y: l.toY, opacity: l.toOpacity }))
				.filter((l) => l.toOpacity > 0);
		} else {
			labels = next;
		}
	};

	// Effective DPR, reduced from the device's so the backing store never exceeds
	// MAX_CANVAS_DIM per side or MAX_CANVAS_PIXELS total. Only bites for very tall
	// layouts (large DOT_RADIUS); normal views render at full device resolution.
	const effectiveDpr = () => {
		if (!renderWidth || !displayHeight) return renderDpr;
		let d = Math.min(renderDpr, MAX_CANVAS_DIM / renderWidth, MAX_CANVAS_DIM / displayHeight);
		const pixels = renderWidth * displayHeight * d * d;
		if (pixels > MAX_CANVAS_PIXELS) d *= Math.sqrt(MAX_CANVAS_PIXELS / pixels);
		return d;
	};

	const resizeBacking = () => {
		if (!canvas || !ctx) return;
		const d = effectiveDpr();
		canvas.width = Math.max(1, Math.round(renderWidth * d));
		canvas.height = Math.max(1, Math.round(displayHeight * d));
		// setTransform (not scale) so repeated resizes don't compound the scale.
		ctx.setTransform(d, 0, 0, d, 0, 0);
	};

	const draw = () => {
		if (!ctx || !sim) return;
		ctx.clearRect(0, 0, renderWidth, displayHeight);

		// Fully-opaque dots (the steady-state majority — up to ~17k) are batched
		// into one path per colour so the frame costs two fills instead of ~17k.
		// Only mid-fade dots, which need a per-dot globalAlpha, are drawn singly.
		const dots = sim.dots();
		ctx.globalAlpha = 1;
		for (const [color, largest] of [
			[DOT_COLOR, false],
			[LARGEST_COLOR, true]
		] as const) {
			ctx.beginPath();
			for (const dot of dots) {
				if (dot.opacity < 1 || dot.isLargest !== largest) continue;
				ctx.moveTo(dot.x + DOT_RADIUS, dot.y);
				ctx.arc(dot.x, dot.y, DOT_RADIUS, 0, 2 * Math.PI);
			}
			ctx.fillStyle = color;
			ctx.fill();
		}
		for (const dot of dots) {
			if (dot.opacity >= 1) continue;
			ctx.globalAlpha = dot.opacity;
			ctx.beginPath();
			ctx.arc(dot.x, dot.y, DOT_RADIUS, 0, 2 * Math.PI);
			ctx.fillStyle = dot.isLargest ? LARGEST_COLOR : DOT_COLOR;
			ctx.fill();
		}

		ctx.font = '600 13px sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'bottom';
		ctx.fillStyle = LABEL_COLOR;
		for (const l of labels) {
			ctx.globalAlpha = l.opacity;
			ctx.fillText(l.domain, l.x, l.y);
		}
		ctx.globalAlpha = 1;
	};

	const step = (ts: number) => {
		if (!sim) return;
		const dt = lastTs ? ts - lastTs : 1000 / 60;
		lastTs = ts;

		sim.advance(dt);

		const p = easeCubicInOut(Math.min(1, (ts - labelStart) / TRANSITION_MS));
		for (const l of labels) {
			l.x = l.fromX + (l.toX - l.fromX) * p;
			l.y = l.fromY + (l.toY - l.fromY) * p;
			l.opacity = l.fromOpacity + (l.toOpacity - l.fromOpacity) * p;
		}

		const labelsDone = ts - labelStart >= TRANSITION_MS;
		const settled = sim.hasConverged();
		if (settled && labelsDone && displayHeight !== targetHeight) {
			displayHeight = targetHeight;
			cssHeight = displayHeight;
			resizeBacking();
		}

		draw();

		if (settled && labelsDone) {
			labels = labels.filter((l) => l.toOpacity > 0);
			rafId = 0;
			lastTs = 0;
			return;
		}
		rafId = requestAnimationFrame(step);
	};

	const kick = () => {
		if (rafId) return;
		lastTs = 0;
		rafId = requestAnimationFrame(step);
	};

	$effect(() => {
		const w = Math.min(innerWidth.current ?? 0, MAX_WIDTH);
		const minHeight = innerHeight.current ?? 0;
		const dpr = devicePixelRatio.current || 1;
		const currentRows = rows;
		const wantsReduce = reduce.current;
		if (!canvas || !w || !minHeight) return;
		if (!ctx) ctx = canvas.getContext('2d');
		if (!ctx) return;

		const layout = computeSwarmChartLayout(
			currentRows,
			w,
			minHeight,
			undefined,
			undefined,
			DOT_RADIUS
		);
		renderWidth = w;
		renderDpr = dpr;
		cssWidth = w;
		impacts = layout.impacts;

		if (!sim) {
			sim = createRecipientSwarmSimulation(layout, DOT_RADIUS);
			targetHeight = layout.height;
			displayHeight = layout.height;
			cssHeight = layout.height;
			resizeBacking();
			buildLabels(layout.domains, true);
			labelStart = performance.now();
			if (wantsReduce) {
				sim.settle();
				draw();
			} else {
				kick();
			}
			return;
		}

		// Selection or viewport changed: reflow the existing swarm.
		hovered = undefined;
		targetHeight = layout.height;
		displayHeight = Math.max(displayHeight, targetHeight); // hold at max, snap back when done
		cssHeight = displayHeight;
		resizeBacking();
		sim.retarget(layout);
		buildLabels(layout.domains, wantsReduce);
		labelStart = performance.now();

		if (wantsReduce) {
			sim.settle();
			displayHeight = targetHeight;
			cssHeight = displayHeight;
			resizeBacking();
			draw();
		} else {
			kick();
		}
	});

	onDestroy(() => {
		if (rafId) cancelAnimationFrame(rafId);
	});

	const onPointerMove = (event: MouseEvent) => {
		pointer = { x: event.clientX, y: event.clientY };
		hovered = findHoveredImpact(impacts, event.offsetX, event.offsetY);
	};

	const onPointerLeave = () => {
		hovered = undefined;
	};
</script>

<canvas
	bind:this={canvas}
	style:width="{cssWidth}px"
	style:height="{cssHeight}px"
	class="mx-auto bg-white"
	onmousemove={onPointerMove}
	onmouseleave={onPointerLeave}
></canvas>

{#if hovered}
	<div
		class="pointer-events-none fixed z-10 max-w-xs -translate-x-1/2 -translate-y-full rounded bg-slate-800 px-2 py-1 text-xs text-white shadow"
		style:left="{pointer.x}px"
		style:top="{pointer.y - 8}px"
	>
		<p class="font-semibold">{hovered.impact}</p>
		<p>{hovered.total} recipients</p>
	</div>
{/if}
