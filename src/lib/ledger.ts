import { allChoices, choiceLabel, getCollection, isTeam, readPayments, type Payment } from "@/lib/collections";
import { getCurrency } from "@/lib/currency";
import { formatMoney } from "@/lib/format";
import type { LedgerRecord, Project } from "@/lib/types";

export interface LedgerInput {
  project: Project;
  workers: LedgerRecord[];
  attendance: LedgerRecord[];
  /** Vehicles and machinery hired (per hour or full amount). */
  transport: LedgerRecord[];
  /** Material purchases from the Materials page (quantity × unit price). */
  materials: LedgerRecord[];
}

const num = (value: unknown) => Number(value) || 0;
/** To the paisa, so adding many amounts can't drift (0.1 + 0.2 is 0.3, not 0.30000000000000004). */
export const toPaise = (amount: number) => Math.round(Number((amount * 100).toFixed(4))) / 100;
/** Adds up money. Every total on the website, the app and the PDFs goes through this. */
export const addMoney = (amounts: readonly number[]) => toPaise(amounts.reduce((total, amount) => total + amount, 0));
const sum = (records: LedgerRecord[]) => addMoney(records.map((r) => num(r.amount)));
/** The day an entry counts on: its own date, or the day it was added for old entries without one. */
export const entryDate = (record: LedgerRecord) => String(record.date || record.createdAt.slice(0, 10));

export const DAILY_LABOUR_KEY = "daily-labour";
export const TRANSPORT_KEY = "transport";
const DAY_FRACTION: Record<string, number> = { present: 1, half: 0.5, absent: 0 };
/** What one day's attendance earns, to the paisa (half of ₹500.01 is ₹250.01), so every screen rounds it the same. */
export const dayWage = (dailyWage: number, status: string) => toPaise((DAY_FRACTION[status] ?? 0) * dailyWage);

/**
 * Labour cost entries: each attendance day of an individual worker at their current daily wage,
 * plus each team's fixed amount on the team's date.
 */
function labourEntries(workers: LedgerRecord[], attendance: LedgerRecord[]) {
  const wages = new Map(workers.filter((w) => !isTeam(w)).map((w) => [w.id, num(w.dailyWage)]));
  const daily = attendance
    .filter((a) => wages.has(String(a.workerId)))
    .map((a) => ({
      workerId: String(a.workerId),
      date: entryDate(a),
      days: DAY_FRACTION[String(a.status)] ?? 0,
      earned: dayWage(wages.get(String(a.workerId)) ?? 0, String(a.status)),
    }));
  const teams = workers.filter(isTeam).map((t) => ({
    workerId: t.id,
    date: entryDate(t),
    days: 0,
    earned: num(t.amount),
  }));
  return [...daily, ...teams];
}

export function computeLedger(input: LedgerInput) {
  const { project, workers, attendance, transport, materials } = input;
  const labour = labourEntries(workers, attendance);

  const materialTotal = sum(materials);
  const labourCost = addMoney(labour.map((l) => l.earned));
  const transportTotal = sum(transport);
  const totalCost = addMoney([materialTotal, labourCost, transportTotal]);
  const bills = [...materials, ...transport];
  // All money handed over so far: bills (in full or in part) and workers and teams.
  const paidTotal = addMoney([...bills.map(billPaid), ...workers.map(workerPaid)]);
  const unpaid = outstandingBills(bills);
  const budget = project.budget ?? 0;

  const categories = allChoices("materials", "category");
  const known = new Set(categories.map((c) => c.value));
  const byCategory = [
    // Each material type (cement, steel, sand, …) from the Materials page, plus labour and transport.
    ...categories.map((c) => ({
      key: c.value,
      label: c.label,
      amount: sum(materials.filter((m) => m.category === c.value)),
    })),
    // A type that's no longer in the list still counts, so the categories always add up to the total.
    { key: "uncategorised", label: "Other materials", amount: sum(materials.filter((m) => !known.has(String(m.category)))) },
    { key: DAILY_LABOUR_KEY, label: "Labour (workers & teams)", amount: labourCost },
    { key: TRANSPORT_KEY, label: "Transport & machinery", amount: transportTotal },
  ]
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const months = new Map<string, number>();
  const addToMonth = (date: string, amount: number) => months.set(date.slice(0, 7), toPaise((months.get(date.slice(0, 7)) ?? 0) + amount));
  for (const bill of bills) addToMonth(entryDate(bill), num(bill.amount));
  for (const l of labour) addToMonth(l.date, l.earned);
  const byMonth = [...months.entries()]
    .filter(([month]) => /^\d{4}-\d{2}$/.test(month))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amount]) => ({ month, amount }));

  const workerDues = workers
    .map((w) => {
      const mine = labour.filter((l) => l.workerId === w.id);
      const earned = addMoney(mine.map((l) => l.earned));
      const paid = workerPaid(w);
      return {
        id: w.id,
        name: String(w.name),
        isTeam: isTeam(w),
        trade: String(w.trade ?? ""),
        dailyWage: num(w.dailyWage),
        days: mine.reduce((total, l) => total + l.days, 0),
        earned,
        paid,
        due: toPaise(earned - paid),
      };
    })
    .sort((a, b) => b.due - a.due);

  return {
    materialTotal,
    labourCost,
    transportTotal,
    totalCost,
    paidTotal,
    /** Still owed on material and transport bills, and on how many of them. */
    billsDue: unpaid.amount,
    billsDueCount: unpaid.count,
    budget,
    remaining: toPaise(budget - totalCost),
    budgetUsedPct: budget > 0 ? (totalCost / budget) * 100 : null,
    costPerSqft: project.areaSqft ? totalCost / project.areaSqft : null,
    workerDueTotal: addMoney(workerDues.map((w) => Math.max(0, w.due))),
    byCategory,
    byMonth,
    workerDues,
  };
}

export type Ledger = ReturnType<typeof computeLedger>;

/** The dashboard's totals: every project's ledger added together, so they always match the project pages. */
export function addLedgers(ledgers: readonly Ledger[]) {
  return {
    spent: addMoney(ledgers.map((l) => l.totalCost)),
    paid: addMoney(ledgers.map((l) => l.paidTotal)),
    budget: addMoney(ledgers.map((l) => l.budget)),
    workersDue: addMoney(ledgers.map((l) => l.workerDueTotal)),
    billsDue: addMoney(ledgers.map((l) => l.billsDue)),
    billsDueCount: ledgers.reduce((count, l) => count + l.billsDueCount, 0),
  };
}

export type LedgerTotals = ReturnType<typeof addLedgers>;

/**
 * The dashboard's totals when projects keep accounts in different currencies, which can't be added up:
 * one total per currency, the most-used first. `format` writes a figure as "₹4,50,000 + $2,000"
 * (just "₹4,50,000" with one currency) and `any` says whether any currency's figure is above zero.
 */
export function totalsByCurrency(rows: readonly { project: Pick<Project, "currency">; ledger: Ledger }[]) {
  const byCode = new Map<string, Ledger[]>();
  for (const { project, ledger } of rows) {
    const code = getCurrency(project.currency).code;
    byCode.set(code, [...(byCode.get(code) ?? []), ledger]);
  }
  const groups = [...byCode]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([code, ledgers]) => ({ code, totals: addLedgers(ledgers) }));
  return {
    /** The one currency every project uses, if they all use the same. */
    only: groups.length === 1 ? groups[0].code : undefined,
    format: (pick: (t: LedgerTotals) => number) => (groups.length ? groups.map((g) => formatMoney(pick(g.totals), g.code)).join(" + ") : formatMoney(0)),
    any: (pick: (t: LedgerTotals) => number) => groups.some((g) => pick(g.totals) > 0),
    billsDueCount: groups.reduce((count, g) => count + g.totals.billsDueCount, 0),
  };
}

export const LEDGER_COLLECTIONS = [
  "workers",
  "attendance",
  "transport",
  "materials",
] as const;

/**
 * What's still owed on one bill: the whole total when it's "Due", total minus the amount paid
 * when it's "Part paid", and nothing otherwise.
 */
export function balanceDue(bill: Record<string, unknown>): number {
  const total = num(bill.amount);
  if (bill.paymentStatus === "due") return total;
  if (bill.paymentStatus === "partial") return Math.max(0, toPaise(total - num(bill.paidAmount)));
  return 0;
}

/** What's been paid on one bill. Paid and balance always add up to the bill's total. */
export const billPaid = (bill: Record<string, unknown>) => toPaise(num(bill.amount) - balanceDue(bill));

/**
 * What's been paid to a worker or team: the "Amount paid" on their form. A team marked Paid or Paid in
 * advance with that box left empty has been paid its whole amount.
 */
export function workerPaid(worker: LedgerRecord): number {
  const entered = num(worker.amountPaid);
  const settled = worker.paymentStatus === "paid" || worker.paymentStatus === "advance";
  return entered === 0 && settled && isTeam(worker) ? num(worker.amount) : entered;
}

/**
 * The money paid on an entry, by the day it was paid: its part payments with their own dates, or one payment
 * on the entry's date when there are none. Always adds up to `paid`: if the bill was changed after the
 * payments were entered, the difference goes on the last one.
 */
function datedPayments(record: LedgerRecord, paid: number): Payment[] {
  const payments: Payment[] = [];
  let left = paid;
  for (const p of readPayments(record.payments)) {
    const amount = Math.min(p.amount, left);
    if (amount > 0) payments.push({ amount, date: p.date });
    left = toPaise(left - amount);
  }
  if (left > 0) {
    const last = payments.at(-1);
    if (last) last.amount = toPaise(last.amount + left);
    else payments.push({ amount: left, date: entryDate(record) });
  }
  return payments;
}
export const billPayments = (bill: LedgerRecord) => datedPayments(bill, billPaid(bill));
export const workerPayments = (worker: LedgerRecord) => datedPayments(worker, workerPaid(worker));

export interface UnpaidBill {
  id: string;
  collection: "materials" | "transport";
  /** What the bill is for, e.g. "Cement" or "JCB" (or the name typed for "Other"). */
  title: string;
  /** Who it's from, when recorded (transport company); otherwise the quantity line, e.g. "120 Bag". */
  detail: string;
  date: string;
  status: "due" | "partial";
  total: number;
  paid: number;
  balance: number;
}

/** Every material and transport bill with money still owed, oldest first, with what's left to pay on each. */
export function unpaidBills(materials: LedgerRecord[], transport: LedgerRecord[]): UnpaidBill[] {
  const rows = (collection: "materials" | "transport", records: LedgerRecord[]): UnpaidBill[] => {
    const def = getCollection(collection);
    const titleField = def.fields.find((f) => f.name === def.titleField)!;
    const unitField = def.fields.find((f) => f.name === "unit");
    return records
      .filter((r) => balanceDue(r) > 0)
      .map((r) => ({
        id: r.id,
        collection,
        title: choiceLabel(def, titleField, r),
        detail:
          collection === "transport"
            ? String(r.transportName ?? "")
            : [r.quantity, unitField ? choiceLabel(def, unitField, r) : ""].filter((v) => v !== undefined && v !== "").join(" "),
        date: entryDate(r),
        status: r.paymentStatus === "partial" ? "partial" : "due",
        total: num(r.amount),
        paid: billPaid(r),
        balance: balanceDue(r),
      }));
  };
  return [...rows("materials", materials), ...rows("transport", transport)].sort((a, b) => a.date.localeCompare(b.date));
}

/** Bills (materials or transport) with money still owed ("Due" or "Part paid"): how much in total, and on how many bills. */
export function outstandingBills(records: LedgerRecord[]): { amount: number; count: number } {
  const owed = records.map((record) => balanceDue(record)).filter((amount) => amount > 0);
  return { amount: addMoney(owed), count: owed.length };
}
