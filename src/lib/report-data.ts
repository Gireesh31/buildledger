import { choiceLabel, getCollection, isTeam, optionLabel } from "@/lib/collections";
import { balanceDue, billPaid, billPayments, entryDate, workerPaid, workerPayments, type LedgerInput } from "@/lib/ledger";
import type { ReportData } from "@/lib/period-report";
import type { Project } from "@/lib/types";

/** Plain, labelled data for the period report, used by both the website's and the app's Reports page. */
export function buildReportData(project: Project, records: Omit<LedgerInput, "project">): ReportData {
  const field = (collection: "materials" | "workers" | "transport", name: string) => getCollection(collection).fields.find((f) => f.name === name)!;
  const label = (collection: "materials" | "workers" | "transport", name: string, value: unknown) => (value ? optionLabel(field(collection, name), value) : "");

  // Old or incomplete entries are kept: the overview counts every entry, so the report has to as well.
  const materials: ReportData["materials"] = records.materials.map((m) => ({
    date: entryDate(m),
    material: choiceLabel(getCollection("materials"), field("materials", "category"), m),
    unit: label("materials", "unit", m.unit),
    quantity: m.quantity === undefined || m.quantity === "" ? null : Number(m.quantity) || 0,
    unitPrice: m.unitPrice === undefined || m.unitPrice === "" ? null : Number(m.unitPrice) || 0,
    amount: Number(m.amount) || 0,
    paymentMode: label("materials", "paymentMode", m.paymentMode),
    status: String(m.paymentStatus ?? ""),
    paidAmount: billPaid(m),
    payments: billPayments(m),
    balance: balanceDue(m),
  }));
  const workers: ReportData["workers"] = records.workers.map((w) => ({
    id: w.id,
    name: String(w.name),
    trade: label("workers", "trade", w.trade),
    isTeam: isTeam(w),
    dailyWage: Number(w.dailyWage) || 0,
    amount: Number(w.amount) || 0,
    amountPaid: workerPaid(w),
    payments: workerPayments(w),
    date: entryDate(w),
    paymentMode: label("workers", "paymentMode", w.paymentMode),
    status: String(w.paymentStatus ?? ""),
  }));
  const attendance: ReportData["attendance"] = records.attendance.map((a) => ({ date: entryDate(a), workerId: String(a.workerId), status: String(a.status) }));
  const transport: ReportData["transport"] = records.transport.map((t) => ({
    date: entryDate(t),
    vehicle: choiceLabel(getCollection("transport"), field("transport", "vehicle"), t),
    transportName: String(t.transportName ?? ""),
    hours: t.chargeType === "hourly" ? Number(t.hours) || 0 : null,
    ratePerHour: t.chargeType === "hourly" ? Number(t.ratePerHour) || 0 : null,
    paymentMode: label("transport", "paymentMode", t.paymentMode),
    amount: Number(t.amount) || 0,
    status: String(t.paymentStatus ?? ""),
    paidAmount: billPaid(t),
    payments: billPayments(t),
    balance: balanceDue(t),
  }));

  // Work is often bought or paid for before the official start date, so day 1 is whichever came first.
  const dates = [...materials, ...workers, ...transport]
    .flatMap((e) => [e.date, ...e.payments.map((p) => p.date)])
    .concat(attendance.map((a) => a.date))
    .sort();
  const start = project.startDate || dates[0] || project.createdAt.slice(0, 10);
  return {
    startDate: dates[0] && dates[0] < start ? dates[0] : start,
    lastDate: dates.at(-1) ?? start,
    materials,
    workers,
    attendance,
    transport,
  };
}
