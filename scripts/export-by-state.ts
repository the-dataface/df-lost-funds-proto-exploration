import { mkdirSync, writeFileSync } from 'node:fs';
import Airtable, { type Record as AirtableRecord, type FieldSet } from 'airtable';
import { csvFormat } from 'd3';

const BASE_ID = 'appJ9DWd8GICCZd9D';
const TABLE_NAME = 'By State';
const OUTPUT_URL = new URL('../static/data/by-state.csv', import.meta.url);

// Table's own field order, per the Airtable schema.
const FIELD_ORDER = [
	'impact_id_state',
	'state',
	'domain',
	'impact_id',
	'impact',
	'state_impact_recipients',
	'state_domain_recipients',
	'state_share_of_domain',
	'state_share_of_impact',
	'state_name',
	'state_domain_weight',
	'state_impact_weight',
	'amount_disrupted'
] as const;

export const recordsToRows = (
	records: Pick<AirtableRecord<FieldSet>, 'fields'>[],
	fieldOrder: readonly string[] = FIELD_ORDER
) =>
	records.map((record) =>
		Object.fromEntries(fieldOrder.map((field) => [field, record.fields[field] ?? '']))
	);

const requirePat = () => {
	const pat = process.env.AIRTABLE_PAT;
	if (!pat) {
		throw new Error('AIRTABLE_PAT is not set. Add it to .env before running this script.');
	}
	return pat;
};

const fetchAllRecords = async (pat: string) => {
	const table = new Airtable({ apiKey: pat }).base(BASE_ID)(TABLE_NAME);
	const records: AirtableRecord<FieldSet>[] = [];
	await table.select().eachPage((pageRecords, fetchNextPage) => {
		records.push(...pageRecords);
		fetchNextPage();
	});
	return records;
};

const main = async () => {
	const records = await fetchAllRecords(requirePat());
	const rows = recordsToRows(records);
	mkdirSync(new URL('../static/data/', import.meta.url), { recursive: true });
	writeFileSync(OUTPUT_URL, csvFormat(rows, FIELD_ORDER as unknown as string[]));
	console.log(`Wrote ${rows.length} rows to ${OUTPUT_URL.pathname}`);
};

if (import.meta.url === `file://${process.argv[1]}`) {
	main().catch((error: Error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
