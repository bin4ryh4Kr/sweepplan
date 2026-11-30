import { expect, it } from 'vitest';
import { expensesCsv, mileageCsv, mileageValue, payrollCsv, punchHours, visitConflicts, weeklyCapacity, type Visit, type Worker } from './operations';

it('flags overlapping visits for the same worker but not different workers', () => {
  const visits: Visit[] = [
    { id:'a',client:'A',day:0,start:'09:00',hours:2,workerIds:['w1'] },
    { id:'b',client:'B',day:0,start:'10:00',hours:2,workerIds:['w1'] },
    { id:'c',client:'C',day:0,start:'10:00',hours:2,workerIds:['w2'] },
  ];
  expect([...visitConflicts(visits)].sort()).toEqual(['a','b']);
});

it('makes spreadsheet-safe operational exports', () => {
  const workers: Worker[] = [{ id: 'w1', name: 'Pat "P"', hourlyPay: 20, weeklyHours: 40 }];
  const punch = { id: 'p', workerId: 'w1', client: 'Smith, Inc.', date: '2026-11-30', start: '09:00', end: '12:00', breakMin: 0 };
  expect(expensesCsv([{ id: 'e', merchant: 'A, Supply', date: '2026-11-30', amount: 12.5, category: 'Supplies', notes: 'Paper "towels"' }])).toContain('"A, Supply"');
  expect(mileageCsv([{ id: 't', date: '2026-11-30', purpose: 'Quote visit', miles: 10, rate: 0.7 }])).toContain('"7.00"');
  expect(payrollCsv([punch], workers)).toContain('"Pat ""P"""');
});

it('calculates crew capacity, time after breaks, and mileage', () => {
  const workers: Worker[] = [{id:'w1',name:'Pat',hourlyPay:20,weeklyHours:3}];
  const visits: Visit[] = [{id:'a',client:'A',day:0,start:'09:00',hours:4,workerIds:['w1']}];
  expect(weeklyCapacity(workers,visits).rows[0].open).toBe(-1);
  expect(weeklyCapacity(workers,visits).weeklyPay).toBe(80);
  expect(punchHours({id:'p',workerId:'w1',client:'A',date:'2026-11-27',start:'09:00',end:'12:30',breakMin:30})).toBe(3);
  expect(mileageValue({id:'t',date:'2026-11-27',purpose:'A',miles:10,rate:.7})).toBe(7);
});
