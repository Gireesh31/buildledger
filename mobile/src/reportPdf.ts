import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { choiceLabel, getCollection, isFieldVisible, readPayments, type CollectionName, type FieldDef } from "@/lib/collections";
import { formatDate, formatNumber } from "@/lib/format";
import { addMoney, balanceDue, billAdvance, billPaid } from "@/lib/ledger";
import { cellTone, ordinal, summaryTone, TONE_HEX, type PaymentLine, type Tone } from "@/lib/pdf-tones";
import { PAYMENT_STATUS_LABEL, type PeriodReport } from "@/lib/period-report";
import type { LedgerRecord } from "@/lib/types";
import { loadRecords } from "./data";

const MODE_NAME = { day: "Daily", week: "Weekly", month: "Monthly", total: "Day 1 to today", custom: "Custom dates" } as const;
/** Money column cells: the heading says "(₹)", so the cells are plain amounts that line up. */
const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const status = (s: string) => PAYMENT_STATUS_LABEL[s] ?? "-";

/** A table cell: text, or a list of payments shown one under another with their parts lined up. */
type Cell = string | { payments: PaymentLine[] };

/** Payments one per line: "1st", the amount, the date and the mode, each lined up with the line above. */
const paymentsHtml = (payments: PaymentLine[]) =>
  `<table class="pay">${payments
    .map((p) => `<tr><td class="nth">${esc(p.nth)}</td><td class="amt paid">${esc(p.amount)}</td><td>${esc(p.date)}</td><td>${esc(p.mode)}</td></tr>`)
    .join("")}</table>`;

/**
 * One table; `right` lists the numeric (right-aligned) columns. Amounts are coloured by their column (due red,
 * paid green, advance yellow, statuses to match); `tones` sets a column's colour, `summary` colours by the line's label.
 */
function table(
  title: string,
  head: string[],
  rows: Cell[][],
  right: number[],
  foot?: string[],
  empty = "Nothing in this period.",
  options: { tones?: Record<number, Tone>; summary?: boolean } = {},
) {
  const toneOf = (row: Cell[], i: number, text: string): Tone | undefined => {
    if (!text.trim() || text.trim() === "-") return undefined;
    if (options.tones?.[i]) return options.tones[i];
    if (options.summary) return i > 0 ? summaryTone(String(row[0] ?? "")) : undefined;
    return cellTone(head[i] ?? "", text);
  };
  const cell = (tag: "td" | "th", value: Cell, i: number, row: Cell[], isFoot = false) => {
    if (typeof value !== "string") return `<${tag}>${paymentsHtml(value.payments)}</${tag}>`;
    const tone = tag === "td" && !(isFoot && i === 0) ? toneOf(row, i, value) : undefined;
    const classes = [right.includes(i) ? "r" : "", tone ?? ""].filter(Boolean).join(" ");
    return `<${tag}${classes ? ` class="${classes}"` : ""}>${esc(value)}</${tag}>`;
  };
  return `<h2>${esc(title)}</h2>${
    rows.length === 0
      ? `<p class="note">${esc(empty)}</p>`
      : `<table><thead><tr>${head.map((h, i) => cell("th", h, i, head)).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c, i) => cell("td", c, i, r)).join("")}</tr>`)
          .join("")}</tbody>${foot ? `<tfoot><tr>${foot.map((c, i) => cell("td", c, i, foot, true)).join("")}</tr></tfoot>` : ""}</table>`
  }`;
}

/** The same report as the website's PDF (same sections and columns), shared from the phone. */
export async function sharePeriodReportPdf(report: PeriodReport, projectName: string, periodLabel: string) {
  const t = report.totals;
  const body = [
    table(
      "Summary",
      ["", "Amount (₹)"],
      [
        ["Material purchases", money(t.materials)],
        ["Labour (workers & teams)", money(t.labour)],
        ["Transport & machinery", money(t.transport)],
        ["Total spent", money(t.spent)],
        ["Paid out", money(t.paid)],
        [`Owed to workers as of ${formatDate(report.duesAsOf)}`, money(t.due)],
        ["Unpaid bills (materials & transport)", money(t.billsDue)],
      ],
      [1],
      undefined,
      undefined,
      { summary: true },
    ),
    table(
      "Material purchases",
      ["Date", "Material", "Unit", "Quantity", "Price per unit (₹)", "Payment mode", "Payment status", "Amount paid (₹)", "Total price (₹)", "Balance due (₹)"],
      report.materials.map((m) => [formatDate(m.date), m.material, m.unit, m.quantity === null ? "-" : formatNumber(m.quantity), m.unitPrice === null ? "-" : money(m.unitPrice), m.paymentMode || "-", status(m.status), m.paidAmount > 0 ? money(m.paidAmount) : "-", money(m.amount), m.balance > 0 ? money(m.balance) : m.status === "advance" && m.paidAmount > m.amount ? `${money(m.paidAmount - m.amount)} advance` : "-"]),
      [3, 4, 7, 8, 9],
      ["Total", "", "", "", "", "", "", money(addMoney(report.materials.map((m) => m.paidAmount))), money(t.materials), money(addMoney(report.materials.map((m) => m.balance)))],
    ),
    table(
      "Workers & teams",
      ["Date", "Type", "Name", "Trade", "Daily wage (₹)", "Team amount (₹)", "Amount paid (₹)", "Payment mode", "Payment status", "Due (₹)"],
      report.workers.map((w) => [
        formatDate(w.date),
        w.isTeam ? "Team" : "Worker",
        w.name,
        w.trade,
        w.isTeam ? "-" : money(w.dailyWage),
        w.isTeam ? money(w.amount) : "-",
        w.amountPaid > 0 ? money(w.amountPaid) : "-",
        w.paymentMode || "-",
        status(w.status),
        w.due > 0 ? money(w.due) : w.due < 0 ? `${money(-w.due)} advance` : "Paid",
      ]),
      [4, 5, 6, 9],
      ["Total", "", "", "", "", money(addMoney(report.workers.map((w) => (w.isTeam ? w.amount : 0)))), money(addMoney(report.workers.map((w) => w.amountPaid))), "", "", money(addMoney(report.workers.map((w) => Math.max(0, w.due))))],
    ),
    table(
      "Labour cost (attendance & teams)",
      ["Date", "Worker / team", "Details", "Amount (₹)"],
      report.labour.map((l) => [formatDate(l.date), l.name, l.detail, money(l.amount)]),
      [3],
      ["Total", "", "", money(t.labour)],
    ),
    table(
      "Transport & machinery",
      ["Date", "Vehicle", "Name of the transport", "Charged", "Hours", "Rate per hour (₹)", "Payment mode", "Payment status", "Amount paid (₹)", "Total (₹)", "Balance due (₹)"],
      report.transport.map((v) => [
        formatDate(v.date),
        v.vehicle,
        v.transportName || "-",
        v.hours !== null ? "Per hour" : "Full amount",
        v.hours !== null ? formatNumber(v.hours) : "-",
        v.ratePerHour !== null ? money(v.ratePerHour) : "-",
        v.paymentMode || "-",
        status(v.status),
        v.paidAmount > 0 ? money(v.paidAmount) : "-",
        money(v.amount),
        v.balance > 0 ? money(v.balance) : v.status === "advance" && v.paidAmount > v.amount ? `${money(v.paidAmount - v.amount)} advance` : "-",
      ]),
      [4, 5, 8, 9, 10],
      ["Total", "", "", "", "", "", "", "", money(addMoney(report.transport.map((v) => v.paidAmount))), money(t.transport), money(addMoney(report.transport.map((v) => v.balance)))],
    ),
    table(
      "Payments made",
      ["Date", "Paid for", "Type", "Amount (₹)"],
      report.payments.map((p) => [formatDate(p.date), p.payee, p.kind, money(p.amount)]),
      [3],
      ["Total", "", "", money(t.paid)],
      "Nothing paid in this period.",
      { tones: { 3: "paid" } },
    ),
    table(
      `Owed to workers as of ${formatDate(report.duesAsOf)}`,
      ["Worker / team", "Type", "Last worked", "Earned (₹)", "Paid (₹)", "Due (₹)"],
      report.dues.map((d) => [d.name, d.kind, d.lastWorked ? formatDate(d.lastWorked) : "-", money(d.earned), money(d.paid), money(d.due)]),
      [3, 4, 5],
      ["Total", "", "", "", "", money(t.due)],
      "Nothing owed. All workers and teams are settled.",
      { tones: { 4: "paid", 5: "due" } },
    ),
  ].join("");

  await printAndShare(`${MODE_NAME[report.mode]} report - ${projectName}`, `${periodLabel} · Generated ${formatDate(new Date().toISOString())} by BuildLedger`, body, "Share report");
}

/** An A4 landscape page in the website PDF's style, printed to a file and opened in the share sheet. */
async function printAndShare(title: string, sub: string, body: string, dialogTitle: string) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #1c1917; font-size: 10px; }
    .bar { height: 5px; background: #1f5135; margin-bottom: 10px; }
    h1 { font-size: 18px; margin: 0; } .sub { color: #666; margin: 4px 0 14px; }
    h2 { color: #c2410c; font-size: 13px; margin: 16px 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #1f5135; color: #fff; text-align: left; padding: 5px; }
    td { padding: 5px; border-bottom: 1px solid #eee; }
    tfoot td { background: #fff1e6; font-weight: bold; }
    .r { text-align: right; } .note { color: #777; }
    .due { color: ${TONE_HEX.due}; font-weight: 600; } .paid { color: ${TONE_HEX.paid}; font-weight: 600; } .advance { color: ${TONE_HEX.advance}; font-weight: 600; }
    table.pay { width: auto; } table.pay td { border: 0; padding: 1px 8px 1px 0; white-space: nowrap; }
    table.pay .nth { color: #666; } table.pay .amt { text-align: right; }
  </style></head><body><div class="bar"></div>
  <h1>${esc(title)}</h1>
  <p class="sub">${esc(sub)}</p>
  ${body}</body></html>`;

  const { uri } = await Print.printToFileAsync({ html, width: 842, height: 595 });
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle, UTI: "com.adobe.pdf" });
}

/**
 * One project list (materials, workers, attendance, transport, daily log) as a PDF table, like the
 * website's "Download lists as PDF": names for linked entries, choice labels, rupee columns and totals.
 * `period`: only entries dated from `from` to `to`.
 */
export async function shareCollectionPdf(projectId: string, projectName: string, collection: CollectionName, title: string, period?: { from: string; to: string; label: string }) {
  const def = getCollection(collection);
  const all = await loadRecords(projectId, collection);
  const dateOf = (r: LedgerRecord) => String(r[def.dateField ?? ""] ?? r.createdAt.slice(0, 10));
  const records = period ? all.filter((r) => dateOf(r) >= period.from && dateOf(r) <= period.to) : all;

  const refNames = new Map<string, string>();
  for (const ref of new Set(def.fields.flatMap((f) => (f.ref ? [f.ref] : [])))) {
    const titleField = getCollection(ref).titleField;
    for (const r of await loadRecords(projectId, ref)) refNames.set(r.id, String(r[titleField] ?? ""));
  }
  const show = (field: FieldDef, record: LedgerRecord): Cell => {
    const value = record[field.name];
    if (field.name === "paidAmount") return billPaid(record) > 0 ? money(billPaid(record)) : "-";
    if (value === undefined || value === "" || !isFieldVisible(field, record)) return "-";
    if (field.kind === "money") return money(Number(value));
    if (field.kind === "number") return Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
    if (field.kind === "date") return formatDate(String(value));
    if (field.kind === "payments") {
      // One line per payment, its amount, date and mode lined up with the ones above it.
      const payments = readPayments(value).map((p, i) => ({
        nth: ordinal(i + 1),
        amount: money(p.amount),
        date: formatDate(p.date),
        mode: choiceLabel(def, def.fields.find((f) => f.name === "paymentMode")!, { paymentMode: p.mode ?? record.paymentMode }),
      }));
      return payments.length ? { payments } : "-";
    }
    if (field.kind === "select" || field.kind === "radio") return choiceLabel(def, field, record);
    if (field.kind === "ref") return refNames.get(String(value)) ?? "(deleted)";
    return String(value);
  };

  const fields = def.fields.filter((f) => !f.describes);
  const hasBalance = def.fields.some((f) => f.name === "paidAmount");
  const head = [...fields.map((f) => (f.kind === "money" ? `${f.label} (₹)` : f.label)), ...(hasBalance ? ["Balance due (₹)"] : [])];
  const sorted = def.dateField ? [...records].sort((a, b) => String(a[def.dateField!]).localeCompare(String(b[def.dateField!]))) : records;
  const rows = sorted.map((r) => {
    const balance = balanceDue(r);
    const advance = billAdvance(r);
    return [...fields.map((f) => show(f, r)), ...(hasBalance ? [balance > 0 ? money(balance) : advance > 0 ? `${money(advance)} advance` : "-"] : [])];
  });
  const right = [...fields.flatMap((f, i) => (f.kind === "money" || f.kind === "number" ? [i] : [])), ...(hasBalance ? [fields.length] : [])];

  const sum = (pick: (r: LedgerRecord) => number) => money(addMoney(records.map(pick)));
  const foot: string[] = head.map(() => "");
  foot[0] = "Total";
  const amountIndex = fields.findIndex((f) => f.name === "amount" && !f.showIf);
  if (amountIndex >= 0) foot[amountIndex] = sum((r) => Number(r.amount) || 0);
  const paidIndex = fields.findIndex((f) => f.name === "paidAmount");
  if (paidIndex >= 0) foot[paidIndex] = sum(billPaid);
  if (hasBalance) foot[fields.length] = sum((r) => balanceDue(r));
  const hasTotals = amountIndex >= 0 || paidIndex >= 0 || hasBalance;

  const sub = `${period ? `${period.label} · ` : ""}${records.length} ${records.length === 1 ? "entry" : "entries"} · Generated ${formatDate(new Date().toISOString())} by BuildLedger`;
  await printAndShare(`${title} - ${projectName}`, sub, table(title, head, rows, right, hasTotals && rows.length > 0 ? foot : undefined, "No entries in this period."), `Share ${title}`);
}
