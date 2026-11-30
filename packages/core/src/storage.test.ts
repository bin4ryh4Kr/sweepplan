import { beforeEach, expect, it } from 'vitest';
import { readEntities, readRecords, saveRecord, upsertEntity } from './storage';

const data = new Map<string,string>();
beforeEach(() => { data.clear(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => data.get(k) || null, setItem: (k: string, v: string) => { data.set(k,v); } } }); });

it('keeps residential and commercial records in separate namespaces', () => {
  saveRecord('roomleaf:homes:v1', { bidId: '', client: 'House' });
  saveRecord('premisefield:sites:v1', { bidId: '', client: 'Office' });
  expect(readRecords<{ client: string }>('roomleaf:homes:v1').map(x => x.value.client)).toEqual(['House']);
  expect(readRecords<{ client: string }>('premisefield:sites:v1').map(x => x.value.client)).toEqual(['Office']);
});

it('updates a document without duplicating it and rejects malformed stored data', () => {
  upsertEntity('roomleaf:estimates:v1', { id: '1', status: 'Draft' });
  upsertEntity('roomleaf:estimates:v1', { id: '1', status: 'Sent' });
  expect(readEntities<{ id: string; status: string }>('roomleaf:estimates:v1')).toEqual([{ id: '1', status: 'Sent' }]);
  data.set('roomleaf:estimates:v1', '{not json');
  expect(readEntities('roomleaf:estimates:v1')).toEqual([]);
});
