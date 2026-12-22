import type { AiInput } from './aiRequests';

/** Shared task router for both apps. Providers are supplied at runtime; no key is bundled. */
export type AiTask = 'room' | 'home' | 'receipt' | 'scope';
export type AiRequest = {
  task: AiTask;
  /** The raw job, for the online service, which builds its own prompt. */
  input?: AiInput;
  system: string;
  prompt: string;
  images?: string[];
  detail?: 'high';
  schema: Record<string, unknown>;
};
export type AiProvider = {
  id: string;
  supportsImages: boolean;
  ask: (request: AiRequest) => Promise<unknown>;
};

const imageTasks = new Set<AiTask>(['room', 'receipt']);

export function parseAiObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>;
  if (typeof value !== 'string') throw new Error('The AI returned no usable data.');
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The AI returned no usable data.');
  try {
    const parsed: unknown = JSON.parse(value.slice(start, end + 1));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      return parsed as Record<string, unknown>;
  } catch { /* handled below */ }
  throw new Error('The AI returned invalid JSON.');
}

/** Tries eligible providers in order. A rejected request is surfaced; only availability errors fail over. */
export async function routeAi(request: AiRequest, providers: AiProvider[]): Promise<Record<string, unknown>> {
  if (imageTasks.has(request.task) && !request.images?.length)
    throw new Error('Choose a photo first.');
  const eligible = providers.filter(p => !request.images?.length || p.supportsImages);
  if (!eligible.length) throw new Error('Set up a vision-capable AI provider first.');
  let lastError: unknown;
  for (const provider of eligible) {
    try { return parseAiObject(await provider.ask(request)); }
    catch (error) {
      // Authentication, invalid input and malformed answers need correction, not a second paid request.
      if (!(error instanceof AiUnavailableError)) throw error;
      lastError = error;
    }
  }
  throw lastError || new Error('No AI provider is available.');
}

export class AiUnavailableError extends Error {
  constructor(message = 'The AI provider is unavailable.') { super(message); this.name = 'AiUnavailableError'; }
}
