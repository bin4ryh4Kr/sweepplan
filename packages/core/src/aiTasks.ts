import { routeAi, type AiProvider } from './aiRouter';
import { buildRequest } from './aiRequests';
import { ADD_ONS } from './rates';
import { EXPENSE_CATEGORIES } from './operations';
import type { ResBid } from './calc';
import { normalizeRoomGuess, type RoomKind } from './roomSurvey';
import { checkDraft, dropInvented, mergeAreas, readAreas, readNotes, renderScope, sortNotes, type ScopeArea, type ScopeDraft } from './scopeDraft';

const count = (value: unknown) => { const n = Math.floor(Number(value)); return Number.isFinite(n) && n > 0 ? Math.min(n, 100) : 0; };
const clean = (value: unknown, length: number) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const extraWords: Record<string, RegExp> = {
  oven: /\boven\b/i, fridge: /\b(fridge|refrigerator)\b/i, cabinets: /\bcabinets?\b/i,
  baseboards: /\bbaseboards?\b/i, walls: /\bwalls?\b/i, pet: /\bpets?\b/i,
  garage: /\bgarage\b/i, porch: /\b(porch|patio)\b/i, windows: /\bwindows?\b/i,
  blinds: /\bblinds?\b/i, laundry: /\blaundry\b/i, carpet: /\bcarpet\b/i,
  stairs: /\bstairs?\b/i,
};
const conditionFromNotes = (notes: string, suggested: HomeGuess['cond']): HomeGuess['cond'] => {
  if (!/\b(dirty|greasy|heavy|neglected|cluttered?|filthy|stained|mold|grime|messy?)\b/i.test(notes)) return 0;
  if (!/\b(neglected|cluttered?|filthy|mold)\b/i.test(notes)) return Math.min(suggested, 25) as HomeGuess['cond'];
  return suggested;
};

export type HomeGuess = { beds: number; full: number; half: number; cond: 0 | 25 | 35 | 50; addOns: string[]; notes: string };

export async function suggestHome(providers: AiProvider[], notes: string, images: string[]): Promise<HomeGuess> {
  if (!notes.trim() && !images.length) throw new Error('Add walkthrough notes or a photo first.');
  const cond = (value: unknown) => ([0, 25, 35, 50].includes(Number(value)) ? Number(value) : 0) as HomeGuess['cond'];
  const guess: HomeGuess = { beds: 0, full: 0, half: 0, cond: 0, addOns: [], notes: '' };
  const lines: string[] = [];
  if (notes.trim()) {
    const result = await routeAi(buildRequest({ task: 'home', notes }), providers);
    const ids = ADD_ONS.map(a => a.id);
    Object.assign(guess, {
      beds: count(result.beds), full: count(result.full), half: count(result.half), cond: conditionFromNotes(notes, cond(result.cond)),
      addOns: Array.isArray(result.addOns) ? [...new Set(result.addOns.filter((id): id is string => typeof id === 'string' && ids.includes(id) && extraWords[id]?.test(notes)))].slice(0, 6) : [],
    });
    if (clean(result.notes, 1200)) lines.push(clean(result.notes, 1200));
  }
  // Each photo is read as its own room. One request with every photo at once mixed the rooms up and skipped the notes.
  const rooms: ReturnType<typeof normalizeRoomGuess>[] = [];
  for (const image of images.slice(0, 4)) {
    const room = normalizeRoomGuess(await routeAi(buildRequest({ task: 'room', images: [image] }), providers));
    if (/^not a room\b/i.test(room.name)) { lines.push(`Photo ${images.indexOf(image) + 1}: no room visible.`); continue; }
    rooms.push(room);
    lines.push(`${room.name || 'Room'}: ${room.observations.join(' ')}`);
  }
  const seen = (kind: RoomKind) => rooms.filter(room => room.kind === kind).length;
  return {
    ...guess, beds: guess.beds || seen('bedroom'), full: guess.full || seen('full-bath'), half: guess.half || seen('half-bath'),
    cond: Math.max(guess.cond, ...rooms.map(room => room.condition)) as HomeGuess['cond'], notes: lines.join('\n').slice(0, 4000),
  };
}

/** Only reviewed, observable values reach the bid. The rate sheet still computes the price. */
export function applyHomeGuess(bid: ResBid, guess: HomeGuess): Partial<ResBid> {
  const flat = Object.fromEntries(guess.addOns.filter(id => !ADD_ONS.find(a => a.id === id)?.qty).map(id => [id, 1]));
  return {
    beds: guess.beds || bid.beds, full: guess.full || bid.full, half: guess.half || bid.half,
    cond: guess.cond || bid.cond, addOns: { ...bid.addOns, ...flat },
  };
}

export type ReceiptGuess = { merchant: string; date: string; amount: number; category: string };
export async function readReceipt(providers: AiProvider[], image: string): Promise<ReceiptGuess> {
  const result = await routeAi(buildRequest({ task: 'receipt', images: [image] }), providers);
  const amount = Number(result.amount);
  return {
    merchant: clean(result.merchant, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(result.date)) ? String(result.date) : '',
    amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0,
    category: EXPENSE_CATEGORIES.includes(String(result.category)) ? String(result.category) : 'Other',
  };
}

/** The AI sorts loose notes into areas. Exclusions, frequency and the completeness check come from the notes, not the AI. */
export async function suggestScope(providers: AiProvider[], service: string, notes: string): Promise<ScopeDraft> {
  if (notes.length > 6000) throw new Error('Shorten the combined scope notes to 6,000 characters so the AI can read every instruction.');
  const read = readNotes(notes);
  const sorted = sortNotes(read.work);
  if (!sorted.areas.length && !sorted.loose.length) throw new Error('Describe the work first.');
  const finish = (areas: ScopeArea[]): ScopeDraft => ({ text: renderScope(read, areas), ...checkDraft(read, areas) });
  if (!sorted.loose.length) return finish(sorted.areas);
  const result = await routeAi(buildRequest({ task: 'scope', service, notes: sorted.loose.join('\n') }), providers);
  const areas = dropInvented(read, readAreas(result.areas));
  if (!areas.length && !sorted.areas.length) throw new Error('The AI did not return usable work. Try again, or write the scope yourself.');
  return finish(mergeAreas([...sorted.areas, ...areas]));
}

/** Pass reviewed work context without exposing client contact data or allowing AI to price it. */
export function scopeNotes(estimate: { scope?: string; items: { name: string; desc: string }[]; recurringRate: string; duration: string }, notes: string): string {
  return [
    notes.trim() && `Walkthrough notes:\n${notes.trim()}`,
    estimate.scope?.trim() && `Existing scope:\n${estimate.scope.trim()}`,
    `Services:\n${estimate.items.map(item => [item.name, item.desc].filter(Boolean).join(': ')).join('\n')}`,
    estimate.recurringRate && `Schedule reference (omit any prices): ${estimate.recurringRate}`,
    estimate.duration && `Estimated duration: ${estimate.duration}`,
  ].filter(Boolean).join('\n\n');
}
