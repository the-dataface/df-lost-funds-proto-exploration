import { autoType, csvParse } from 'd3';
import type { PageLoad } from './$types';

interface ByStateRow {
	impact_id_state: string;
	state: string;
	domain: string;
	impact_id: string;
	impact: string;
	state_impact_recipients: number;
	state_domain_recipients: number;
	state_share_of_domain: number;
	state_share_of_impact: number;
	state_name: string;
	state_domain_weight: number;
	state_impact_weight: number;
	amount_disrupted: number | null;
}

export const load: PageLoad = async ({ fetch }) => {
	const response = await fetch('/data/by-state.csv');
	const text = await response.text();
	return { rows: csvParse<ByStateRow, string>(text, autoType) };
};
