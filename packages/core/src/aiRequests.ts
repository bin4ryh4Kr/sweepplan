// The four AI jobs, written once. The phone model and the online service both use these, so they cannot drift apart.
import type { AiRequest, AiTask } from './aiRouter';
import { ADD_ONS } from './rates';
import { EXPENSE_CATEGORIES } from './operations';

/** What the app sends online: only the job and its raw input. The service builds the prompt itself. */
export type AiInput = { task: AiTask; notes?: string; service?: string; images?: string[] };
export const NOTE_LIMIT: Record<AiTask, number> = { room: 1600, home: 2400, receipt: 0, scope: 6000 };
export const IMAGE_LIMIT: Record<AiTask, number> = { room: 4, home: 0, receipt: 1, scope: 0 };

const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const text = (maxLength: number) => ({ type: 'string', maxLength });
const CONDITION = 'Condition is how much extra work the visible dirt means: 0 for normal everyday use, 25 for noticeable buildup, 35 for heavy buildup, 50 for neglected. Clutter, dishes and wear are not buildup. Use 0 when unsure.';

export function buildRequest(input: AiInput): AiRequest {
  const notes = (input.notes || '').slice(0, NOTE_LIMIT[input.task]);
  const images = (input.images || []).slice(0, IMAGE_LIMIT[input.task]);
  const base = { task: input.task, images, input: { ...input, notes, images } };
  switch (input.task) {
    case 'room': return { ...base,
      system: 'You are a cleaning site survey assistant. Identify only visible facts. Never infer dimensions, square footage, or price from an image. Do not describe people, documents, screens or personal information.',
      prompt: `Room notes: ${notes || 'None'}. ${images.length > 1 ? 'All photos show the same room. ' : ''}Give the room a short plain name, its type, the visible floor and its condition. Any indoor space counts as a room, including a warehouse, garage, shop, lobby, hallway or restroom. A bathroom with a tub or shower is a full-bath; a restroom with only toilets and sinks is a half-bath; a break room is a kitchen. Use an empty floor when no floor is visible. ${CONDITION} Then list four to eight different observations. Write each as one sentence naming a surface or fixture you can see, what is on it, and the cleaning it needs, such as "Stovetop has baked-on grease around the burners; degrease and wipe down." When a surface looks clean, say it looks clean and give its routine cleaning; do not guess at dust, smudges or stains you cannot see. Never list the same surface twice. Do not mention people or personal belongings. Do not invent unseen work. Only if no photo shows an indoor space, use the name "Not a room", kind "other", and no observations.`,
      schema: object({
        name: text(60), kind: { type: 'string', enum: ['bedroom', 'full-bath', 'half-bath', 'kitchen', 'living', 'office', 'other'] },
        floor: { type: 'string', enum: ['', 'carpet', 'tile', 'wood', 'concrete'] }, condition: { type: 'integer', enum: [0, 25, 35, 50] },
        observations: { type: 'array', maxItems: 8, items: text(240) },
      }) };
    case 'home': return { ...base,
      system: "You read a house cleaner's walkthrough notes. Report only what the notes say. Use zero when the notes do not say. Do not estimate area or price.",
      prompt: `Walkthrough notes: ${notes}\nGive the room counts the notes state; "1.5 bath" means 1 full and 1 half. ${CONDITION} Words like greasy, soap scum, stained or heavy mean at least 25. Choose extras only when the notes ask for them or show the need: ${ADD_ONS.map(a => `${a.id} = ${a.name}`).join('; ')}. For notes, rewrite the cleaning needs as short plain lines, one per room or area.`,
      schema: object({ beds: { type: 'integer' }, full: { type: 'integer' }, half: { type: 'integer' }, cond: { type: 'integer', enum: [0, 25, 35, 50] }, addOns: { type: 'array', maxItems: 6, items: { type: 'string', enum: ADD_ONS.map(a => a.id) } }, notes: text(2400) }) };
    case 'receipt': return { ...base, detail: 'high',
      system: 'Read only printed facts on this cleaning business receipt. Use an empty string or zero when unclear. Never invent a merchant, date or amount.',
      prompt: 'Read the merchant, purchase date in YYYY-MM-DD format, final amount paid, and best expense category.',
      schema: object({ merchant: { type: 'string' }, date: { type: 'string' }, amount: { type: 'number' }, category: { type: 'string', enum: EXPENSE_CATEGORIES } }) };
    case 'scope': return { ...base,
      system: "You organize a cleaner's notes into a cleaning scope. Go through the notes from start to end. For every area, list every task the notes give for it. Keep limits such as \"outside only\" with their task. Never add an area, task, method, product or price that is not in the notes.",
      // The model only sees the shape if it is shown one; the grammar alone lets it finish early.
      prompt: `Service: ${(input.service || 'Cleaning').slice(0, 100)}\nNotes:\n${notes}\n\nAnswer with JSON like this: {"areas":[{"area":"Area name","tasks":["First task","Second task"]},{"area":"Next area","tasks":["Task"]}]}\nInclude every area in the notes.`,
      schema: object({ areas: { type: 'array', minItems: 1, maxItems: 20, items: object({ area: text(60), tasks: { type: 'array', minItems: 1, maxItems: 15, items: text(200) } }) } }) };
  }
}
