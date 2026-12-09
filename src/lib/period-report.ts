/**
 * Project report for one day, week or month: material purchases, labour, transport, payments,
 * and what's owed to each worker/team as of the period's last day.
 * Plain data in (from report-data.ts), plain data out, so the page and the PDF show exactly the same numbers.
 * What counts as paid and owed is decided in ledger.ts, the same as on the dashboard and the overview.
 */
import type { Payment } from "@/lib/collections";
import { addMoney, dayWage, toPaise } from "@/lib/ledger";

/**
 * "total" is the whole project: from its first day (its start date, or its first entry if that's earlier) to today;
 * "custom" covers any chosen from–to dates.
 */
export type PeriodMode = "day" | "week" | "month" | "total" | "custom";

export interface ReportData {
  /** Day 1 of the project: its start date, or the earliest entry or payment if that's before it. */
  startDate: string;
  /** The last entry or payment, when it's dated after today "total" runs to it so nothing is left out. */
  lastDate: string;
  /** `balance` is what is still owed on the bill (all of it when Due, the rest when Part paid). */
  materials: {
    date: string;
    material: string;
    unit: string;
    /** null when only the bill's total was entered. */
    quantity: number | null;
    /** null when the bill's total was typed in without a price per unit. */
    unitPrice: number | null;
    /** "UPI", "Cash", …, or "" when not recorded. */
    paymentMode: string;
    status: PaymentStatus;
    /** Paid so far: all of it when Paid, part when Part paid. With `balance` it makes up `amount`. */
    paidAmount: number;
    payments: Payment[];
    amount: number;
    balance: number;
  }[];
  workers: {
    id: string;
    name: string;
    trade: string;
    isTeam: boolean;
    dailyWage: number;
    /** Team amount (teams only). */
    amount: number;
    amountPaid: number;
    /** That amount by the day it was paid. */
    payments: Payment[];
    date: string;
    /** "UPI", "Cash", …, or "" when not recorded. */
    paymentMode: string;
    status: PaymentStatus;
  }[];
  attendance: { date: string; workerId: string; status: string }[];
  /** `hours` and `ratePerHour` are null for full-amount hires. */
  transport: {
    date: string;
    vehicle: string;
    transportName: string;
    hours: number | null;
    ratePerHour: number | null;
    paymentMode: string;
    paidAmount: number;
    payments: Payment[];
    amount: number;
    status: PaymentStatus;
    balance: number;
  }[];
}

/** Payment status of a bill: "advance" | "paid" | "partial" | "due", or "" for older entries without one. */
export type PaymentStatus = string;

export const PAYMENT_STATUS_LABEL: Record<string, string> = { advance: "Paid in advance", paid: "Paid", partial: "Part paid", due: "Due" };

const STATUS_LABEL: Record<string, string> = { present: "Present", half: "Half day", absent: "Absent" };

// Dates are "YYYY-MM-DD" strings; arithmetic is in UTC so time zones can't shift a day.
const toUTC = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, days: number) => fromUTC(toUTC(iso) + days * 86_400_000);

/**
 * First and last date of the day, week (Monday–Sunday) or month containing `date`;
 * for "total", from `startDate` (day 1) to `date`; for "custom", from `date` to `endDate` (either order).
 */
export function periodRange(mode: PeriodMode, date: string, startDate?: string, endDate?: string): { from: string; to: string } {
  if (mode === "day") return { from: date, to: date };
  if (mode === "custom") {
    const end = endDate ?? date;
    return end < date ? { from: end, to: date } : { from: date, to: end };
  }
  if (mode === "total") return { from: startDate && startDate < date ? startDate : date, to: date };
  if (mode === "week") {
    const mondayOffset = (new Date(toUTC(date)).getUTCDay() + 6) % 7;
    const from = addDays(date, -mondayOffset);
    return { from, to: addDays(from, 6) };
  }
  const [y, m] = date.split("-").map(Number);
  return { from: `${date.slice(0, 7)}-01`, to: fromUTC(Date.UTC(y, m, 0)) };
}

export interface LabourLine {
  date: string;
  name: string;
  detail: string;
  amount: number;
}

export interface DueLine {
  name: string;
  kind: "Worker" | "Team";
  /** Most recent day worked (or the team's date) up to the end of the period. */
  lastWorked: string | null;
  earned: number;
  paid: number;
  due: number;
}

export interface PeriodReport {
  mode: PeriodMode;
  from: string;
  to: string;
  materials: ReportData["materials"];
  labour: LabourLine[];
  /** Worker and team entries dated in the period (as listed on the Labour page), each with what's due to them as of `duesAsOf`. */
  workers: (ReportData["workers"][number] & { due: number })[];
  transport: ReportData["transport"];
  /** Money handed over in the period, for bills and to workers and teams, on the day it was paid. */
  payments: { date: string; payee: string; kind: "Material" | "Transport" | "Worker" | "Team"; amount: number; mode?: string }[];
  /** The date dues are worked out to: the period's last day, or today if that's still ahead. */
  duesAsOf: string;
  /** Outstanding as of `duesAsOf`, only people with something due. */
  dues: DueLine[];
  totals: { materials: number; labour: number; transport: number; spent: number; billsDue: number; paid: number; due: number };
}

export function buildPeriodReport(data: ReportData, mode: PeriodMode, date: string, today?: string, endDate?: string): PeriodReport {
  const range = periodRange(mode, date, data.startDate, endDate);
  const from = range.from;
  // The whole project leaves nothing out, not even an entry dated ahead of today.
  const to = mode === "total" && data.lastDate > range.to ? data.lastDate : range.to;
  const duesAsOf = mode !== "total" && today && today < to ? today : to;
  const inRange = (d: string) => d >= from && d <= to;
  const byId = new Map(data.workers.map((w) => [w.id, w]));
  const wageOf = (a: ReportData["attendance"][number]) => dayWage(byId.get(a.workerId)?.dailyWage ?? 0, a.status);
  const individualAttendance = data.attendance.filter((a) => byId.has(a.workerId) && !byId.get(a.workerId)!.isTeam);

  const materials = data.materials.filter((m) => inRange(m.date)).sort((a, b) => a.date.localeCompare(b.date));

  const labour: LabourLine[] = [
    ...individualAttendance
      .filter((a) => inRange(a.date))
      .map((a) => ({ date: a.date, name: byId.get(a.workerId)!.name, detail: STATUS_LABEL[a.status] ?? a.status, amount: wageOf(a) })),
    ...data.workers
      .filter((w) => w.isTeam && inRange(w.date))
      .map((t) => ({ date: t.date, name: t.name, detail: `Team · ${t.trade}`, amount: t.amount })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  const transport = data.transport.filter((t) => inRange(t.date)).sort((a, b) => a.date.localeCompare(b.date));

  // Each payment counts on the day it was made, whenever the bill itself is dated.
  const payments: PeriodReport["payments"] = [
    ...data.materials.flatMap((m) => m.payments.map((p) => ({ ...p, payee: m.material, kind: "Material" as const }))),
    ...data.transport.flatMap((t) => t.payments.map((p) => ({ ...p, payee: t.transportName || t.vehicle, kind: "Transport" as const }))),
    ...data.workers.flatMap((w) => w.payments.map((p) => ({ ...p, payee: w.name, kind: w.isTeam ? ("Team" as const) : ("Worker" as const) }))),
  ]
    .filter((p) => inRange(p.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Dues as of the end of the period (or today): everything earned and paid up to that date.
  const standing = data.workers.map((w) => {
    const days = individualAttendance.filter((a) => a.workerId === w.id && a.date <= duesAsOf);
    const earned = w.isTeam ? (w.date <= duesAsOf ? w.amount : 0) : addMoney(days.map(wageOf));
    const paid = addMoney(w.payments.filter((p) => p.date <= duesAsOf).map((p) => p.amount));
    const worked = w.isTeam ? (w.date <= duesAsOf ? w.date : null) : (days.filter((a) => a.status !== "absent").map((a) => a.date).sort().at(-1) ?? null);
    return { worker: w, line: { name: w.name, kind: w.isTeam ? ("Team" as const) : ("Worker" as const), lastWorked: worked, earned, paid, due: toPaise(earned - paid) } };
  });
  const dues: DueLine[] = standing
    .map((s) => s.line)
    .filter((d) => d.due > 0)
    .sort((a, b) => b.due - a.due);
  const workers = standing
    .filter((s) => inRange(s.worker.date))
    .map((s) => ({ ...s.worker, due: s.line.due }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const materialTotal = addMoney(materials.map((m) => m.amount));
  const labourTotal = addMoney(labour.map((l) => l.amount));
  const transportTotal = addMoney(transport.map((t) => t.amount));
  // Still owed on this period's material and transport bills ("Due" in full, "Part paid" the rest).
  const billsDue = addMoney([...materials, ...transport].map((b) => b.balance));
  return {
    mode,
    from,
    to,
    duesAsOf,
    materials,
    labour,
    workers,
    transport,
    payments,
    dues,
    totals: {
      materials: materialTotal,
      labour: labourTotal,
      transport: transportTotal,
      spent: addMoney([materialTotal, labourTotal, transportTotal]),
      billsDue,
      paid: addMoney(payments.map((p) => p.amount)),
      due: addMoney(dues.map((d) => d.due)),
    },
  };
}
