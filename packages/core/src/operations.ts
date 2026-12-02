export const STAGES = [
  "Prospect",
  "Contacted",
  "Quoted",
  "Won",
  "Lost",
] as const;
export type Stage = (typeof STAGES)[number];
export type Lead = {
  id: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  sqft: number;
  monthly: number;
  stage: Stage;
  next: string;
  notes: string;
};
export type Worker = {
  id: string;
  name: string;
  hourlyPay: number;
  weeklyHours: number;
};
export type Visit = {
  id: string;
  client: string;
  day: number;
  start: string;
  hours: number;
  workerIds: string[];
};
export type Punch = {
  id: string;
  workerId: string;
  client: string;
  date: string;
  start: string;
  end: string;
  breakMin: number;
};
export type Expense = {
  id: string;
  merchant: string;
  date: string;
  amount: number;
  category: string;
  notes: string;
};
export type Trip = {
  id: string;
  date: string;
  purpose: string;
  miles: number;
  rate: number;
};
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const EXPENSE_CATEGORIES = [
  "Supplies",
  "Equipment",
  "Fuel",
  "Vehicle",
  "Meals",
  "Insurance",
  "Software",
  "Marketing",
  "Other",
];
export const todayISO = today;
const timeMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
};

export function visitConflicts(visits: Visit[]): Set<string> {
  const collisions = new Set<string>();
  visits.forEach((a, i) =>
    visits.slice(i + 1).forEach((b) => {
      if (
        a.day !== b.day ||
        !a.workerIds.some((id) => b.workerIds.includes(id))
      )
        return;
      const startA = timeMinutes(a.start),
        startB = timeMinutes(b.start);
      if (
        !Number.isFinite(startA) ||
        !Number.isFinite(startB) ||
        a.hours <= 0 ||
        b.hours <= 0
      )
        return;
      if (startA < startB + b.hours * 60 && startB < startA + a.hours * 60) {
        collisions.add(a.id);
        collisions.add(b.id);
      }
    }),
  );
  return collisions;
}

export function weeklyCapacity(workers: Worker[], visits: Visit[]) {
  const rows = workers.map((worker) => {
    const booked = visits
      .filter((v) => v.workerIds.includes(worker.id))
      .reduce((sum, v) => sum + Math.max(0, v.hours), 0);
    return {
      ...worker,
      booked,
      open: worker.weeklyHours - booked,
      pay: booked * worker.hourlyPay,
    };
  });
  return {
    rows,
    booked: rows.reduce((n, r) => n + r.booked, 0),
    available: rows.reduce((n, r) => n + r.weeklyHours, 0),
    weeklyPay: rows.reduce((n, r) => n + r.pay, 0),
    unassigned: visits.filter((v) => !v.workerIds.length).length,
  };
}

export function punchHours(p: Punch): number {
  const start = timeMinutes(p.start),
    end = timeMinutes(p.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return 0;
  return (
    Math.round(
      Math.max(0, (end - start - Math.max(0, p.breakMin)) / 60) * 100,
    ) / 100
  );
}

export const mileageValue = (trip: Trip) =>
  Math.round(Math.max(0, trip.miles) * Math.max(0, trip.rate) * 100) / 100;

const csvCell = (value: string | number) =>
  `"${String(value).replace(/"/g, '""')}"`;

export function expensesCsv(expenses: Expense[]): string {
  return [
    ['Date', 'Merchant', 'Category', 'Amount', 'Notes'],
    ...expenses.map((expense) => [expense.date, expense.merchant, expense.category, expense.amount.toFixed(2), expense.notes]),
  ].map((row) => row.map(csvCell).join(',')).join('\n');
}

export function mileageCsv(trips: Trip[]): string {
  return [
    ['Date', 'Business purpose', 'Miles', 'Rate', 'Value'],
    ...trips.map((trip) => [trip.date, trip.purpose, trip.miles.toFixed(1), trip.rate.toFixed(2), mileageValue(trip).toFixed(2)]),
  ].map((row) => row.map(csvCell).join(',')).join('\n');
}

export function payrollCsv(punches: Punch[], workers: Worker[]): string {
  const wage = new Map(workers.map((worker) => [worker.id, worker.hourlyPay]));
  return [
    ['Date', 'Worker', 'Client', 'Hours', 'Hourly pay', 'Gross pay'],
    ...punches.map((punch) => {
      const hourlyPay = wage.get(punch.workerId) || 0;
      const hours = punchHours(punch);
      return [punch.date, workers.find((worker) => worker.id === punch.workerId)?.name || 'Unknown worker', punch.client, hours.toFixed(2), hourlyPay.toFixed(2), (hours * hourlyPay).toFixed(2)];
    }),
  ].map((row) => row.map(csvCell).join(',')).join('\n');
}
export const leadPipeline = (leads: Lead[]) => ({
  open: leads.filter((l) => l.stage !== "Won" && l.stage !== "Lost").length,
  won: leads.filter((l) => l.stage === "Won").length,
  due: leads.filter(
    (l) =>
      l.stage !== "Won" && l.stage !== "Lost" && l.next && l.next <= todayISO(),
  ).length,
  monthlyWon: leads
    .filter((l) => l.stage === "Won")
    .reduce((n, l) => n + Math.max(0, l.monthly), 0),
});
import { today } from "./docs";

/** Prioritize open follow-ups without changing the stored lead order. */
export function filterLeads(leads: Lead[], query: string, stage: Stage | "all", dueOnly: boolean, date = todayISO()): Lead[] {
  const search = query.trim().toLowerCase();
  const isOpen = (lead: Lead) => lead.stage !== "Won" && lead.stage !== "Lost";
  const priority = (lead: Lead) => !isOpen(lead) ? 3 : lead.next && lead.next <= date ? 0 : !lead.next ? 1 : 2;
  return leads.filter(lead =>
    (stage === "all" || lead.stage === stage) &&
    (!dueOnly || (isOpen(lead) && !!lead.next && lead.next <= date)) &&
    (!search || [lead.name, lead.contact, lead.phone, lead.email, lead.notes].some(value => value.toLowerCase().includes(search)))
  ).sort((a, b) => priority(a) - priority(b) || a.next.localeCompare(b.next) || a.name.localeCompare(b.name));
}
