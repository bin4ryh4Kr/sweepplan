import { validContractTemplate } from "./contractTemplate";
export type MigrationApp = "roomleaf" | "premisefield";

type RecordValue = Record<string, unknown>;
type Values = Record<string, unknown>;

export type LegacyMigration = {
  app: MigrationApp;
  values: Values;
  counts: Record<string, number>;
  skippedContracts: number;
  skippedReceiptPhotos: number;
};

const isObject = (value: unknown): value is RecordValue =>
  !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const records = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);
const targetKind = (app: MigrationApp) =>
  app === "roomleaf" ? "residential" : "commercial";
const targetMode = (app: MigrationApp) => (app === "roomleaf" ? "res" : "com");

const saved = (value: RecordValue, updatedAt = new Date().toISOString()) => ({
  id: text(value.id) || crypto.randomUUID(),
  updatedAt: text(value.date) || text(value.added) || updatedAt,
  value,
});

const client = (value: unknown) => {
  if (!isObject(value) || !text(value.name)) return null;
  return {
    name: text(value.name), phone: text(value.phone), email: text(value.email),
    street: text(value.street), city: text(value.city),
  };
};

const items = (value: unknown) => {
  if (!Array.isArray(value)) return null;
  const next = value.map((item) => {
    if (!isObject(item) || !text(item.name)) return null;
    return { name: text(item.name), desc: text(item.desc), qty: number(item.qty), price: number(item.price) };
  });
  return next.every(Boolean) ? next : null;
};

const documents = (source: RecordValue[], kind: string) => source.flatMap((item) => {
  const owner = client(item.client), lines = items(item.items);
  if (item.kind !== kind || !text(item.id) || !text(item.number) || !owner || !lines) return [];
  return [{ ...item, kind, client: owner, items: lines }];
});

function legacyContract(value: RecordValue, kind: string) {
  const owner = client(value.client);
  if (value.kind !== kind || !text(value.id) || !text(value.number) || !owner) return null;
  const residential = kind === "residential";
  const providerSignature = text(value.ourSign) || text(value.ourName);
  const clientSignature = text(value.theirSign) || text(value.theirName);
  return {
    id: text(value.id), number: text(value.number), date: text(value.date),
    endDate: text(value.end) || text(value.date), kind, client: owner,
    provider: text(value.ourName), title: text(value.title_) || text(value.title) || (residential ? "Home Cleaning Service Agreement" : "Commercial Cleaning Service Agreement"),
    intro: text(value.intro), afterSign: text(value.afterSign),
    scope: text(value.service), frequency: text(value.frequency),
    price: residential ? number(value.visit) || number(value.monthly) : number(value.monthly),
    priceUnit: residential ? "per visit" : "per month", paymentTerms: text(value.payTerms), terms: text(value.clauses),
    status: value.status === "Signed" ? "Signed" : value.status === "Sent" ? "Sent" : "Draft",
    providerSignature, providerSignedAt: text(value.signedAt) || text(value.signedOn),
    clientSignature, clientSignedAt: text(value.signedAt) || text(value.signedOn),
  };
}

/** Converts the portable B&M Bids database format without touching storage. */
export function previewLegacyMigration(raw: string, app: MigrationApp): LegacyMigration {
  if (raw.length > 10_000_000) throw new Error("Backup is too large.");
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Backup is not valid JSON."); }
  if (!isObject(parsed) || !Array.isArray(parsed.estimates) || !Array.isArray(parsed.invoices))
    throw new Error("Choose a B&M Bids backup file.");

  const kind = targetKind(app), mode = targetMode(app);
  const estimates = documents(records(parsed.estimates), kind);
  const estimateNumbers = new Set(estimates.map((estimate) => text((estimate as RecordValue).number)));
  const invoices = records(parsed.invoices).flatMap((invoice) => {
    const owner = client(invoice.client), lines = items(invoice.items);
    if (!text(invoice.id) || !text(invoice.number) || !owner || !lines || !estimateNumbers.has(text(invoice.jobRef))) return [];
    return [{ ...invoice, client: owner, items: lines }];
  });
  const bids = records(parsed.bids).flatMap((bid) => {
    const value = mode === "res" ? bid.res : bid.com;
    if (bid.mode !== mode || !isObject(value) || !text(value.client) || !number(value.sqft)) return [];
    return [saved({ ...value, id: text(bid.id) || crypto.randomUUID(), bidId: text(bid.id) }, text(bid.date))];
  });
  const leads = records(parsed.leads).flatMap((lead) => {
    if (lead.kind !== kind || !text(lead.id) || !text(lead.name)) return [];
    return [{ id: text(lead.id), name: text(lead.name), contact: text(lead.contact), phone: text(lead.phone), email: text(lead.email), sqft: number(lead.sqft), monthly: number(lead.monthly), stage: text(lead.stage) || "Prospect", next: text(lead.next), notes: text(lead.notes) }];
  });
  const workers = records(parsed.workers).flatMap((worker) => text(worker.id) && text(worker.name) ? [{ id: text(worker.id), name: text(worker.name), hourlyPay: number(worker.pay), weeklyHours: number(worker.week) }] : []);
  const visits = records(parsed.shifts).flatMap((shift) => text(shift.id) && text(shift.client) ? [{ id: text(shift.id), client: text(shift.client), day: number(shift.day), start: text(shift.start), hours: number(shift.hours), workerIds: Array.isArray(shift.workers) ? shift.workers.filter((id): id is string => typeof id === "string") : [] }] : []);
  const punches = records(parsed.punches).flatMap((punch) => text(punch.id) && text(punch.worker) ? [{ id: text(punch.id), workerId: text(punch.worker), client: text(punch.client), date: text(punch.date), start: text(punch.in), end: text(punch.out), breakMin: number(punch.breakMin) }] : []);
  const expenses = records(parsed.receipts).flatMap((receipt) => text(receipt.id) && text(receipt.merchant) ? [{ id: text(receipt.id), merchant: text(receipt.merchant), date: text(receipt.date), amount: number(receipt.total), category: text(receipt.category), notes: text(receipt.notes) }] : []);
  const trips = records(parsed.trips).flatMap((trip) => text(trip.id) ? [{ id: text(trip.id), date: text(trip.date), purpose: [text(trip.purpose), text(trip.from) && text(trip.to) ? `${text(trip.from)} to ${text(trip.to)}` : ""].filter(Boolean).join(" — "), miles: number(trip.miles), rate: number(trip.rate) }] : []);
  const contracts = records(parsed.contracts).flatMap((contract) => {
    const converted = legacyContract(contract, kind);
    return converted ? [converted] : [];
  });
  const values: Values = {
    [app === "roomleaf" ? "homes:v1" : "sites:v1"]: bids,
    "estimates:v1": estimates, "invoices:v1": invoices, "contracts:v1": contracts,
    "leads:v1": leads, "workers:v1": workers, "visits:v1": visits,
    "punches:v1": punches, "expenses:v1": expenses, "trips:v1": trips,
  };
  const wording = isObject(parsed.contractWording) ? parsed.contractWording[kind] : null;
  if (validContractTemplate(wording)) values["contract-template:v1"] = wording;
  if (isObject(parsed.rates)) values["rates:v1"] = parsed.rates;
  if (isObject(parsed.costs)) values["costs:v1"] = parsed.costs;
  const counts = Object.fromEntries(Object.entries(values).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, (value as unknown[]).length]));
  return {
    app, values, counts,
    skippedContracts: records(parsed.contracts).length - contracts.length,
    skippedReceiptPhotos: records(parsed.receipts).filter((receipt) => receipt.photo === true).length,
  };
}

const mergeById = (current: unknown, incoming: unknown) => {
  const existing = records(current), additions = records(incoming);
  const map = new Map(existing.map((entry) => [text(entry.id), entry]));
  additions.forEach((entry) => map.set(text(entry.id), entry));
  return [...map.values()];
};

/** Applies only the selected app namespace. Existing records are retained unless IDs match. */
export function applyLegacyMigration(app: MigrationApp, migration: LegacyMigration, includeSettings: boolean) {
  for (const [name, incoming] of Object.entries(migration.values)) {
    if (!includeSettings && (name === "rates:v1" || name === "costs:v1")) continue;
    const key = `${app}:${name}`;
    if (Array.isArray(incoming)) {
      const current = localStorage.getItem(key);
      let parsed: unknown = [];
      try { parsed = current ? JSON.parse(current) : []; } catch { /* current app will retain no malformed data */ }
      localStorage.setItem(key, JSON.stringify(mergeById(parsed, incoming)));
    } else if (name === 'contract-template:v1' && localStorage.getItem(key) && !includeSettings) {
      // Keep the current template unless the user elects to replace settings.
      continue;
    } else localStorage.setItem(key, JSON.stringify(incoming));
  }
}
