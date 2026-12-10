/**
 * Every screen must show the same money. Each test project is made of entries saved through the real form
 * checks, while the right answer is worked out here on its own, in whole paise, without the app's ledger code.
 * Then the dashboard, overview, dues, reports and charts are all compared with it. Run with: npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { addLedgers, computeLedger, unpaidBills } from "@/lib/ledger";
import { buildPeriodReport } from "@/lib/period-report";
import { buildReportData } from "@/lib/report-data";
import type { LedgerRecord, Project } from "@/lib/types";
import { parseRecord } from "@/lib/validation";

const TODAY = "2026-12-08";
const paise = (rupees: number) => Math.round(rupees * 100);

/** Repeatable random numbers, so a failing project can be run again. */
function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return { int, pick: <T>(list: readonly T[]) => list[int(0, list.length - 1)] };
}

const day = (offset: number) => new Date(Date.UTC(2026, 11, 8) + offset * 86_400_000).toISOString().slice(0, 10);

async function makeProject(seed: number) {
  const r = random(seed);
  let id = 0;
  const truth = { spent: 0, paid: 0, billsDue: 0, billsDueCount: 0, workersDue: 0, advance: 0 };
  const records = { materials: [] as LedgerRecord[], transport: [] as LedgerRecord[], workers: [] as LedgerRecord[], attendance: [] as LedgerRecord[] };
  const project = { id: `p${seed}`, name: "Test", budget: 1_000_000, areaSqft: 1000, startDate: r.pick([undefined, day(-30), day(-5)]), createdAt: `${day(-30)}T00:00:00Z` } as unknown as Project;

  const save = async (collection: keyof typeof records, form: Record<string, unknown>) => {
    const parsed = await parseRecord(collection, form, async () => true);
    assert.ok(parsed.ok, parsed.ok ? "" : `${parsed.error} ${JSON.stringify(form)}`);
    const record = { ...parsed.values, id: `r${++id}`, projectId: project.id, createdBy: "", createdAt: `${TODAY}T00:00:00Z`, updatedAt: `${TODAY}T00:00:00Z` } as LedgerRecord;
    records[collection].push(record);
    return record;
  };
  /** Entries from before the start date to a little after today. */
  const date = () => day(r.int(-60, 10));
  /** Splits part (or all) of an amount into dated payments; returns them with what they add up to. */
  const split = (total: number, full: boolean) => {
    const paying = full ? total : r.int(1, total - 1);
    const first = paying > 1 ? r.int(1, paying - 1) : paying;
    const parts = [first, paying - first].filter((p) => p > 0);
    return { paying, rows: JSON.stringify(parts.map((p) => ({ amount: p / 100, date: date() }))) };
  };

  const bill = async (collection: "materials" | "transport", form: Record<string, unknown>, total: number) => {
    const kind = r.pick(["paid", "advance", "advance-some", "advance-over", "due", "part", "parts-in-full", "old-part"]);
    const payment: Record<string, unknown> = { paymentMode: r.pick(["upi", "cash"]), paymentStatus: kind };
    let paid = kind === "due" ? 0 : total;
    // Paid in advance with the amount given typed in: less than the bill, or more.
    if (kind === "advance-some" || kind === "advance-over") {
      paid = kind === "advance-some" ? r.int(1, total - 1) : total + r.int(1, 50_000);
      Object.assign(payment, { paymentStatus: "advance", paidAmount: paid / 100 });
    }
    if (kind === "part" || kind === "parts-in-full" || kind === "old-part") {
      const s = split(total, kind === "parts-in-full");
      paid = s.paying;
      Object.assign(payment, { paymentStatus: "partial", payments: s.rows });
    }
    const record = await save(collection, { date: date(), ...form, ...payment });
    // Saved before payments had their own dates: only the amount paid.
    if (kind === "old-part") delete record.payments;
    truth.spent += total;
    truth.paid += paid;
    truth.billsDue += Math.max(0, total - paid);
    truth.advance += Math.max(0, paid - total);
    if (total > paid) truth.billsDueCount++;
  };

  for (let i = r.int(0, 8); i > 0; i--) {
    const [quantity, price] = [r.int(1, 200), r.int(100, 99_999)];
    await bill("materials", { category: r.pick(["cement", "steel", "sand"]), unit: "bag", quantity, unitPrice: price / 100 }, quantity * price);
  }
  for (let i = r.int(0, 5); i > 0; i--) {
    const [hours, rate] = [r.int(1, 12), r.int(10_000, 300_000)];
    if (r.int(0, 1)) await bill("transport", { vehicle: "jcb", chargeType: "hourly", hours, ratePerHour: rate / 100 }, hours * rate);
    else await bill("transport", { vehicle: "truck", chargeType: "full", fullAmount: rate / 100 }, rate);
  }

  const owe = (earned: number, paid: number) => {
    truth.spent += earned;
    truth.paid += paid;
    truth.workersDue += Math.max(0, earned - paid);
    truth.advance += Math.max(0, paid - earned);
  };
  for (let i = r.int(0, 4); i > 0; i--) {
    const total = r.int(100_000, 9_000_000);
    const kind = r.pick(["paid", "paid-blank", "due", "part", "parts-in-full"]);
    const form: Record<string, unknown> = { date: date(), workerType: "team", name: `Team ${i}`, trade: "mason", amount: total / 100, paymentMode: "cash", paymentStatus: kind.startsWith("paid") ? "paid" : kind };
    let paid = kind === "due" ? 0 : total;
    if (kind === "paid") form.amountPaid = total / 100;
    if (kind === "part" || kind === "parts-in-full") {
      const s = split(total, kind === "parts-in-full");
      paid = s.paying;
      Object.assign(form, { paymentStatus: "partial", payments: s.rows });
    }
    await save("workers", form);
    owe(total, paid);
  }
  for (let i = r.int(0, 4); i > 0; i--) {
    // Often an odd number of paise, so half a day has to be rounded (up).
    const wage = r.int(40_000, 120_000);
    const paid = r.pick([0, r.int(1, 1_000_000)]);
    const worker = await save("workers", { date: date(), workerType: "worker", name: `Worker ${i}`, trade: "helper", dailyWage: wage / 100, paymentMode: "cash", paymentStatus: "due", ...(paid ? { amountPaid: paid / 100 } : {}) });
    let earned = 0;
    for (let d = r.int(0, 20); d > 0; d--) {
      const status = r.pick(["present", "half", "absent"]);
      await save("attendance", { date: day(r.int(-60, 10)), workerId: worker.id, status });
      earned += status === "present" ? wage : status === "half" ? Math.ceil(wage / 2) : 0;
    }
    owe(earned, paid);
  }
  return { project, records, truth };
}

test("dashboard, overview, dues and reports all show the same totals, to the paisa", async () => {
  const everything = { spent: 0, paid: 0, billsDue: 0, workersDue: 0 };
  const ledgers = [];
  for (let seed = 1; seed <= 1000; seed++) {
    const { project, records, truth } = await makeProject(seed);
    const at = `project ${seed}`;
    const ledger = computeLedger({ project, ...records });
    ledgers.push(ledger);

    // Overview tiles.
    assert.equal(paise(ledger.totalCost), truth.spent, `${at}: overview total spent`);
    assert.equal(paise(ledger.paidTotal), truth.paid, `${at}: overview paid out`);
    assert.equal(paise(ledger.billsDue), truth.billsDue, `${at}: overview unpaid bills`);
    assert.equal(ledger.billsDueCount, truth.billsDueCount, `${at}: overview unpaid bill count`);
    assert.equal(paise(ledger.workerDueTotal), truth.workersDue, `${at}: overview owed to workers`);
    // Spent = paid + still owed (less anything paid to workers ahead of their work).
    assert.equal(truth.spent, truth.paid + truth.billsDue + truth.workersDue - truth.advance, `${at}: books balance`);

    // Dues page, and the charts on Reports.
    const bills = unpaidBills(records.materials, records.transport);
    assert.equal(bills.reduce((s, b) => s + paise(b.balance), 0), truth.billsDue, `${at}: dues list`);
    for (const b of bills) assert.equal(paise(b.paid) + paise(b.balance), paise(b.total), `${at}: a bill's paid and balance`);
    assert.equal(ledger.byCategory.reduce((s, c) => s + paise(c.amount), 0), truth.spent, `${at}: category chart`);
    assert.equal(ledger.byMonth.reduce((s, m) => s + paise(m.amount), 0), truth.spent, `${at}: monthly chart`);

    // The whole-project report (also the PDF).
    const data = buildReportData(project, records);
    const report = buildPeriodReport(data, "total", TODAY, TODAY);
    assert.equal(paise(report.totals.spent), truth.spent, `${at}: report total spent`);
    assert.equal(paise(report.totals.paid), truth.paid, `${at}: report paid out`);
    assert.equal(paise(report.totals.billsDue), truth.billsDue, `${at}: report unpaid bills`);
    assert.equal(paise(report.totals.due), truth.workersDue, `${at}: report owed to workers`);

    // Month by month, the reports add up to the whole project: nothing missed, nothing counted twice.
    let [spent, paid] = [0, 0];
    for (const month of ["2026-10", "2026-11", "2026-12"]) {
      const m = buildPeriodReport(data, "month", `${month}-15`, TODAY);
      spent += paise(m.totals.spent);
      paid += paise(m.totals.paid);
    }
    assert.equal(spent, truth.spent, `${at}: monthly reports, spent`);
    assert.equal(paid, truth.paid, `${at}: monthly reports, paid`);

    for (const key of ["spent", "paid", "billsDue", "workersDue"] as const) everything[key] += truth[key];
  }
  // Dashboard: all projects together.
  const totals = addLedgers(ledgers);
  for (const key of ["spent", "paid", "billsDue", "workersDue"] as const) assert.equal(paise(totals[key]), everything[key], `dashboard ${key}`);
});

test("a part payment counts on the day it was paid, not the bill's date", async () => {
  const parsed = await parseRecord(
    "materials",
    { date: "2026-11-20", category: "cement", unit: "bag", quantity: 100, unitPrice: 400, paymentMode: "upi", paymentStatus: "partial", payments: [{ amount: 10000, date: "2026-11-20" }, { amount: 5000, date: "2026-12-02" }] },
    async () => true,
  );
  assert.ok(parsed.ok);
  const bill = { ...parsed.values, id: "m", createdAt: "2026-11-20T00:00:00Z" } as unknown as LedgerRecord;
  const data = buildReportData({ createdAt: "2026-11-20T00:00:00Z" } as Project, { materials: [bill], transport: [], workers: [], attendance: [] });
  assert.equal(buildPeriodReport(data, "month", "2026-11-01", TODAY).totals.paid, 10000);
  assert.equal(buildPeriodReport(data, "month", "2026-12-01", TODAY).totals.paid, 5000);
});

test("a bill changed after it was paid in parts still balances", () => {
  const bill = { id: "m", createdAt: "2026-12-01T00:00:00Z", date: "2026-12-01", category: "cement", paymentStatus: "paid", payments: JSON.stringify([{ amount: 300, date: "2026-12-01" }, { amount: 200, date: "2026-12-03" }]) };
  for (const amount of [250, 500, 900]) {
    const records = { materials: [{ ...bill, amount } as unknown as LedgerRecord], transport: [], workers: [], attendance: [] };
    const project = { createdAt: "2026-12-01T00:00:00Z" } as Project;
    assert.equal(computeLedger({ project, ...records }).paidTotal, amount);
    assert.equal(buildPeriodReport(buildReportData(project, records), "total", TODAY, TODAY).totals.paid, amount);
  }
});

test("a team can't be saved as Paid with only part of the money entered", async () => {
  const team = { date: TODAY, workerType: "team", name: "Team", trade: "mason", amount: 50000, paymentMode: "cash", paymentStatus: "paid" };
  assert.equal((await parseRecord("workers", { ...team, amountPaid: 20000 }, async () => true)).ok, false);
  assert.equal((await parseRecord("workers", { ...team, amountPaid: 50000 }, async () => true)).ok, true);
  assert.equal((await parseRecord("workers", team, async () => true)).ok, true);
});
