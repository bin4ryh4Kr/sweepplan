import { describe, expect, it } from 'vitest';
import { commercial, DEFAULT_COM, DEFAULT_COSTS, DEFAULT_RES, residential, type ResBid } from './calc';
import { DEFAULT_RATES } from './rates';
import { SAMPLE_COM, SAMPLE_COSTS as C, SAMPLE_RATES, SAMPLE_RES } from './testData';
import { balance, blankEstimate, estimateFromResidential, invoiceFromEstimate, jobNumber, repeatInvoice, total } from './docs';

const res = (o: Partial<ResBid>) => residential({ ...SAMPLE_RES, ...o }, C, SAMPLE_RATES());

describe('residential matches the rate sheet', () => {
  const sheet: [number, number, number, number][] = [[1000, 130, 225, 275], [1500, 160, 300, 400], [2000, 190, 375, 525], [2500, 225, 450, 650], [3000, 265, 525, 775]];
  it.each(sheet)('%i sq ft', (sqft, s, d, m) => {
    expect(res({ sqft, job: 'standard' }).main.price).toBe(s);
    expect(res({ sqft, job: 'deep' }).main.price).toBe(d);
    expect(res({ sqft, job: 'move' }).main.price).toBe(m);
  });
  it('extra baths', () => {
    expect(res({ full: 3, half: 2 }).main.price).toBe(245);
    expect(res({ full: 3, half: 2, job: 'deep' }).main.price).toBe(465);
  });
  it('recurring discounts and first Deep Clean', () => {
    const r = res({ sqft: 1500, job: 'biweekly' });
    expect(r.main.price).toBe(144);
    expect(r.first?.price).toBe(300);
    expect(r.firstMonth).toBe(444);
    expect(res({ sqft: 1500, job: 'weekly' }).main.price).toBe(136);
    expect(res({ sqft: 1500, job: 'monthly' }).main.price).toBe(152);
  });
  it('add-ons already in the clean are not charged', () => {
    expect(res({ job: 'deep', addOns: { oven: 1, baseboards: 1 } }).main.price).toBe(420);
    expect(res({ job: 'move', addOns: { carpet: 2, windows: 5 } }).main.price).toBe(675);
    expect(res({ addOns: { windows: 5, laundry: 2 } }).main.price).toBe(290);
  });
  it('condition, rush, Sunday, hourly, over the sheet', () => {
    expect(res({ job: 'deep', cond: 50 }).main.price).toBe(563);
    expect(res({ rush: true }).main.price).toBe(228);
    expect(res({ sunday: true }).main.price).toBe(238);
    expect(res({ job: 'hourly', hours: 1 }).main.price).toBe(90);
    expect(res({ job: 'hourly', hours: 6 }).main.price).toBe(270);
    expect(res({ sqft: 3600 }).main.price).toBe(320);
  });
  it('profit breakdown matches the web calculator', () => {
    const r = res({ sqft: 1300 });
    expect(r.main.price).toBe(160);
    expect(r.labor).toBeCloseTo(50.83, 2);
    expect(r.drive).toBeCloseTo(33.55, 2);
    expect(r.profit).toBeCloseTo(53.37, 2);
    expect(r.deposit).toBe(48);
  });
});

it('commercial sample matches the web calculator', () => {
  const r = commercial(SAMPLE_COM, C);
  expect(r.price).toBe(90);
  expect(Math.round(r.monthly)).toBe(1170);
  expect(r.floor).toBe(75);
  expect(r.high).toBe(105);
});

it('a business can use its own prices', () => {
  const R = SAMPLE_RATES();
  R.tiers[2][1] = 250; R.off.biweekly = 20; R.addOns.oven = 60; R.depositPct = 50;
  const b = { ...SAMPLE_RES, sqft: 1800, addOns: { oven: 1 } };
  expect(residential(b, C, R).main.price).toBe(310);
  expect(residential(b, C, R).deposit).toBe(155);
  expect(residential({ ...b, job: 'biweekly' }, C, R).main.price).toBe(200);
});

describe('estimates and invoices', () => {
  it('numbers jobs per client', () => {
    expect(jobNumber('Jane Smith', '2026-11-05', [])).toBe('2026-SMITH-01');
    expect(jobNumber('Sam Jones', '2026-11-05', [{ number: '2026-JONES-01' }, { number: '2026-JONES-02' }])).toBe('2026-JONES-03');
  });
  it('bid to estimate to invoice carries the deposit', () => {
    const e = estimateFromResidential({ ...SAMPLE_RES, client: 'Pat Doe', sqft: 1800 }, C, SAMPLE_RATES(), []);
    expect(e.number.endsWith('-DOE-01')).toBe(true);
    expect(total(e)).toBe(190);
    expect(e.deposit).toBe(57);
    e.depositPaid = true;
    const i = invoiceFromEstimate(e, 1007);
    expect(i.number).toBe('INV-1007');
    expect(i.terms).toBe('Due on crew arrival');
    expect(balance(i)).toBe(133);
    const n = repeatInvoice(i, 1008);
    expect(n.credit).toBe(0);
    expect(balance(n)).toBe(190);
  });
  it('blank estimate has a 30-day expiry', () => {
    const e = blankEstimate([]);
    expect(new Date(e.validUntil).getTime() - new Date(e.date).getTime()).toBe(30 * 864e5);
  });
});

it('a new install starts empty and shows no fake numbers', () => {
  const r = residential(DEFAULT_RES, DEFAULT_COSTS, DEFAULT_RATES());
  expect([r.main.price, r.main.hours, r.profit, r.deposit]).toEqual([0, 0, 0, 0]);
  expect(Number.isNaN(r.laborPct + r.perHour + r.onsite)).toBe(false);
  const c = commercial(DEFAULT_COM, DEFAULT_COSTS);
  expect(c.price).toBe(0);
  expect(Number.isFinite(c.floor + c.high + c.perHour)).toBe(true);
});
