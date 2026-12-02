import { expect, it } from 'vitest';
import { estimateFromResidential, invoiceFromEstimate } from './docs';
import { contractFromEstimate } from './contracts';
import { SAMPLE_RES, SAMPLE_COSTS, SAMPLE_RATES } from './testData';

it('carries reviewed room tasks through estimate, invoice and agreement', () => {
  const estimate = estimateFromResidential({ ...SAMPLE_RES, survey: [{ id: 'room', name: 'Kitchen', kind: 'kitchen', floor: 'tile', condition: 0, observations: ['Clean counters', 'Exclude inside oven'], lengthFt: 10, widthFt: 10, areaSqft: 100 }] }, SAMPLE_COSTS, SAMPLE_RATES(), []);
  expect(estimate.scope).toContain('Kitchen:\n- Clean counters\n- Exclude inside oven');
  expect(invoiceFromEstimate(estimate, 1001).notes).toContain('Exclude inside oven');
  expect(contractFromEstimate(estimate, []).scope).toBe(estimate.scope);
});
