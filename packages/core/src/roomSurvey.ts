import type { ComBid, Floor, ResBid } from './calc';

export type RoomKind = 'bedroom' | 'full-bath' | 'half-bath' | 'kitchen' | 'living' | 'office' | 'other';
export const ROOM_KINDS: { id: RoomKind; label: string }[] = [
  { id: 'bedroom', label: 'Bedroom' }, { id: 'full-bath', label: 'Full bath' },
  { id: 'half-bath', label: 'Half bath' }, { id: 'kitchen', label: 'Kitchen / break room' },
  { id: 'living', label: 'Living / common area' }, { id: 'office', label: 'Office' }, { id: 'other', label: 'Other' },
];
export type SurveyRoom = {
  id: string; name: string; kind: RoomKind; floor: Floor; condition: 0 | 25 | 35 | 50;
  observations: string[]; lengthFt: number; widthFt: number; areaSqft: number;
  measurementSource?: 'manual' | 'arcore-floor-plane';
};

const clean = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const nonnegative = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0; };
const kinds = ROOM_KINDS.map(x => x.id);
const floors: Floor[] = ['', 'carpet', 'tile', 'wood', 'concrete'];

// Treat all model output as untrusted. In particular, no model field supplies area.
export function normalizeRoomGuess(value: unknown): Pick<SurveyRoom, 'name' | 'kind' | 'floor' | 'condition' | 'observations'> {
  const x = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    name: clean(x.name, 60),
    kind: kinds.includes(x.kind as RoomKind) ? x.kind as RoomKind : 'other',
    floor: floors.includes(x.floor as Floor) ? x.floor as Floor : '',
    condition: [0, 25, 35, 50].includes(Number(x.condition)) ? Number(x.condition) as SurveyRoom['condition'] : 0,
    observations: Array.isArray(x.observations) ? x.observations.filter((v): v is string => typeof v === 'string').map(v => clean(v, 240)).filter(Boolean).slice(0, 8) : [],
  };
}

export function roomArea(r: SurveyRoom): number {
  const length = nonnegative(r.lengthFt), width = nonnegative(r.widthFt);
  if (r.measurementSource === 'arcore-floor-plane') return nonnegative(r.areaSqft);
  return length && width ? Math.round(length * width * 10) / 10 : nonnegative(r.areaSqft);
}

export function surveyArea(rooms: SurveyRoom[]): number {
  return rooms.length && rooms.every(r => roomArea(r) > 0) ? Math.round(rooms.reduce((n, r) => n + roomArea(r), 0)) : 0;
}

export function applyResidentialSurvey(b: ResBid, rooms: SurveyRoom[], complete: boolean): Partial<ResBid> {
  const o: Partial<ResBid> = { survey: rooms, surveyComplete: complete };
  const area = surveyArea(rooms);
  if (complete && area) o.sqft = area;
  if (complete && rooms.length) {
    o.beds = rooms.filter(r => r.kind === 'bedroom').length;
    o.full = rooms.filter(r => r.kind === 'full-bath').length;
    o.half = rooms.filter(r => r.kind === 'half-bath').length;
  }
  if (rooms.length) o.cond = complete ? Math.max(...rooms.map(r => r.condition)) : Math.max(b.cond, ...rooms.map(r => r.condition));
  return o;
}

export function applyCommercialSurvey(b: ComBid, rooms: SurveyRoom[], complete: boolean): Partial<ComBid> {
  const o: Partial<ComBid> = { survey: rooms, surveyComplete: complete };
  if (complete && surveyArea(rooms)) {
    o.sqft = surveyArea(rooms);
    o.rooms = rooms.map(r => ({ name: r.name || ROOM_KINDS.find(k => k.id === r.kind)?.label || 'Room', sqft: roomArea(r), floor: r.floor }));
  }
  if (complete && rooms.length) {
    o.restrooms = rooms.filter(r => r.kind === 'full-bath' || r.kind === 'half-bath').length;
    o.kitchens = rooms.filter(r => r.kind === 'kitchen').length;
  }
  return o;
}
