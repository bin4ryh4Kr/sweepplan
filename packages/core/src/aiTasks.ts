import { routeAi, type AiProvider } from './aiRouter';
import { ADD_ONS } from './rates';
import { EXPENSE_CATEGORIES } from './operations';
import type { ResBid } from './calc';
import { checkDraft, dropInvented, mergeAreas, readAreas, readNotes, renderScope, sortNotes, type ScopeArea, type ScopeDraft } from './scopeDraft';

const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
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
  const result = await routeAi({
    task: 'home',
    system: 'You assist a house cleaner. Report only details supported by photos or notes. Use zero when unsure. Do not estimate area, price, hidden conditions, or rooms outside the photos.',
    prompt: `Walkthrough notes: ${notes.slice(0, 2400) || 'None'}. Suggest room counts, condition and visible extra work. Give a detailed room-by-room cleaning assessment with observed surfaces, specific cleaning tasks, visible buildup, and access concerns where supported. Separate observations from details that need confirmation.`,
    images,
    schema: object({ beds: { type: 'integer' }, full: { type: 'integer' }, half: { type: 'integer' }, cond: { type: 'integer', enum: [0, 25, 35, 50] }, addOns: { type: 'array', maxItems: 6, items: { type: 'string', enum: ADD_ONS.map(a => a.id) } }, notes: { type: 'string', maxLength: 2400 } }),
  }, providers);
  const ids = ADD_ONS.map(a => a.id);
  return {
    beds: count(result.beds), full: count(result.full), half: count(result.half),
    cond: images.length ? ([0, 25, 35, 50].includes(Number(result.cond)) ? Number(result.cond) as HomeGuess['cond'] : 0)
      : conditionFromNotes(notes, [0, 25, 35, 50].includes(Number(result.cond)) ? Number(result.cond) as HomeGuess['cond'] : 0),
    addOns: Array.isArray(result.addOns) ? [...new Set(result.addOns.filter((id): id is string => typeof id === 'string' && ids.includes(id) && (images.length > 0 || extraWords[id]?.test(notes))))].slice(0, 6) : [],
    notes: clean(result.notes, 2400),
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
  const result = await routeAi({
    task: 'receipt',
    system: 'Read only printed facts on this cleaning business receipt. Use an empty string or zero when unclear. Never invent a merchant, date or amount.',
    prompt: 'Read the merchant, purchase date in YYYY-MM-DD format, final amount paid, and best expense category.',
    images: [image], detail: 'high',
    schema: object({ merchant: { type: 'string' }, date: { type: 'string' }, amount: { type: 'number' }, category: { type: 'string', enum: EXPENSE_CATEGORIES } }),
  }, providers);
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
  const text = (maxLength: number) => ({ type: 'string', maxLength });
  const result = await routeAi({
    task: 'scope',
    system: "You organize a cleaner's notes into a cleaning scope. Go through the notes from start to end. For every area, list every task the notes give for it. Keep limits such as \"outside only\" with their task. Never add an area, task, method, product or price that is not in the notes.",
    // The model only sees the shape if it is shown one; the grammar alone lets it finish early.
    prompt: `Service: ${service.slice(0, 100) || 'Cleaning'}\nNotes:\n${sorted.loose.join('\n')}\n\nAnswer with JSON like this: {"areas":[{"area":"Area name","tasks":["First task","Second task"]},{"area":"Next area","tasks":["Task"]}]}\nInclude every area in the notes.`,
    schema: object({ areas: { type: 'array', minItems: 1, maxItems: 20, items: object({ area: text(60), tasks: { type: 'array', minItems: 1, maxItems: 15, items: text(200) } }) } }),
  }, providers);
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
