// Keeps an AI scope draft honest. A small on-phone model is good at sorting work into areas, but it can drop a room or
// turn an exclusion into a task. So exclusions never reach the model: they are carried over from the notes word for
// word, and the draft is compared with the notes in both directions before anyone uses it.

export type ScopeArea = { area: string; tasks: string[] };
export type ScopeNotes = { frequency: string; work: string[]; limits: string[] };
export type ScopeDraft = { text: string; missing: string[]; added: string[] };

const START_LIMIT = /^(?:please\s+)?(?:exclud\w*|except\b|do not\b|don['’]?t\b|never\b|skip\b|avoid\b|no\b|not\b)/i;
const END_LIMIT = /^[^,]*\b(?:not (?:included|needed|required)|excluded|off[- ]limits)$/i;
const HAS_LIMIT = /\b(?:exclud\w*|except|not|don['’]?t|never|skip|avoid|no|without)\b/i;
const FREQUENCY = /\b(?:(?:bi|semi)-?)?(?:weekly|monthly|nightly|daily)\b|\bevery (?:other |\d+ )?(?:day|night|week|month)s?\b|\b(?:once|twice|\d+ ?(?:x|times)) (?:a|per) (?:day|week|month)\b/i;
const LABELS = /^(?:walkthrough notes|existing scope|services):?$/i;
const REFERENCE = /^(?:schedule reference|estimated duration)\b/i;
// Estimates fill service lines with a title and home size. Those describe the quote, not the work.
const QUOTE_LINE = /\bsq ft\b|\bcleaner-hours\b|^price is\b/i;
const QUOTE_TITLE = /^(?:first visit|standard|deep|move|recurring|janitorial|residential|commercial|hourly)\b[^:]*$/i;
const PRICE = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s*(?:per|a|\/)\s*\w+)?/gi;

// Words that carry no checkable detail.
const FILLER = new Set(('a an the and or of in on at to for with all any each every please just this that is are be it its '
  + 'clean cleaning service services scope area areas room rooms recurring residential commercial standard deep one time').split(' '));

function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4) w = w.replace(/(?:ing|ed|es|s)$/, '');
  else if (w.length > 3) w = w.replace(/s$/, '');
  return w.replace(/([^aeiou])\1$/, '$1').replace(/e$/, '');
}
const words = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !FILLER.has(w)).map(stem);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const unique = (lines: string[]) => [...new Map(lines.map(line => [line.toLowerCase(), line])).values()];

function split(line: string): { area: string; text: string } {
  const at = line.search(/:\s/);
  return at > 0 && at <= 60 ? { area: line.slice(0, at).trim(), text: line.slice(at + 1).trim() } : { area: '', text: line };
}

/** Sorts notes, or a scope written earlier, into work for the AI and limits that must survive unchanged. */
export function readNotes(notes: string): ScopeNotes {
  const work: string[] = [], limits: string[] = [];
  let frequency = '', heading = '', services = false;
  for (const raw of notes.replace(PRICE, '').split('\n')) {
    const line = raw.trim();
    if (!line || LABELS.test(line) || REFERENCE.test(line)) {
      heading = '';
      if (line) services = /^services/i.test(line);
      continue;
    }
    if (/^[^:]{1,60}:$/.test(line)) { heading = /^also from your notes:$/i.test(line) ? '' : line.slice(0, -1).trim(); continue; }
    const bullet = /^[-•*]\s*/.test(line);
    if (!bullet) heading = '';
    for (const part of line.replace(/^[-•*]\s*/, '').split(/[.;!?](?=\s|$)/)) {
      const statement = part.trim();
      if (!statement || (services && (QUOTE_LINE.test(statement) || QUOTE_TITLE.test(statement)))) continue;
      if (/^(?:not included|instructions)$/i.test(heading)) { limits.push(statement); continue; }
      const inline = split(statement);
      const area = inline.area || heading;
      if (/^frequency$/i.test(area)) { frequency ||= inline.text; continue; }
      if (/^not included$/i.test(area)) { limits.push(inline.text); continue; }
      const full = area ? `${area}: ${inline.text}` : statement;
      const often = statement.match(FREQUENCY)?.[0];
      if (often && !area && !frequency && !words(statement.replace(FREQUENCY, '')).length) { frequency = capital(often); continue; }
      if (START_LIMIT.test(inline.text) || END_LIMIT.test(inline.text)) limits.push(full);
      else {
        work.push(full);
        // Work and a limit in one sentence cannot be separated safely, so the limit side keeps the whole sentence.
        if (HAS_LIMIT.test(inline.text)) limits.push(full);
      }
    }
  }
  return { frequency, work: unique(work), limits: unique(limits) };
}

// "Clean" only as an instruction: "Church cleaned every week" is a remark.
const ACTION = /\bclean\b|\b(?:vacuum|mop|wipe|dust|scrub|sweep|empty|disinfect|sanitize|polish|wash|restock|refill|degrease|remove|take out|change|organize|tidy|straighten|spot|buff|wax|shampoo|deodorize|rinse)\w*\b/i;

/** Notes already written as "Kitchen: mop, wipe counters" need no AI. Only loose sentences are worth sending to it. */
export function sortNotes(work: string[]): { areas: ScopeArea[]; loose: string[] } {
  const areas: ScopeArea[] = [], rest: string[] = [];
  for (const line of work) {
    const { area, text } = split(line);
    if (words(area).length || /^areas$/i.test(area)) areas.push({ area, tasks: text.split(/,\s+/).map(t => t.trim()).filter(Boolean) });
    // A bare "Recurring cleaning" gives the model nothing to sort, and it fills the gap with invented rooms.
    else if (words(line).length) rest.push(line);
  }
  // Beside organized rooms, a remark such as "Dog is friendly" is not work; the check below still reports it.
  return { areas: mergeAreas(areas), loose: areas.length ? rest.filter(line => ACTION.test(line)) : rest };
}

export function mergeAreas(areas: ScopeArea[]): ScopeArea[] {
  const byName = new Map<string, ScopeArea>();
  for (const { area, tasks } of areas) {
    const key = area.toLowerCase(), have = byName.get(key);
    byName.set(key, { area: have?.area ?? area, tasks: unique([...(have?.tasks ?? []), ...tasks]) });
  }
  return [...byName.values()];
}

/** Accepts only well-formed areas from the model. */
export function readAreas(value: unknown): ScopeArea[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(entry => {
    const { area, tasks } = (entry || {}) as { area?: unknown; tasks?: unknown };
    const list = Array.isArray(tasks) ? tasks.filter((t): t is string => typeof t === 'string' && !!t.trim()).map(t => t.trim()) : [];
    return typeof area === 'string' && area.trim() && list.length ? [{ area: area.trim().replace(/:$/, ''), tasks: list }] : [];
  });
}

/** Removes areas the notes give no basis for: the area is never named and neither is any of its work. */
export function dropInvented(notes: ScopeNotes, areas: ScopeArea[]): ScopeArea[] {
  const noted = new Set(notes.work.flatMap(words));
  const unsupported = (text: string) => words(text).some(w => !noted.has(w));
  return areas.filter(a => !(unsupported(a.area) && a.tasks.every(unsupported)));
}

/** `missing`: noted work the draft left out. `added`: draft work the notes do not support. */
export function checkDraft(notes: ScopeNotes, areas: ScopeArea[]): { missing: string[]; added: string[] } {
  const blocks = areas.map(a => ({ name: words(a.area), all: words([a.area, ...a.tasks].join(' ')) }));
  const everything = new Set(blocks.flatMap(b => b.all));
  const statements = notes.work.map(line => { const s = split(line); return { ...s, name: words(s.area) }; });

  const missing = statements.flatMap(({ area, text, name }) => {
    const own = blocks.filter(b => b.name.some(w => name.includes(w)));
    const found = name.length ? new Set(own.flatMap(b => b.all)) : everything;
    const areaKept = name.every(w => found.has(w));
    const lost = text.split(/,|\s+and\s+|\s*[&+]\s*/).map(t => t.trim())
      .filter(t => t && (!areaKept || words(t).some(w => !found.has(w))));
    return lost.length ? [`${area ? `${area}: ` : ''}${lost.join(', ')}`] : [];
  });

  const noted = new Set(statements.flatMap(s => [...s.name, ...words(s.text)]));
  const loose = statements.filter(s => !s.name.length).flatMap(s => words(s.text));
  const added = areas.flatMap(({ area, tasks }) => {
    const name = words(area);
    const own = statements.filter(s => s.name.some(w => name.includes(w)));
    // A task noted for one room is not support for doing it in another.
    const allowed = own.length ? new Set([...own.flatMap(s => [...s.name, ...words(s.text)]), ...loose]) : noted;
    const strange = name.some(w => !noted.has(w));
    return tasks.filter(t => strange || words(t).some(w => !allowed.has(w))).map(t => `${area}: ${t}`);
  });
  return { missing, added };
}

export function renderScope(notes: ScopeNotes, areas: ScopeArea[]): string {
  const excluded: string[] = [], instructions: string[] = [];
  for (const line of notes.limits) {
    const { area, text } = split(line);
    const place = area ? `${area}: ` : '';
    if (/^(?:please\s+)?exclud\w*|^no\b|^not included/i.test(text)) excluded.push(place + text.replace(/^(?:please\s+)?(?:exclud\w*|no|not included)\b:?\s*/i, ''));
    else if (END_LIMIT.test(text)) excluded.push(place + text.replace(/\s*\b(?:(?:is|are)\s+)?(?:not (?:included|needed|required)|excluded|off[- ]limits)$/i, ''));
    else if (HAS_LIMIT.test(text)) instructions.push(place + text.replace(/^don['’]?t\b/i, 'Do not'));
    else excluded.push(line);
  }
  const section = (title: string, lines: string[]) => lines.length ? `${title}:\n${unique(lines.map(capital)).map(l => `- ${l}`).join('\n')}` : '';
  return [
    notes.frequency && `Frequency: ${notes.frequency}`,
    ...areas.map(a => section(capital(a.area), a.tasks)),
    section('Not included', excluded),
    section('Instructions', instructions),
  ].filter(Boolean).join('\n\n');
}
