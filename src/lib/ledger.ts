import { allChoices, choiceLabel, getCollection, isTeam } from "@/lib/collections";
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

const num = (value: unknown) => (typeof value === "number" ? value : 0);
const sum = (records: LedgerRecord[], field = "amount") => records.reduce((total, r) => total + num(r[field]), 0);

export const DAILY_LABOUR_KEY = "daily-labour";
export const TRANSPORT_KEY = "transport";
const DAY_FRACTION: Record<string, number> = { present: 1, half: 0.5, absent: 0 };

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
      date: String(a.date),
      days: DAY_FRACTION[String(a.status)] ?? 0,
      earned: (DAY_FRACTION[String(a.status)] ?? 0) * (wages.get(String(a.workerId)) ?? 0),
    }));
  const teams = workers.filter(isTeam).map((t) => ({
    workerId: t.id,
    date: String(t.date ?? t.createdAt.slice(0, 10)),
    days: 0,
    earned: num(t.amount),
  }));
  return [...daily, ...teams];
}

export function computeLedger(input: LedgerInput) {
  const { project, workers, attendance, transport, materials } = input;
  const labour = labourEntries(workers, attendance);

  const materialTotal = sum(materials);
  const labourCost = labour.reduce((total, l) => total + l.earned, 0);
  const transportTotal = sum(transport);
  const totalCost = materialTotal + labourCost + transportTotal;
  // "Amount paid" entered on the worker/team form.
  const paidTotal = sum(workers, "amountPaid");
  const budget = project.budget ?? 0;

  const byCategory = [
    // Each material type (cement, steel, sand, …) from the Materials page, plus labour and transport.
    ...allChoices("materials", "category").map((c) => ({
      key: c.value,
      label: c.label,
      amount: sum(materials.filter((m) => m.category === c.value)),
    })),
    { key: DAILY_LABOUR_KEY, label: "Labour (workers & teams)", amount: labourCost },
    { key: TRANSPORT_KEY, label: "Transport & machinery", amount: transportTotal },
  ]
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const months = new Map<string, number>();
  for (const e of [...materials, ...transport]) months.set(String(e.date).slice(0, 7), (months.get(String(e.date).slice(0, 7)) ?? 0) + num(e.amount));
  for (const l of labour) months.set(l.date.slice(0, 7), (months.get(l.date.slice(0, 7)) ?? 0) + l.earned);
  const byMonth = [...months.entries()]
    .filter(([month]) => /^\d{4}-\d{2}$/.test(month))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amount]) => ({ month, amount }));

  const workerDues = workers
    .map((w) => {
      const mine = labour.filter((l) => l.workerId === w.id);
      const earned = mine.reduce((total, l) => total + l.earned, 0);
      const paid = num(w.amountPaid);
      return {
        id: w.id,
        name: String(w.name),
        isTeam: isTeam(w),
        trade: String(w.trade ?? ""),
        dailyWage: num(w.dailyWage),
        days: mine.reduce((total, l) => total + l.days, 0),
        earned,
        paid,
        due: earned - paid,
      };
    })
    .sort((a, b) => b.due - a.due);

  return {
    materialTotal,
    labourCost,
    transportTotal,
    totalCost,
    paidTotal,
    budget,
    remaining: budget - totalCost,
    budgetUsedPct: budget > 0 ? (totalCost / budget) * 100 : null,
    costPerSqft: project.areaSqft ? totalCost / project.areaSqft : null,
    workerDueTotal: workerDues.reduce((total, w) => total + Math.max(0, w.due), 0),
    byCategory,
    byMonth,
    workerDues,
  };
}

export type Ledger = ReturnType<typeof computeLedger>;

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
  const total = Number(bill.amount) || 0;
  if (bill.paymentStatus === "due") return total;
  if (bill.paymentStatus === "partial") return Math.max(0, Math.round((total - (Number(bill.paidAmount) || 0)) * 100) / 100);
  return 0;
}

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
        date: String(r.date ?? ""),
        status: r.paymentStatus === "partial" ? "partial" : "due",
        total: Number(r.amount) || 0,
        paid: r.paymentStatus === "partial" ? Number(r.paidAmount) || 0 : 0,
        balance: balanceDue(r),
      }));
  };
  return [...rows("materials", materials), ...rows("transport", transport)].sort((a, b) => a.date.localeCompare(b.date));
}

/** Bills (materials or transport) with money still owed ("Due" or "Part paid"): how much in total, and on how many bills. */
export function outstandingBills(records: LedgerRecord[]): { amount: number; count: number } {
  const owed = records.map((record) => balanceDue(record)).filter((amount) => amount > 0);
  return { amount: owed.reduce((sum, amount) => sum + amount, 0), count: owed.length };
}
