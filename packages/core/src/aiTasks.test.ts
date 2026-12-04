import { expect, it } from 'vitest';
import { applyHomeGuess, readReceipt, suggestHome } from './aiTasks';
import { DEFAULT_RES } from './calc';

it('keeps the measured area and rate sheet outside AI home suggestions', async () => {
  const guess = await suggestHome([{ id: 'test', supportsImages: true, ask: async () => ({
    beds: 3, full: 2, half: 0, cond: 25, addOns: ['oven', 'unknown', 'windows'], notes: 'Heavy kitchen work', sqft: 9999, price: 1,
  }) }], '3 bedrooms; clean inside the oven', []);
  const bid = { ...DEFAULT_RES, sqft: 1400, full: 1, half: 1 };
  const patch = applyHomeGuess(bid, guess);
  expect(patch).not.toHaveProperty('sqft');
  expect(patch).not.toHaveProperty('price');
  expect(patch.full).toBe(2);
  expect(patch.half).toBe(1);
  expect(patch.addOns?.oven).toBe(1);
  expect(patch.addOns?.windows).toBeUndefined();
});

it('drops extras invented from notes alone', async () => {
  const guess = await suggestHome([{ id: 'test', supportsImages: true, ask: async () => ({
    beds: 2, full: 1, half: 0, cond: 35, addOns: ['stairs', 'windows'], notes: '',
  }) }], 'Two bedrooms and one bathroom; greasy stove', []);
  expect(guess.addOns).toEqual([]);
  expect(guess.cond).toBe(25);
});

it('keeps ordinary notes at normal condition even when the model exaggerates', async () => {
  const guess = await suggestHome([{ id: 'test', supportsImages: true, ask: async () => ({
    beds: 3, full: 2, half: 0, cond: 50, addOns: ['windows'], notes: '',
  }) }], 'Three bedrooms, two baths. Clean the cabinets.', []);
  expect(guess.cond).toBe(0);
  expect(guess.addOns).toEqual([]);
});

it('rejects invented receipt amounts and invalid dates', async () => {
  const guess = await readReceipt([{ id: 'test', supportsImages: true, ask: async () => ({
    merchant: 'Supply shop', date: 'tomorrow', amount: -50, category: 'Mystery',
  }) }], 'data:image/jpeg;base64,test');
  expect(guess).toEqual({ merchant: 'Supply shop', date: '', amount: 0, category: 'Other' });
});

it('preserves detailed scope output instead of cutting it at the old 600-character limit', async () => {
  const { suggestScope } = await import('./aiTasks');
  const description = 'Kitchen: clean counters, sink and the requested appliance surfaces.\n'.repeat(20);
  const result = await suggestScope([{ id: 'test', supportsImages: false, ask: async () => ({ description }) }], 'Deep cleaning', 'Kitchen counters, sink and appliance surfaces.');
  expect(result).toBe(description.trim());
});

it('lets the device grammar generate a complete detailed scope', async () => {
  const { suggestScope } = await import('./aiTasks');
  const { schemaToGrammar } = await import('./aiGrammar');
  await suggestScope([{ id: 'test', supportsImages: false, ask: async request => {
    expect(schemaToGrammar(request.schema)).toContain('char{0,4000}');
    expect(request.prompt).toContain('Do not clean the inside of the oven.');
    return { description: 'Clean the requested surfaces. Exclude the inside of the oven.' };
  } }], 'Home cleaning', 'Clean counters. Do not clean the inside of the oven.');
});

it('passes existing service context and rejects excessive notes instead of dropping exclusions', async () => {
  const { scopeNotes, suggestScope } = await import('./aiTasks');
  const notes = scopeNotes({ scope: 'Kitchen surfaces', items: [{ name: 'Deep clean', desc: 'Clean baseboards' }], recurringRate: 'Weekly', duration: 'Two hours' }, 'Exclude inside appliances');
  expect(notes).toContain('Kitchen surfaces');
  expect(notes).toContain('Clean baseboards');
  expect(notes).toContain('Weekly');
  expect(notes).toContain('Exclude inside appliances');
  let called = false;
  await expect(suggestScope([{ id: 'test', supportsImages: false, ask: async () => { called = true; return {}; } }], 'Cleaning', 'x'.repeat(6001))).rejects.toThrow(/6,000/);
  expect(called).toBe(false);
});
