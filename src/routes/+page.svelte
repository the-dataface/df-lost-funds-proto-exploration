<script lang="ts">
	import SwarmChart from '$lib/SwarmChart.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let selected = $state('All states');

	let stateNames = $derived([...new Set(data.rows.map((row) => row.state_name))].sort());

	let filteredRows = $derived(
		selected === 'All states' ? data.rows : data.rows.filter((row) => row.state_name === selected)
	);
</script>

<select bind:value={selected} class="mx-auto my-10 block">
	<option>All states</option>
	{#each stateNames as stateName (stateName)}
		<option value={stateName}>{stateName}</option>
	{/each}
</select>

<SwarmChart rows={filteredRows} />

<p class="mbs-4 mbe-10 text-center text-sm text-slate-600">
	<span class="inline-block h-2.5 w-2.5 rounded-full bg-orange-500 align-middle"></span>
	Largest impact by recipients in this domain
</p>
