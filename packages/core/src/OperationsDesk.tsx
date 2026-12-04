import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import {
  EXPENSE_CATEGORIES,
  expensesCsv,
  filterLeads,
  leadPipeline,
  mileageCsv,
  mileageValue,
  payrollCsv,
  punchHours,
  STAGES,
  todayISO,
  visitConflicts,
  WEEKDAYS,
  weeklyCapacity,
  type Expense,
  type Lead,
  type Punch,
  type Trip,
  type Visit,
  type Worker,
} from "./operations";
import { readEntities, upsertEntity } from "./storage";
import { readReceipt, type ReceiptGuess } from './aiTasks';
import { INDUSTRY_MILE_RATE } from "./industry";
import { deviceProvider } from './vision';
import "./operationsDesk.css";

const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );
const number = (v: string) => Math.max(0, Number(v) || 0);
async function shareCsv(filename: string, contents: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const bytes = new TextEncoder().encode(contents);
    const data = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: filename,
      files: [uri],
      dialogTitle: "Export CSV",
    });
    return "CSV share sheet opened.";
  }
  const file = new File([contents], filename, { type: "text/csv" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title: filename, files: [file] });
    return "CSV share sheet opened.";
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return "CSV downloaded.";
}
const receiptPhoto = async (file: File) => {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPEG, PNG, or WebP receipt photo.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
};
const freshLead = (): Lead => ({
  id: crypto.randomUUID(),
  name: "",
  contact: "",
  phone: "",
  email: "",
  sqft: 0,
  monthly: 0,
  stage: "Prospect",
  next: "",
  notes: "",
});
const freshWorker = (): Worker => ({
  id: crypto.randomUUID(),
  name: "",
  hourlyPay: 0,
  weeklyHours: 40,
});
const freshVisit = (): Visit => ({
  id: crypto.randomUUID(),
  client: "",
  day: 0,
  start: "09:00",
  hours: 2,
  workerIds: [],
});
const freshPunch = (): Punch => ({
  id: crypto.randomUUID(),
  workerId: "",
  client: "",
  date: todayISO(),
  start: "09:00",
  end: "17:00",
  breakMin: 30,
});
const freshExpense = (): Expense => ({
  id: crypto.randomUUID(),
  merchant: "",
  date: todayISO(),
  amount: 0,
  category: "Supplies",
  notes: "",
});
const freshTrip = (): Trip => ({
  id: crypto.randomUUID(),
  date: todayISO(),
  purpose: "",
  miles: 0,
  rate: INDUSTRY_MILE_RATE,
});

export function OperationsDesk({
  app,
  onUseLead,
}: {
  app: "roomleaf" | "premisefield";
  onUseLead: (lead: Lead) => void;
}) {
  const key = (name: string) => `${app}:${name}:v1`;
  const [section, setSection] = useState<
    "pipeline" | "schedule" | "crew" | "time" | "expenses" | "miles"
  >("pipeline");
  const [leadQuery, setLeadQuery] = useState("");
  const [leadStage, setLeadStage] = useState<Lead["stage"] | "all">("all");
  const [dueOnly, setDueOnly] = useState(false);
  const [receiptImage, setReceiptImage] = useState('');
  const [receiptGuess, setReceiptGuess] = useState<ReceiptGuess | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const [leads, setLeads] = useState<Lead[]>(() => readEntities(key("leads")));
  const [workers, setWorkers] = useState<Worker[]>(() =>
    readEntities(key("workers")),
  );
  const [visits, setVisits] = useState<Visit[]>(() =>
    readEntities(key("visits")),
  );
  const [punches, setPunches] = useState<Punch[]>(() =>
    readEntities(key("punches")),
  );
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    readEntities(key("expenses")),
  );
  const [trips, setTrips] = useState<Trip[]>(() => readEntities(key("trips")));
  const [lead, setLead] = useState<Lead>(freshLead);
  const [worker, setWorker] = useState<Worker>(freshWorker);
  const [visit, setVisit] = useState<Visit>(freshVisit);
  const [punch, setPunch] = useState<Punch>(freshPunch);
  const [expense, setExpense] = useState<Expense>(freshExpense);
  const [trip, setTrip] = useState<Trip>(freshTrip);
  const [notice, setNotice] = useState("");
  const saveLead = () => {
    if (!lead.name.trim()) return setNotice("Enter a lead name.");
    setLeads(upsertEntity(key("leads"), lead));
    setLead(freshLead());
    setNotice("Lead saved.");
  };
  const saveWorker = () => {
    if (!worker.name.trim()) return setNotice("Enter a crew member name.");
    setWorkers(upsertEntity(key("workers"), worker));
    setWorker(freshWorker());
    setNotice("Crew member saved.");
  };
  const saveVisit = () => {
    if (!visit.client.trim() || visit.hours <= 0)
      return setNotice("Enter a client and positive visit hours.");
    setVisits(upsertEntity(key("visits"), visit));
    setVisit(freshVisit());
    setNotice("Weekly visit saved.");
  };
  const savePunch = () => {
    if (!punch.workerId || !punch.client.trim() || !punchHours(punch))
      return setNotice("Choose a worker, client, and valid time range.");
    setPunches(upsertEntity(key("punches"), punch));
    setPunch(freshPunch());
    setNotice("Timesheet entry saved.");
  };
  const saveExpense = () => {
    if (!expense.merchant.trim() || expense.amount <= 0)
      return setNotice("Enter a merchant and amount.");
    setExpenses(upsertEntity(key("expenses"), expense));
    setExpense(freshExpense());
    setNotice("Expense saved.");
  };
  const saveTrip = () => {
    if (!trip.purpose.trim() || trip.miles <= 0)
      return setNotice("Enter a purpose and miles.");
    setTrips(upsertEntity(key("trips"), trip));
    setTrip(freshTrip());
    setNotice("Trip saved.");
  };
  const useLeadInQuote = (value: Lead) => {
    const quoted =
      value.stage === "Prospect" || value.stage === "Contacted"
        ? { ...value, stage: "Quoted" as const }
        : value;
    setLeads(upsertEntity(key("leads"), quoted));
    onUseLead(quoted);
    setNotice("Lead moved to a quote.");
  };
  const stats = leadPipeline(leads),
    capacity = weeklyCapacity(workers, visits),
    conflicts = visitConflicts(visits);
  const visibleLeads = filterLeads(leads, leadQuery, leadStage, dueOnly);
  const exportCsv = async (filename: string, contents: string) => {
    try {
      setNotice(await shareCsv(filename, contents));
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Could not export CSV.");
    }
  };
  const button = (id: typeof section, title: string) => (
    <button
      className={section === id ? "active" : ""}
      onClick={() => {
        setSection(id);
        setNotice("");
      }}
    >
      {title}
    </button>
  );
  return (
    <div className="operationsDesk">
      <div className="opsTabs">
        {button("pipeline", "Pipeline")}
        {button("schedule", "Schedule")}
        {button("crew", "Crew")}
        {button("time", "Timesheets")}
        {button("expenses", "Receipts")}
        {button("miles", "Miles")}
      </div>
      {section === "pipeline" && (
        <>
          <div className="opsHeadline">
            <div>
              <h2>{app === "roomleaf" ? "Home inquiries" : "Site pipeline"}</h2>
              <p>
                {stats.open} open · {stats.won} won · {stats.due} follow-ups due
                · {usd(stats.monthlyWon)} won monthly
              </p>
            </div>
          </div>
          <div className="opsCard">
            <h3>
              {lead.id && leads.some((x) => x.id === lead.id)
                ? "Edit lead"
                : "New lead"}
            </h3>
            <div className="opsGrid">
              <label>
                Name
                <input
                  value={lead.name}
                  onChange={(e) => setLead({ ...lead, name: e.target.value })}
                />
              </label>
              <label>
                Contact
                <input
                  value={lead.contact}
                  onChange={(e) =>
                    setLead({ ...lead, contact: e.target.value })
                  }
                />
              </label>
              <label>
                Phone
                <input
                  type="tel"
                  value={lead.phone}
                  onChange={(e) => setLead({ ...lead, phone: e.target.value })}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={lead.email}
                  onChange={(e) => setLead({ ...lead, email: e.target.value })}
                />
              </label>
              <label>
                Approx. sq ft
                <input
                  type="number"
                  min="0"
                  value={lead.sqft || ""}
                  onChange={(e) =>
                    setLead({ ...lead, sqft: number(e.target.value) })
                  }
                />
              </label>
              <label>
                Potential monthly $
                <input
                  type="number"
                  min="0"
                  value={lead.monthly || ""}
                  onChange={(e) =>
                    setLead({ ...lead, monthly: number(e.target.value) })
                  }
                />
              </label>
              <label>
                Stage
                <select
                  value={lead.stage}
                  onChange={(e) =>
                    setLead({ ...lead, stage: e.target.value as Lead["stage"] })
                  }
                >
                  {STAGES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Next follow-up
                <input
                  type="date"
                  value={lead.next}
                  onChange={(e) => setLead({ ...lead, next: e.target.value })}
                />
              </label>
            </div>
            <label>
              Notes
              <textarea
                value={lead.notes}
                onChange={(e) => setLead({ ...lead, notes: e.target.value })}
              />
            </label>
            <button onClick={saveLead}>Save lead</button>
          </div>
          <div className="opsCard">
            <h3>Follow up and win work</h3>
            <p>Overdue and today’s follow-ups come first, then open leads without a follow-up date.</p>
            <div className="opsGrid">
              <label>Search leads<input type="search" value={leadQuery} onChange={e => setLeadQuery(e.target.value)} placeholder="Name, contact, or notes" /></label>
              <label>Stage<select value={leadStage} onChange={e => setLeadStage(e.target.value as Lead["stage"] | "all")}><option value="all">All stages</option>{STAGES.map(stage => <option key={stage}>{stage}</option>)}</select></label>
            </div>
            <button className="quiet" aria-pressed={dueOnly} onClick={() => setDueOnly(!dueOnly)}>{dueOnly ? "Show all follow-ups" : `Due follow-ups (${stats.due})`}</button>
            <p role="status">{visibleLeads.length} of {leads.length} leads</p>
            {visibleLeads.length ? (
              visibleLeads.map((x) => (
                <div className="opsRow" key={x.id}>
                  <div>
                    <b>{x.name}</b>
                    <small>
                      {x.stage} · {x.next || "No follow-up date"}{x.stage !== "Won" && x.stage !== "Lost" && x.next && x.next <= todayISO() ? (x.next < todayISO() ? " · Overdue" : " · Due today") : ""} ·{" "}
                      {usd(x.monthly)}/mo
                    </small>
                  </div>
                  <div>
                    {x.phone.trim() && <a href={`tel:${x.phone.replace(/[^+0-9*#]/g, "")}`} aria-label={`Call ${x.name}`}>Call</a>}
                    {x.email.trim() && <a href={`mailto:${encodeURIComponent(x.email.trim())}`} aria-label={`Email ${x.name}`}>Email</a>}
                    <button className="quiet" onClick={() => setLead(x)}>
                      Edit
                    </button>
                    <button className="quiet" onClick={() => useLeadInQuote(x)}>
                      Use in quote
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="opsEmpty">{leads.length ? "No leads match these filters." : "Add your first inquiry above to start tracking follow-ups."}</p>
            )}
          </div>
        </>
      )}
      {section === "schedule" && (
        <>
          <div className="opsHeadline">
            <h2>Weekly service plan</h2>
            <p>
              {visits.length} visits · {capacity.booked.toFixed(1)} crew hours
              booked · {capacity.unassigned} unassigned
            </p>
          </div>
          <div className="opsCard">
            <h3>
              {visits.some((x) => x.id === visit.id)
                ? "Edit visit"
                : "Add recurring visit"}
            </h3>
            <div className="opsGrid">
              <label>
                Client / site
                <input
                  value={visit.client}
                  onChange={(e) =>
                    setVisit({ ...visit, client: e.target.value })
                  }
                />
              </label>
              <label>
                Day
                <select
                  value={visit.day}
                  onChange={(e) =>
                    setVisit({ ...visit, day: Number(e.target.value) })
                  }
                >
                  {WEEKDAYS.map((d, i) => (
                    <option value={i} key={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Start
                <input
                  type="time"
                  value={visit.start}
                  onChange={(e) =>
                    setVisit({ ...visit, start: e.target.value })
                  }
                />
              </label>
              <label>
                Hours
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  value={visit.hours || ""}
                  onChange={(e) =>
                    setVisit({ ...visit, hours: number(e.target.value) })
                  }
                />
              </label>
            </div>
            <div className="opsAssignments">
              <b>Assign crew</b>
              {workers.length ? (
                workers.map((w) => (
                  <label key={w.id}>
                    <input
                      type="checkbox"
                      checked={visit.workerIds.includes(w.id)}
                      onChange={(e) =>
                        setVisit({
                          ...visit,
                          workerIds: e.target.checked
                            ? [...visit.workerIds, w.id]
                            : visit.workerIds.filter((id) => id !== w.id),
                        })
                      }
                    />
                    {w.name}
                  </label>
                ))
              ) : (
                <p>Add crew members first, or save an unassigned visit.</p>
              )}
            </div>
            <button onClick={saveVisit}>Save visit</button>
          </div>
          <div className="opsCard">
            <h3>Visits</h3>
            {visits.length ? (
              visits
                .slice()
                .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
                .map((x) => (
                  <div className="opsRow" key={x.id}>
                    <div>
                      <b>
                        {WEEKDAYS[x.day]} · {x.start} · {x.client}
                      </b>
                      <small>
                        {x.hours} hrs ·{" "}
                        {x.workerIds
                          .map(
                            (id) =>
                              workers.find((w) => w.id === id)?.name ||
                              "Unknown worker",
                          )
                          .join(", ") || "Unassigned"}
                        {conflicts.has(x.id) ? " · Schedule clash" : ""}
                      </small>
                    </div>
                    <button className="quiet" onClick={() => setVisit(x)}>
                      Edit
                    </button>
                  </div>
                ))
            ) : (
              <p className="opsEmpty">No visits scheduled.</p>
            )}
          </div>
        </>
      )}
      {section === "crew" && (
        <>
          <div className="opsHeadline">
            <h2>Crew capacity</h2>
            <p>
              {capacity.booked.toFixed(1)} / {capacity.available.toFixed(1)}{" "}
              available weekly hours · {usd(capacity.weeklyPay)} estimated
              weekly pay
            </p>
          </div>
          <div className="opsCard">
            <h3>
              {workers.some((x) => x.id === worker.id)
                ? "Edit crew member"
                : "Add crew member"}
            </h3>
            <div className="opsGrid">
              <label>
                Name
                <input
                  value={worker.name}
                  onChange={(e) =>
                    setWorker({ ...worker, name: e.target.value })
                  }
                />
              </label>
              <label>
                Hourly pay
                <input
                  type="number"
                  min="0"
                  value={worker.hourlyPay || ""}
                  onChange={(e) =>
                    setWorker({ ...worker, hourlyPay: number(e.target.value) })
                  }
                />
              </label>
              <label>
                Available hours / week
                <input
                  type="number"
                  min="0"
                  value={worker.weeklyHours || ""}
                  onChange={(e) =>
                    setWorker({
                      ...worker,
                      weeklyHours: number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            <button onClick={saveWorker}>Save crew member</button>
          </div>
          <div className="opsCard">
            <h3>Capacity</h3>
            {capacity.rows.map((row) => (
              <div className="opsRow" key={row.id}>
                <div>
                  <b>{row.name}</b>
                  <small>
                    {row.booked.toFixed(1)} booked /{" "}
                    {row.weeklyHours.toFixed(1)} available{" "}
                    {row.open < 0 ? "· OVERBOOKED" : ""}
                  </small>
                </div>
                <button className="quiet" onClick={() => setWorker(row)}>
                  Edit
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {section === "time" && (
        <>
          <div className="opsHeadline">
            <h2>Timesheets</h2>
            <p>
              Clock entries and estimated gross pay, reviewed before payroll.
            </p>
            <button className="quiet" onClick={() => void exportCsv(`${app}-payroll.csv`, payrollCsv(punches, workers))}>Export payroll CSV</button>
          </div>
          <div className="opsCard">
            <h3>Add time entry</h3>
            <div className="opsGrid">
              <label>
                Worker
                <select
                  value={punch.workerId}
                  onChange={(e) =>
                    setPunch({ ...punch, workerId: e.target.value })
                  }
                >
                  <option value="">Select worker</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Client
                <input
                  value={punch.client}
                  onChange={(e) =>
                    setPunch({ ...punch, client: e.target.value })
                  }
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={punch.date}
                  onChange={(e) => setPunch({ ...punch, date: e.target.value })}
                />
              </label>
              <label>
                In
                <input
                  type="time"
                  value={punch.start}
                  onChange={(e) =>
                    setPunch({ ...punch, start: e.target.value })
                  }
                />
              </label>
              <label>
                Out
                <input
                  type="time"
                  value={punch.end}
                  onChange={(e) => setPunch({ ...punch, end: e.target.value })}
                />
              </label>
              <label>
                Break minutes
                <input
                  type="number"
                  min="0"
                  value={punch.breakMin || ""}
                  onChange={(e) =>
                    setPunch({ ...punch, breakMin: number(e.target.value) })
                  }
                />
              </label>
            </div>
            <p>Hours: {punchHours(punch).toFixed(2)}</p>
            <button onClick={savePunch}>Save time entry</button>
          </div>
          <div className="opsCard">
            <h3>Entries</h3>
            {punches.map((x) => (
              <div className="opsRow" key={x.id}>
                <div>
                  <b>
                    {x.date} ·{" "}
                    {workers.find((w) => w.id === x.workerId)?.name ||
                      "Unknown worker"}
                  </b>
                  <small>
                    {x.client} · {punchHours(x).toFixed(2)} hours
                  </small>
                </div>
                <b>
                  {usd(
                    punchHours(x) *
                      (workers.find((w) => w.id === x.workerId)?.hourlyPay ||
                        0),
                  )}
                </b>
              </div>
            ))}
            {!punches.length && (
              <p className="opsEmpty">No time entries yet.</p>
            )}
          </div>
        </>
      )}
      {section === "expenses" && (
        <>
          <div className="opsHeadline">
            <h2>Receipts & expenses</h2>
            <p>
              {expenses.length} entries ·{" "}
              {usd(expenses.reduce((n, x) => n + x.amount, 0))} total
            </p>
            <button className="quiet" onClick={() => void exportCsv(`${app}-expenses.csv`, expensesCsv(expenses))}>Export expenses CSV</button>
          </div>
          <div className="opsCard">
            <h3>Add expense</h3>
            <div className="opsAi">
              <label>Receipt photo (optional)
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={async event => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setReceiptGuess(null); setReceiptError('');
                  try { setReceiptImage(await receiptPhoto(file)); }
                  catch (cause) { setReceiptImage(''); setReceiptError(cause instanceof Error ? cause.message : 'Could not open receipt.'); }
                }} />
              </label>
              <button disabled={!receiptImage || receiptBusy} onClick={async () => {
                setReceiptBusy(true); setReceiptError(''); setReceiptGuess(null);
                try { setReceiptGuess(await readReceipt([deviceProvider()], receiptImage)); }
                catch (cause) { setReceiptError(cause instanceof Error ? cause.message : 'Could not read receipt.'); }
                finally { setReceiptBusy(false); }
              }}>{receiptBusy ? 'Reading…' : 'Read receipt on this phone'}</button>
              {receiptGuess && <div><p>AI suggests: {receiptGuess.merchant || 'Unknown merchant'} · {receiptGuess.date || 'Date unclear'} · {usd(receiptGuess.amount)} · {receiptGuess.category}</p>
                <button onClick={() => { setExpense(current => ({ ...current, merchant: receiptGuess.merchant || current.merchant, date: receiptGuess.date || current.date, amount: receiptGuess.amount || current.amount, category: receiptGuess.category })); setReceiptGuess(null); setReceiptImage(''); }}>Use suggestion in form</button>
              </div>}
              {receiptError && <p role="alert">{receiptError}</p>}
              <small>Review the fields before saving. The photo is not saved with the expense.</small>
            </div>
            <div className="opsGrid">
              <label>
                Merchant
                <input
                  value={expense.merchant}
                  onChange={(e) =>
                    setExpense({ ...expense, merchant: e.target.value })
                  }
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={expense.date}
                  onChange={(e) =>
                    setExpense({ ...expense, date: e.target.value })
                  }
                />
              </label>
              <label>
                Amount
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={expense.amount || ""}
                  onChange={(e) =>
                    setExpense({ ...expense, amount: number(e.target.value) })
                  }
                />
              </label>
              <label>
                Category
                <select
                  value={expense.category}
                  onChange={(e) =>
                    setExpense({ ...expense, category: e.target.value })
                  }
                >
                  {EXPENSE_CATEGORIES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Notes
              <textarea
                value={expense.notes}
                onChange={(e) =>
                  setExpense({ ...expense, notes: e.target.value })
                }
              />
            </label>
            <button onClick={saveExpense}>Save expense</button>
          </div>
          <div className="opsCard">
            <h3>Expenses</h3>
            {expenses.map((x) => (
              <div className="opsRow" key={x.id}>
                <div>
                  <b>{x.merchant}</b>
                  <small>
                    {x.date} · {x.category}
                  </small>
                </div>
                <b>{usd(x.amount)}</b>
              </div>
            ))}
            {!expenses.length && (
              <p className="opsEmpty">No expenses recorded.</p>
            )}
          </div>
        </>
      )}
      {section === "miles" && (
        <>
          <div className="opsHeadline">
            <h2>Business mileage</h2>
            <p>
              {trips.reduce((n, x) => n + x.miles, 0).toFixed(1)} miles ·{" "}
              {usd(trips.reduce((n, x) => n + mileageValue(x), 0))} at entered
              rates
            </p>
            <button className="quiet" onClick={() => void exportCsv(`${app}-mileage.csv`, mileageCsv(trips))}>Export mileage CSV</button>
          </div>
          <div className="opsCard">
            <h3>Add trip</h3>
            <div className="opsGrid">
              <label>
                Date
                <input
                  type="date"
                  value={trip.date}
                  onChange={(e) => setTrip({ ...trip, date: e.target.value })}
                />
              </label>
              <label>
                Purpose
                <input
                  value={trip.purpose}
                  onChange={(e) =>
                    setTrip({ ...trip, purpose: e.target.value })
                  }
                />
              </label>
              <label>
                Miles
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={trip.miles || ""}
                  onChange={(e) =>
                    setTrip({ ...trip, miles: number(e.target.value) })
                  }
                />
              </label>
              <label>
                Rate per mile (2026 IRS default)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={trip.rate || ""}
                  onChange={(e) =>
                    setTrip({ ...trip, rate: number(e.target.value) })
                  }
                />
              </label>
            </div>
            <button onClick={saveTrip}>Save trip</button>
          </div>
          <div className="opsCard">
            <h3>Trips</h3>
            {trips.map((x) => (
              <div className="opsRow" key={x.id}>
                <div>
                  <b>{x.purpose}</b>
                  <small>
                    {x.date} · {x.miles.toFixed(1)} miles
                  </small>
                </div>
                <b>{usd(mileageValue(x))}</b>
              </div>
            ))}
            {!trips.length && <p className="opsEmpty">No trips recorded.</p>}
          </div>
        </>
      )}
      {notice && (
        <p className="opsNotice" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
