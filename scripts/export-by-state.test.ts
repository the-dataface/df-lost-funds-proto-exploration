import { describe, expect, it } from 'vitest';
import { recordsToRows } from './export-by-state';

describe('recordsToRows', () => {
	it('maps records into the given field order, defaulting missing fields to empty string', () => {
		const fieldOrder = ['state', 'amount_disrupted'];
		const records = [
			{ fields: { state: 'CA', amount_disrupted: 1000 } },
			{ fields: { state: 'NY' } }
		];

		expect(recordsToRows(records, fieldOrder)).toEqual([
			{ state: 'CA', amount_disrupted: 1000 },
			{ state: 'NY', amount_disrupted: '' }
		]);
	});
});
