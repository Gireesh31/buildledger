/**
 * PDF documents built in the browser with jsPDF: the period report and plain table exports.
 * jsPDF's built-in fonts have no ₹ glyph, so money columns say "(Rs.)" in the heading and the
 * cells hold plain amounts with two decimals, which keeps the digits lined up.
 */
import { formatDate } from "@/lib/format";
import { addMoney } from "@/lib/ledger";
import { PAYMENT_STATUS_LABEL, type PeriodReport } from "@/lib/period-report";
import { cellTone, summaryTone, TONE_RGB, type PaymentLine, type Tone } from "@/lib/pdf-tones";

const status = (value: string) => PAYMENT_STATUS_LABEL[value] ?? "-";

/** An amount for a money column (its heading says "(Rs.)"): Indian grouping, always two decimals. */
export const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** An amount inside running text, where there's no column heading to carry the unit. */
export const rs = (n: number) => `Rs. ${money(n)}`;
const num = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "project";

/** A table cell: text, or a list of payments drawn one under another with their parts lined up. */
type Cell = string | number | { payments: PaymentLine[] };
const isPayments = (raw: unknown): raw is { payments: PaymentLine[] } => typeof raw === "object" && raw !== null && "payments" in raw;

/** The payments column: "1st", the amount (right-aligned), the date and the mode, each in its own lane. */
const PAY_FONT = 8;
const PAY_LANES = { amountRight: 78, date: 86, mode: 140, width: 186 };
const asInput = (cell: Cell) => (isPayments(cell) ? { content: " ", payments: cell.payments } : cell);

/** A4 document with a title block, section headings, tables and page numbers. */
async function createDocument(title: string, subtitle: string, orientation: "portrait" | "landscape" = "portrait") {
  const [{ jsPDF }, tableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = tableModule.autoTable ?? tableModule.default;
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation });
  const margin = 40;
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = margin;

  doc.setFillColor(234, 88, 12).rect(0, 0, doc.internal.pageSize.getWidth(), 6, "F");
  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(28, 25, 23).text(title, margin, y + 10);
  y += 28;
  // The built-in PDF font has no en/em dash ("23 Oct – 27 Oct" would lose its dash).
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(100).text(subtitle.replace(/[–—]/g, "-"), margin, y);
  doc.text(`Generated ${formatDate(new Date().toISOString())} by BuildLedger`, margin, y + 14);
  doc.setTextColor(0);
  y += 34;

  const api = {
    heading(text: string) {
      if (y > pageHeight - 120) {
        doc.addPage();
        y = margin;
      }
      doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(194, 65, 12).text(text, margin, y + 12);
      doc.setTextColor(0);
      y += 20;
    },
    note(text: string) {
      doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(110).text(text, margin, y + 8);
      doc.setTextColor(0);
      y += 22;
    },
    /**
     * `right`: index from which columns are right-aligned, or the list of right-aligned columns (numbers).
     * Amounts are coloured by their column (due red, paid green, advance yellow, statuses to match); `tones` sets
     * a column's colour outright, and `summary` colours each amount by its line's label.
     */
    table(head: string[], body: Cell[][], right: number | number[] = head.length, foot?: Cell[], options: { tones?: Record<number, Tone>; summary?: boolean } = {}) {
      const isRight = (i: number) => (Array.isArray(right) ? right.includes(i) : i >= right);
      const toneOf = (row: Cell[] | undefined, column: number, text: string): Tone | undefined => {
        if (!text.trim() || text.trim() === "-") return undefined;
        if (options.tones?.[column]) return options.tones[column];
        if (options.summary) return column > 0 ? summaryTone(String(row?.[0] ?? "")) : undefined;
        return cellTone(head[column] ?? "", text);
      };
      const payLines = new WeakMap<object, PaymentLine[]>();
      autoTable(doc, {
        startY: y,
        head: [head],
        // A payments cell goes in as a cell with its own content, the payments kept on it for drawing.
        body: body.map((row) => row.map(asInput)),
        foot: foot ? [foot.map(asInput)] : undefined,
        margin: { left: margin, right: margin },
        styles: { fontSize: 9, cellPadding: 4, overflow: "linebreak" },
        headStyles: { fillColor: [234, 88, 12], textColor: 255 },
        footStyles: { fillColor: [255, 241, 230], textColor: [28, 25, 23], fontStyle: "bold" },
        alternateRowStyles: { fillColor: [250, 248, 245] },
        // Short values (a date, "12,000 Nos", "Part paid", "6.5 hrs x Rs. 1,200.00") stay on one line.
        columnStyles: Object.fromEntries(
          head.map((h, i) => {
            const minCellWidth = /^payments$/i.test(h)
              ? PAY_LANES.width
              : /date/i.test(h) ? 62 : /status$/i.test(h) ? 82 : /quantity/i.test(h) ? 60 : /^charged$/i.test(h) ? 108 : undefined;
            return [i, { halign: isRight(i) ? "right" : "left", ...(minCellWidth && { minCellWidth }) }];
          }),
        ),
        didParseCell: (cell) => {
          if (cell.section !== "body" && isRight(cell.column.index)) cell.cell.styles.halign = "right";
          if (cell.section === "head") return;
          const row = (cell.section === "body" ? body[cell.row.index] : foot) as Cell[] | undefined;
          const raw = cell.cell.raw;
          if (isPayments(raw)) {
            // One line per payment, so the row is tall enough; the lines are drawn lined up below.
            cell.cell.text = raw.payments.map(() => " ");
            cell.cell.styles.fontSize = PAY_FONT;
            payLines.set(cell.cell, raw.payments);
            return;
          }
          if (cell.section === "foot" && cell.column.index === 0) return;
          const tone = toneOf(row, cell.column.index, cell.cell.text.join(" "));
          if (tone) {
            cell.cell.styles.textColor = TONE_RGB[tone];
            cell.cell.styles.fontStyle = "bold";
          }
        },
        didDrawCell: (cell) => {
          const lines = payLines.get(cell.cell);
          if (!lines) return;
          const x = cell.cell.x + cell.cell.padding("left");
          const lineHeight = PAY_FONT * 1.25;
          lines.forEach((line, i) => {
            const y = cell.cell.y + cell.cell.padding("top") + i * lineHeight;
            doc.setFontSize(PAY_FONT).setFont("helvetica", "normal").setTextColor(100);
            doc.text(line.nth, x, y, { baseline: "top" });
            doc.setFont("helvetica", "bold").setTextColor(...TONE_RGB.paid);
            doc.text(line.amount, x + PAY_LANES.amountRight, y, { baseline: "top", align: "right" });
            doc.setFont("helvetica", "normal").setTextColor(28, 25, 23);
            doc.text(line.date, x + PAY_LANES.date, y, { baseline: "top" });
            if (line.mode) doc.text(line.mode, x + PAY_LANES.mode, y, { baseline: "top" });
          });
          doc.setTextColor(0);
        },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
    },
    save(fileName: string) {
      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc
          .setPage(i)
          .setFontSize(8)
          .setTextColor(130)
          .text(`Page ${i} of ${pages}`, doc.internal.pageSize.getWidth() - margin, pageHeight - 20, { align: "right" });
      }
      doc.save(fileName);
      return doc;
    },
    doc,
  };
  return api;
}

const MODE_NAME = { day: "Daily", week: "Weekly", month: "Monthly", total: "Day 1 to today", custom: "Custom dates" } as const;

export async function buildPeriodReportPdf(report: PeriodReport, projectName: string, periodLabel: string) {
  // Landscape, so the material table can show the same columns as the Materials page.
  const pdf = await createDocument(`${MODE_NAME[report.mode]} report - ${projectName}`, periodLabel, "landscape");
  const t = report.totals;

  pdf.table(
    ["Summary", "Amount (Rs.)"],
    [
      ["Material purchases", money(t.materials)],
      ["Labour (workers & teams)", money(t.labour)],
      ["Transport & machinery", money(t.transport)],
      ["Total spent", money(t.spent)],
      ["Paid out", money(t.paid)],
      [`Owed to workers as of ${formatDate(report.duesAsOf)}`, money(t.due)],
      ["Unpaid bills (materials & transport)", money(t.billsDue)],
    ],
    1,
    undefined,
    { summary: true },
  );

  pdf.heading("Material purchases");
  if (report.materials.length === 0) pdf.note("No material purchases in this period.");
  else
    pdf.table(
      ["Date", "Material", "Unit", "Quantity", "Price per unit (Rs.)", "Payment mode", "Payment status", "Amount paid (Rs.)", "Total price (Rs.)", "Balance due (Rs.)"],
      report.materials.map((m) => [
        formatDate(m.date),
        m.material,
        m.unit,
        m.quantity === null ? "-" : num(m.quantity),
        m.unitPrice === null ? "-" : money(m.unitPrice),
        m.paymentMode || "-",
        status(m.status),
        m.paidAmount > 0 ? money(m.paidAmount) : "-",
        money(m.amount),
        m.balance > 0 ? money(m.balance) : m.status === "advance" && m.paidAmount > m.amount ? `${money(m.paidAmount - m.amount)} advance` : "-",
      ]),
      [3, 4, 7, 8, 9],
      ["Total", "", "", "", "", "", "", money(addMoney(report.materials.map((m) => m.paidAmount))), money(t.materials), money(addMoney(report.materials.map((m) => m.balance)))],
    );

  // Same columns as the Labour page list; "Due" is as of the end of the period.
  pdf.heading("Workers & teams");
  if (report.workers.length === 0) pdf.note("No workers or teams added in this period.");
  else
    pdf.table(
      ["Date", "Type", "Name", "Trade", "Daily wage (Rs.)", "Team amount (Rs.)", "Amount paid (Rs.)", "Payment mode", "Payment status", "Due (Rs.)"],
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
      [
        "Total",
        "",
        "",
        "",
        "",
        money(addMoney(report.workers.map((w) => (w.isTeam ? w.amount : 0)))),
        money(addMoney(report.workers.map((w) => w.amountPaid))),
        "",
        "",
        money(addMoney(report.workers.map((w) => Math.max(0, w.due)))),
      ],
    );

  pdf.heading("Labour cost (attendance & teams)");
  if (report.labour.length === 0) pdf.note("No attendance or team work in this period.");
  else
    pdf.table(
      ["Date", "Worker / team", "Details", "Amount (Rs.)"],
      report.labour.map((l) => [formatDate(l.date), l.name, l.detail, money(l.amount)]),
      3,
      ["Total", "", "", money(t.labour)],
    );

  pdf.heading("Transport & machinery");
  if (report.transport.length === 0) pdf.note("No vehicles hired in this period.");
  else
    // Same columns as the Transport page list.
    pdf.table(
      ["Date", "Vehicle", "Name of the transport", "Charged", "Hours", "Rate per hour (Rs.)", "Payment mode", "Payment status", "Amount paid (Rs.)", "Total (Rs.)", "Balance due (Rs.)"],
      report.transport.map((v) => [
        formatDate(v.date),
        v.vehicle,
        v.transportName || "-",
        v.hours !== null ? "Per hour" : "Full amount",
        v.hours !== null ? num(v.hours) : "-",
        v.ratePerHour !== null ? money(v.ratePerHour) : "-",
        v.paymentMode || "-",
        status(v.status),
        v.paidAmount > 0 ? money(v.paidAmount) : "-",
        money(v.amount),
        v.balance > 0 ? money(v.balance) : v.status === "advance" && v.paidAmount > v.amount ? `${money(v.paidAmount - v.amount)} advance` : "-",
      ]),
      [4, 5, 8, 9, 10],
      [
        "Total",
        "",
        "",
        "",
        num(report.transport.reduce((s, v) => s + (v.hours ?? 0), 0)),
        "",
        "",
        "",
        money(addMoney(report.transport.map((v) => v.paidAmount))),
        money(t.transport),
        money(addMoney(report.transport.map((v) => v.balance))),
      ],
    );

  pdf.heading("Payments made");
  if (report.payments.length === 0) pdf.note("Nothing paid in this period.");
  else
    pdf.table(
      ["Date", "Paid for", "Type", "Amount (Rs.)"],
      report.payments.map((p) => [formatDate(p.date), p.payee, p.kind, money(p.amount)]),
      3,
      ["Total", "", "", money(t.paid)],
      { tones: { 3: "paid" } },
    );

  pdf.heading(`Owed to workers as of ${formatDate(report.duesAsOf)}`);
  if (report.dues.length === 0) pdf.note("Nothing owed. All workers and teams are settled.");
  else
    pdf.table(
      ["Worker / team", "Type", "Last worked", "Earned (Rs.)", "Paid (Rs.)", "Due (Rs.)"],
      report.dues.map((d) => [d.name, d.kind, d.lastWorked ? formatDate(d.lastWorked) : "-", money(d.earned), money(d.paid), money(d.due)]),
      3,
      ["Total", "", "", "", "", money(t.due)],
      { tones: { 4: "paid", 5: "due" } },
    );

  return { pdf, fileName: `${slug(projectName)}-${report.mode === "total" ? "day-1-to-today" : report.mode}-report-${report.from}${report.to !== report.from ? `-to-${report.to}` : ""}.pdf` };
}

export async function downloadPeriodReportPdf(report: PeriodReport, projectName: string, periodLabel: string) {
  const { pdf, fileName } = await buildPeriodReportPdf(report, projectName, periodLabel);
  pdf.save(fileName);
}

/** One collection (materials, attendance, …) as a table PDF. */
export async function downloadTablePdf(options: {
  projectName: string;
  title: string;
  /** Only this period's entries: `label` goes under the title, `slug` into the file name. */
  period?: { label: string; slug: string };
  head: string[];
  rows: Cell[][];
  /** Right-aligned (numeric) columns. */
  rightColumns: number[];
  /** Totals row: a label in the first column and values for the given column indexes. */
  total?: { label: string; values: Record<number, string> };
}) {
  const wide = options.head.length > 6;
  const count = `${options.rows.length} ${options.rows.length === 1 ? "entry" : "entries"}`;
  const subtitle = options.period ? `${options.period.label} · ${count}` : count;
  const pdf = await createDocument(`${options.title} - ${options.projectName}`, subtitle, wide ? "landscape" : "portrait");
  if (options.rows.length === 0) pdf.note(options.period ? "Nothing recorded in this period." : "Nothing recorded yet.");
  else {
    const foot = options.total ? options.head.map((_, i) => (i === 0 ? options.total!.label : (options.total!.values[i] ?? ""))) : undefined;
    pdf.table(options.head, options.rows, options.rightColumns, foot);
  }
  pdf.save(`${slug(options.projectName)}-${slug(options.title)}${options.period ? `-${options.period.slug}` : ""}.pdf`);
}
