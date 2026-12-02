import { expect, it } from 'vitest';
import { parseBackup } from './DataVault';

const backup = (app: string, values: Record<string, unknown>) => JSON.stringify({ format: 'cleaning-duo', app, version: 1, createdAt: '2026-11-27T00:00:00.000Z', values });

it('cannot restore a residential backup into the commercial app', () => {
  expect(() => parseBackup(backup('roomleaf', { 'homes:v1': [] }), 'premisefield')).toThrow(/SweepPlan backup/);
});

it('rejects malformed records before any data is replaced', () => {
  expect(() => parseBackup(backup('roomleaf', { 'homes:v1': [{ id: '1', value: { client: 'Jane' } }] }), 'roomleaf')).toThrow(/Invalid homes/);
  expect(() => parseBackup(backup('roomleaf', { 'other:v1': [] }), 'roomleaf')).toThrow(/unknown data/);
});

it('accepts an app scoped backup with valid records', () => {
  const value = { id: '1', updatedAt: '2026-11-27', value: { client: 'Jane', sqft: 900 } };
  const lead = { id: '2', name: 'Jane', stage: 'Prospect', sqft: 900, monthly: 0 };
  const parsed = parseBackup(backup('roomleaf', { 'homes:v1': [value], 'leads:v1': [lead] }), 'roomleaf');
  expect(parsed.values['homes:v1']).toEqual([value]);
  expect(parsed.values['leads:v1']).toEqual([lead]);
});

it('round-trips appearance and rejects invalid imported themes', () => {
  for (const app of ['roomleaf', 'premisefield'] as const) {
    const appearance = { mode: 'dark', accent: 'violet' };
    expect(parseBackup(backup(app, { 'appearance:v1': appearance }), app).values['appearance:v1']).toEqual(appearance);
    expect(() => parseBackup(backup(app, { 'appearance:v1': { mode: 'dark', accent: 'constructor' } }), app)).toThrow(/appearance/);
    expect(() => parseBackup(backup(app, { 'appearance:v1': { mode: 'invalid', accent: 'ocean' } }), app)).toThrow(/appearance/);
    expect(parseBackup(backup(app, {}), app).values).toEqual({});
  }
});

it('round-trips custom contract templates and rejects malformed wording', () => {
  for (const app of ['roomleaf', 'premisefield'] as const) {
    const template = { title: 'My contract', intro: 'Opening', terms: 'My supplied terms', after: 'Closing' };
    expect(parseBackup(backup(app, { 'contract-template:v1': template }), app).values['contract-template:v1']).toEqual(template);
    expect(() => parseBackup(backup(app, { 'contract-template:v1': { ...template, terms: 4 } }), app)).toThrow(/contract template/);
  }
});
