import { expect, it } from 'vitest';
import { previewLegacyMigration } from './legacyMigration';

const legacyBackup = JSON.stringify({
  estimates: [
    { id: 'er', number: 'RES-1', date: '2026-11-01', kind: 'residential', client: { name: 'Jane' }, items: [{ name: 'Deep clean', desc: '', qty: 1, price: 200 }] },
    { id: 'ec', number: 'COM-1', date: '2026-11-01', kind: 'commercial', client: { name: 'Office' }, items: [{ name: 'Janitorial', desc: '', qty: 1, price: 400 }] },
  ],
  invoices: [
    { id: 'ir', number: 'INV-1', jobRef: 'RES-1', client: { name: 'Jane' }, items: [{ name: 'Deep clean', desc: '', qty: 1, price: 200 }] },
    { id: 'ic', number: 'INV-2', jobRef: 'COM-1', client: { name: 'Office' }, items: [{ name: 'Janitorial', desc: '', qty: 1, price: 400 }] },
  ],
  bids: [
    { id: 'br', mode: 'res', date: '2026-11-01', res: { client: 'Jane', sqft: 1200 } },
    { id: 'bc', mode: 'com', date: '2026-11-01', com: { client: 'Office', sqft: 8000 } },
  ],
  leads: [
    { id: 'lr', name: 'Jane', kind: 'residential', stage: 'Prospect', sqft: 1200, monthly: 0 },
    { id: 'lc', name: 'Office', kind: 'commercial', stage: 'Prospect', sqft: 8000, monthly: 1200 },
  ],
  workers: [{ id: 'w1', name: 'Sam', pay: 20, week: 30 }],
  shifts: [{ id: 's1', client: 'Office', day: 1, start: '09:00', hours: 2, workers: ['w1'] }],
  punches: [{ id: 'p1', worker: 'w1', client: 'Office', date: '2026-11-01', in: '09:00', out: '11:00', breakMin: 0 }],
  receipts: [{ id: 'x1', merchant: 'Supply shop', date: '2026-11-01', total: 22.5, category: 'Supplies', notes: '', photo: true }],
  trips: [{ id: 't1', date: '2026-11-01', from: 'A', to: 'B', purpose: 'Site visit', miles: 3, rate: 0.76 }],
});

it('migrates only residential records into Roomleaf', () => {
  const preview = previewLegacyMigration(legacyBackup, 'roomleaf');
  expect(preview.counts['homes:v1']).toBe(1);
  expect(preview.values['homes:v1']).toHaveLength(1);
  expect(preview.values['estimates:v1']).toHaveLength(1);
  expect(preview.values['invoices:v1']).toHaveLength(1);
  expect(preview.values['leads:v1']).toHaveLength(1);
  expect(preview.skippedReceiptPhotos).toBe(1);
});

it('migrates only commercial records into SweepPlan and converts operations records', () => {
  const preview = previewLegacyMigration(legacyBackup, 'premisefield');
  expect(preview.counts['sites:v1']).toBe(1);
  expect(preview.values['estimates:v1']).toHaveLength(1);
  expect(preview.values['invoices:v1']).toHaveLength(1);
  expect(preview.values['expenses:v1']).toEqual([{ id: 'x1', merchant: 'Supply shop', date: '2026-11-01', amount: 22.5, category: 'Supplies', notes: '' }]);
  expect(preview.values['trips:v1']).toEqual([{ id: 't1', date: '2026-11-01', purpose: 'Site visit — A to B', miles: 3, rate: 0.76 }]);
  expect(preview.values['workers:v1']).toEqual([{ id: 'w1', name: 'Sam', hourlyPay: 20, weeklyHours: 30 }]);
});

it('rejects arbitrary JSON before it can be imported', () => {
  expect(() => previewLegacyMigration('{"estimates":[]}', 'roomleaf')).toThrow(/B&M Bids backup/);
});

it('includes the correct saved contract wording for each app', () => {
  const source = JSON.parse(legacyBackup);
  source.contractWording = {
    residential: { title: 'My home contract', intro: 'Opening', terms: 'Home terms', after: 'Thank you' },
    commercial: { title: 'My commercial contract', intro: '', terms: 'Office terms', after: '' },
  };
  expect(previewLegacyMigration(JSON.stringify(source), 'roomleaf').values['contract-template:v1']).toEqual(source.contractWording.residential);
  expect(previewLegacyMigration(JSON.stringify(source), 'premisefield').values['contract-template:v1']).toEqual(source.contractWording.commercial);
});
