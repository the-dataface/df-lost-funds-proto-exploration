import { describe, expect, it } from 'vitest';
import {
	computeSwarmChartLayout,
	createRecipientSwarmSimulation,
	findHoveredImpact,
	type SwarmChartRow
} from './swarm-chart';

const row = (overrides: Partial<SwarmChartRow>): SwarmChartRow => ({
	state: 'CA',
	domain: 'education',
	impact_id: 'a',
	impact: 'impact a',
	state_impact_recipients: 1,
	state_domain_recipients: 1,
	...overrides
});

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
	Math.hypot(a.x - b.x, a.y - b.y);

describe('computeSwarmChartLayout', () => {
	const rows: SwarmChartRow[] = [
		// education (domain total 90): impact "b" (60) is the largest, "a" (30) is not.
		row({
			domain: 'education',
			impact_id: 'a',
			impact: 'impact a',
			state_impact_recipients: 30,
			state_domain_recipients: 90
		}),
		row({
			domain: 'education',
			impact_id: 'b',
			impact: 'impact b',
			state_impact_recipients: 60,
			state_domain_recipients: 90
		}),
		// housing (domain total 10): only one impact, trivially the largest.
		row({
			domain: 'housing',
			impact_id: 'c',
			impact: 'impact c',
			state_impact_recipients: 10,
			state_domain_recipients: 10
		})
	];

	const layout = computeSwarmChartLayout(rows, 400, 400);

	it('sizes domain circles by domain recipient totals', () => {
		const education = layout.domains.find((d) => d.domain === 'education')!;
		const housing = layout.domains.find((d) => d.domain === 'housing')!;
		expect(education.total).toBe(90);
		expect(housing.total).toBe(10);
		expect(education.r).toBeGreaterThan(housing.r);
	});

	it('places smaller-recipient domains above larger ones (small=up, large=down)', () => {
		const education = layout.domains.find((d) => d.domain === 'education')!;
		const housing = layout.domains.find((d) => d.domain === 'housing')!;
		expect(education.y).toBeGreaterThan(housing.y);
	});

	it('reports a canvas height at least the requested minimum', () => {
		expect(layout.height).toBeGreaterThanOrEqual(400);
	});

	it('keeps every impact focus within its domain circle bounds', () => {
		for (const impact of layout.impacts) {
			const domainCircle = layout.domains.find((d) => d.domain === impact.domain)!;
			expect(distance(impact, domainCircle) + impact.r).toBeLessThanOrEqual(domainCircle.r + 1e-9);
		}
	});

	it('flags the highest-recipient impact per domain as largest, and only that one', () => {
		const educationImpacts = layout.impacts.filter((i) => i.domain === 'education');
		expect(educationImpacts.find((i) => i.impactId === 'b')!.isLargest).toBe(true);
		expect(educationImpacts.find((i) => i.impactId === 'a')!.isLargest).toBe(false);

		const housingImpacts = layout.impacts.filter((i) => i.domain === 'housing');
		expect(housingImpacts.find((i) => i.impactId === 'c')!.isLargest).toBe(true);

		for (const domain of layout.domains) {
			const flagged = layout.impacts.filter((i) => i.domain === domain.domain && i.isLargest);
			expect(flagged).toHaveLength(1);
		}
	});

	it('breaks largest-impact ties deterministically by ascending impact_id', () => {
		const tieRows: SwarmChartRow[] = [
			row({
				impact_id: 'z',
				impact: 'impact z',
				state_impact_recipients: 5,
				state_domain_recipients: 10
			}),
			row({
				impact_id: 'a',
				impact: 'impact a',
				state_impact_recipients: 5,
				state_domain_recipients: 10
			})
		];

		const { impacts } = computeSwarmChartLayout(tieRows, 400, 400);
		expect(impacts.find((i) => i.impactId === 'a')!.isLargest).toBe(true);
		expect(impacts.find((i) => i.impactId === 'z')!.isLargest).toBe(false);
	});

	it('sums per-state totals across states when given unfiltered multi-state rows ("All states")', () => {
		const multiState: SwarmChartRow[] = [
			row({
				state: 'CA',
				impact_id: 'a',
				state_impact_recipients: 30,
				state_domain_recipients: 90
			}),
			row({
				state: 'CA',
				impact_id: 'b',
				impact: 'impact b',
				state_impact_recipients: 60,
				state_domain_recipients: 90
			}),
			row({
				state: 'NY',
				impact_id: 'a',
				state_impact_recipients: 5,
				state_domain_recipients: 5
			})
		];

		const { domains, impacts } = computeSwarmChartLayout(multiState, 400, 400);
		expect(domains.find((d) => d.domain === 'education')!.total).toBe(95);
		expect(impacts.find((i) => i.impactId === 'a')!.total).toBe(35);
		expect(impacts.find((i) => i.impactId === 'b')!.total).toBe(60);
	});
});

describe('findHoveredImpact', () => {
	const impact = (overrides: Partial<Parameters<typeof findHoveredImpact>[0][number]>) => ({
		domain: 'education',
		impactId: 'a',
		impact: 'impact a',
		x: 100,
		y: 100,
		r: 10,
		total: 5,
		isLargest: false,
		...overrides
	});

	it('finds the impact whose circle contains the point', () => {
		const impacts = [impact({ impactId: 'a', x: 100, y: 100, r: 10 })];
		expect(findHoveredImpact(impacts, 105, 100)?.impactId).toBe('a');
	});

	it('returns undefined when the point is outside every circle', () => {
		const impacts = [impact({ impactId: 'a', x: 100, y: 100, r: 10 })];
		expect(findHoveredImpact(impacts, 200, 200)).toBeUndefined();
	});

	it('picks the correct circle among several non-overlapping ones', () => {
		const impacts = [
			impact({ impactId: 'a', x: 0, y: 0, r: 10 }),
			impact({ impactId: 'b', x: 100, y: 100, r: 10 })
		];
		expect(findHoveredImpact(impacts, 100, 105)?.impactId).toBe('b');
	});
});

describe('createRecipientSwarmSimulation', () => {
	const rows: SwarmChartRow[] = [
		row({
			domain: 'education',
			impact_id: 'a',
			state_impact_recipients: 30,
			state_domain_recipients: 90
		}),
		row({
			domain: 'education',
			impact_id: 'b',
			impact: 'impact b',
			state_impact_recipients: 60,
			state_domain_recipients: 90
		}),
		row({
			domain: 'housing',
			impact_id: 'c',
			impact: 'impact c',
			state_impact_recipients: 10,
			state_domain_recipients: 10
		})
	];

	const layout = computeSwarmChartLayout(rows, 400, 400);

	const runToConvergence = (seed?: number) => {
		const simulation = createRecipientSwarmSimulation(layout, 2, seed);
		while (!simulation.hasConverged()) simulation.tick();
		return simulation.dots();
	};

	it('produces exactly `state_impact_recipients` dots per impact', () => {
		const dots = runToConvergence();
		for (const impact of layout.impacts) {
			const count = dots.filter(
				(d) => d.domain === impact.domain && d.impactId === impact.impactId
			).length;
			expect(count).toBe(impact.total);
		}
	});

	it("sums dot counts per domain to that domain's recipient total", () => {
		const dots = runToConvergence();
		for (const domain of layout.domains) {
			const count = dots.filter((d) => d.domain === domain.domain).length;
			expect(count).toBe(domain.total);
		}
	});

	it('inherits the largest-impact flag from the parent impact focus', () => {
		const dots = runToConvergence();
		for (const impact of layout.impacts) {
			const impactDots = dots.filter(
				(d) => d.domain === impact.domain && d.impactId === impact.impactId
			);
			expect(impactDots.every((d) => d.isLargest === impact.isLargest)).toBe(true);
		}
	});

	it('keeps every dot within its domain circle bounds once converged', () => {
		const dots = runToConvergence();
		for (const dot of dots) {
			const domainCircle = layout.domains.find((d) => d.domain === dot.domain)!;
			expect(distance(dot, domainCircle)).toBeLessThanOrEqual(domainCircle.r + 1e-9);
		}
	});

	it('converges to the same layout for the same seeded input', () => {
		const first = runToConvergence(0.5);
		const second = runToConvergence(0.5);
		expect(second).toEqual(first);
	});
});

describe('recipient swarm retarget', () => {
	// A: education a(30) + b(60); housing c(10).
	const layoutA = computeSwarmChartLayout(
		[
			row({ impact_id: 'a', state_impact_recipients: 30, state_domain_recipients: 90 }),
			row({
				impact_id: 'b',
				impact: 'impact b',
				state_impact_recipients: 60,
				state_domain_recipients: 90
			}),
			row({
				domain: 'housing',
				impact_id: 'c',
				impact: 'impact c',
				state_impact_recipients: 10,
				state_domain_recipients: 10
			})
		],
		400,
		400
	);

	// B: education a shrinks 30->10, b stays 60; housing removed; health d(20) appears.
	const layoutB = computeSwarmChartLayout(
		[
			row({ impact_id: 'a', state_impact_recipients: 10, state_domain_recipients: 70 }),
			row({
				impact_id: 'b',
				impact: 'impact b',
				state_impact_recipients: 60,
				state_domain_recipients: 70
			}),
			row({
				domain: 'health',
				impact_id: 'd',
				impact: 'impact d',
				state_impact_recipients: 20,
				state_domain_recipients: 20
			})
		],
		400,
		400
	);

	// C: education a(5) only — everything else gone.
	const layoutC = computeSwarmChartLayout(
		[row({ impact_id: 'a', state_impact_recipients: 5, state_domain_recipients: 5 })],
		400,
		400
	);

	const countsByGroup = (dots: ReturnType<ReturnType<typeof createRecipientSwarmSimulation>['dots']>) => {
		const counts = new Map<string, number>();
		for (const dot of dots) {
			const key = `${dot.domain}/${dot.impactId}`;
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		return counts;
	};

	const expectedCounts = (layout: typeof layoutA) => {
		const counts = new Map<string, number>();
		for (const impact of layout.impacts) counts.set(`${impact.domain}/${impact.impactId}`, impact.total);
		return counts;
	};

	const advanceToRest = (sim: ReturnType<typeof createRecipientSwarmSimulation>) => {
		let guard = 0;
		while (!sim.hasConverged() && guard++ < 5000) sim.advance(1000 / 60);
		return sim.dots();
	};

	it('reconciles per-group dot counts to the new layout (grow/shrink/appear/disappear)', () => {
		const sim = createRecipientSwarmSimulation(layoutA, 2, 0.5);
		advanceToRest(sim);
		sim.retarget(layoutB);
		const dots = advanceToRest(sim);
		expect(countsByGroup(dots)).toEqual(expectedCounts(layoutB));
		expect(dots.some((d) => d.domain === 'housing')).toBe(false);
	});

	it('converges to the latest target when retargeted again mid-transition', () => {
		const sim = createRecipientSwarmSimulation(layoutA, 2, 0.5);
		advanceToRest(sim);
		sim.retarget(layoutB);
		sim.advance(1000 / 60); // a single frame in — nowhere near settled
		sim.retarget(layoutC);
		const dots = advanceToRest(sim);
		expect(countsByGroup(dots)).toEqual(expectedCounts(layoutC));
	});

	it('keeps every dot within its new domain circle bounds once settled', () => {
		const sim = createRecipientSwarmSimulation(layoutA, 2, 0.5);
		advanceToRest(sim);
		sim.retarget(layoutB);
		const dots = advanceToRest(sim);
		for (const dot of dots) {
			const domainCircle = layoutB.domains.find((d) => d.domain === dot.domain)!;
			expect(distance(dot, domainCircle)).toBeLessThanOrEqual(domainCircle.r + 1e-9);
		}
	});

	it('snaps to the settled, fully-faded result in one synchronous settle()', () => {
		const sim = createRecipientSwarmSimulation(layoutA, 2, 0.5, 350);
		advanceToRest(sim);
		sim.retarget(layoutB);
		sim.settle();
		expect(sim.hasConverged()).toBe(true);
		const dots = sim.dots();
		expect(countsByGroup(dots)).toEqual(expectedCounts(layoutB));
		expect(dots.every((d) => d.opacity === 1)).toBe(true);
	});
});
