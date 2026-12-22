import { expect, it } from 'vitest';
import { checkDraft, readNotes, renderScope } from './scopeDraft';
import { suggestScope } from './aiTasks';
import { schemaToGrammar } from './aiGrammar';
import { scopeNotes } from './aiTasks';
import { estimateFromCommercial, estimateFromResidential } from './docs';
import { SAMPLE_COM, SAMPLE_COSTS, SAMPLE_RATES, SAMPLE_RES } from './testData';

// The exact notes that lost rooms and exclusions on a real phone, 2026-12-02.
const NOTES = 'Weekly cleaning. Kitchen: wipe counters and cabinet fronts, clean sink, mop floor. Bathrooms: clean toilets, sinks, mirrors and floors. Bedrooms and living area: dust accessible surfaces and vacuum floors. Exclude windows, laundry and inside appliances.';
const FULL = [
  { area: 'Kitchen', tasks: ['wipe counters and cabinet fronts', 'clean sink', 'mop floor'] },
  { area: 'Bathrooms', tasks: ['clean toilets', 'sinks', 'mirrors', 'floors'] },
  { area: 'Bedrooms and living area', tasks: ['dust accessible surfaces', 'vacuum floors'] },
];
// The same work as loose sentences, which is what still goes to the model.
const LOOSE = 'Weekly cleaning. Wipe kitchen counters and mop the kitchen floor. Clean bathroom toilets, sinks and mirrors. Exclude windows and laundry.';
const KITCHEN = { area: 'Kitchen', tasks: ['wipe counters', 'mop floor'] };
const BATH = { area: 'Bathroom', tasks: ['clean toilets', 'sinks', 'mirrors'] };
const draft = (areas: unknown, notes = LOOSE) =>
  suggestScope([{ id: 'test', supportsImages: false, ask: async () => ({ areas }) }], 'Residential cleaning', notes);

it('files organized notes completely without asking the AI', async () => {
  const result = await suggestScope([{ id: 'test', supportsImages: false, ask: async () => { throw new Error('should not be asked'); } }], 'Cleaning', NOTES);
  expect(result).toMatchObject({ missing: [], added: [] });
  expect(result.text).toContain('Frequency: Weekly');
  expect(result.text).toContain('Bathrooms:\n- Clean toilets\n- Sinks\n- Mirrors and floors');
  expect(result.text).toContain('Bedrooms and living area:\n- Dust');
  expect(result.text).toContain('Not included:\n- Windows, laundry and inside appliances');
});

it('reports a remark beside organized rooms instead of dropping it', async () => {
  const result = await draft([], 'Kitchen: mop. Dog is friendly.');
  expect(result.missing).toEqual(['Dog is friendly']);
  expect((await draft([], 'Church cleaned every week. Nave: vacuum.')).missing).toEqual(['Church cleaned every week']);
});

it('merges loose work into an organized room', async () => {
  const result = await draft([{ area: 'kitchen', tasks: ['empty trash'] }], 'Kitchen: mop floor. Empty kitchen trash.');
  expect(result).toEqual({ text: 'Kitchen:\n- Mop floor\n- Empty trash', missing: [], added: [] });
});

it('accepts a complete AI draft of loose notes', async () => {
  const result = await draft([KITCHEN, BATH]);
  expect(result).toMatchObject({ missing: [], added: [] });
  expect(result.text).toContain('Not included:\n- Windows and laundry');
});

it('flags a room the model dropped', async () => {
  expect((await draft([KITCHEN])).missing.join()).toMatch(/toilets.*sinks.*mirrors/);
});

it('flags a task missing from its own room even when another room has it', () => {
  const lost = [FULL[0], { area: 'Bathrooms', tasks: ['clean toilets', 'mirrors', 'floors'] }, FULL[2]];
  expect(checkDraft(readNotes(NOTES), lost).missing).toEqual(['Bathrooms: sinks']);
});

it('removes areas with no basis in the notes, including an exclusion that comes back as work', async () => {
  const result = await draft([KITCHEN, BATH, { area: 'Windows', tasks: ['clean windows'] }, { area: 'Access', tasks: ['authorized personnel only'] }]);
  expect(result).toMatchObject({ missing: [], added: [] });
  expect(result.text).not.toMatch(/Windows:|authorized/);
});

it('flags an invented or excluded task placed in a real room', async () => {
  const result = await draft([{ area: 'Kitchen', tasks: [...KITCHEN.tasks, 'wash windows', 'clean oven'] }, BATH]);
  expect(result.added).toEqual(['Kitchen: wash windows', 'Kitchen: clean oven']);
});

it('never sends a bare service name to the model', async () => {
  let asked = false;
  const ask = async () => { asked = true; return { areas: [KITCHEN] }; };
  const result = await suggestScope([{ id: 'test', supportsImages: false, ask }], 'Cleaning', 'Kitchen: mop.\n\nServices:\nRecurring cleaning');
  expect(asked).toBe(false);
  expect(result.missing).toEqual([]);
  await expect(suggestScope([{ id: 'test', supportsImages: false, ask }], 'Cleaning', 'Recurring cleaning')).rejects.toThrow(/Describe the work/);
});

it('never shows the model the exclusions, or any price', async () => {
  let prompt = '';
  await suggestScope([{ id: 'test', supportsImages: false, ask: async q => { prompt = q.prompt; return { areas: [KITCHEN] }; } }],
    'Cleaning', `Walkthrough notes:\n${LOOSE}\n\nServices:\nRecurring cleaning\n\nSchedule reference (omit any prices): $180 per visit`);
  expect(prompt).toContain('kitchen counters');
  expect(prompt).not.toMatch(/laundry|180/);
});

it('separates messy limits from work', () => {
  const { work, limits } = readNotes("lobby vacuum. dont touch server room. no windows. Carpets are not included. Do not handle sharps");
  expect(work).toEqual(['lobby vacuum']);
  expect(limits).toEqual(['dont touch server room', 'no windows', 'Carpets are not included', 'Do not handle sharps']);
});

it('keeps a sentence that holds both work and a limit in both places', () => {
  const { work, limits } = readNotes('Vacuum all rooms except the office');
  expect(work).toEqual(limits);
});

it('lifts out a frequency only when it covers the whole job', () => {
  expect(readNotes('Weekly cleaning. Mop kitchen').frequency).toBe('Weekly');
  const monthly = readNotes('Wipe inside fridge monthly');
  expect(monthly.frequency).toBe('');
  expect(checkDraft(monthly, [{ area: 'Kitchen', tasks: ['wipe inside fridge'] }]).missing).toHaveLength(1);
});

it('reads its own finished scope back without turning exclusions into work', () => {
  const first = readNotes(NOTES);
  const again = readNotes(renderScope(first, FULL));
  expect(again.limits).toEqual(['Windows, laundry and inside appliances']);
  expect(again.frequency).toBe('Weekly');
  expect(again.work.join(' ')).not.toMatch(/laundry/);
  expect(checkDraft(again, FULL)).toEqual({ missing: [], added: [] });
});

it('reads added notes back as loose work, not as a room', () => {
  expect(readNotes('Kitchen:\n- Mop\n\nAlso from your notes:\n- Sweep porch').work).toEqual(['Kitchen: Mop', 'Sweep porch']);
});

it('asks the phone for at least one area and allows more than six', async () => {
  let grammar = '';
  await suggestScope([{ id: 'test', supportsImages: false, ask: async q => { grammar = schemaToGrammar(q.schema); return { areas: FULL }; } }], 'Cleaning', LOOSE);
  expect(grammar).toMatch(/\{0,19\}\) ws "\]"/);
});

it('refuses notes with no work and answers with no areas', async () => {
  await expect(draft(FULL, 'No windows.')).rejects.toThrow(/Describe the work/);
  await expect(draft([])).rejects.toThrow(/did not return/);
});

it('ignores the size and title lines of real estimates and keeps what they add', async () => {
  const ask = async () => { throw new Error('should not be asked'); };
  const providers = [{ id: 'test', supportsImages: false, ask }];
  for (const job of ['standard', 'deep', 'move', 'weekly', 'hourly'] as const) {
    const home = estimateFromResidential({ ...SAMPLE_RES, job, addOns: { oven: 1 } }, SAMPLE_COSTS, SAMPLE_RATES(), []);
    const result = await suggestScope(providers, 'Residential cleaning', scopeNotes(home, 'Kitchen: mop floor.'));
    expect(result).toMatchObject({ missing: [], added: [] });
    expect(result.text).toMatch(/Kitchen:\n- Mop floor/);
    // Move-out pricing already includes the oven, so that estimate never lists it as an add-on.
    if (job !== 'move') expect(result.text).toContain('Add-ons:\n- Inside oven');
    expect(result.text).not.toMatch(/sq ft|\$/);
  }
  const site = estimateFromCommercial({ ...SAMPLE_COM, rooms: [{ ...SAMPLE_COM.rooms[0], name: 'Lobby', sqft: 1500 }] }, SAMPLE_COSTS, []);
  const result = await suggestScope(providers, 'Commercial cleaning', scopeNotes(site, 'Lobby: vacuum.'));
  expect(result).toMatchObject({ missing: [], added: [] });
  expect(result.text).toContain('Areas:\n- Lobby (1,500 sq ft)');
  expect(result.text).toContain('Lobby:\n- Vacuum');
});
