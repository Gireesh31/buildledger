/**
 * Downloads one project list (materials, attendance, transport, …) as a PDF table, in the browser:
 * ids resolved to names, choices to their labels, amounts in rupees, with totals where they make sense.
 */
import { choiceLabel, getCollection, isFieldVisible, readPayments, type CollectionName, type FieldDef } from "@/lib/collections";
import { formatDate } from "@/lib/format";
import { addMoney, balanceDue, billAdvance, billPaid } from "@/lib/ledger";
import { ordinal } from "@/lib/pdf-tones";
import type { LedgerRecord } from "@/lib/types";

const fetchRecords = async (projectId: string, collection: CollectionName): Promise<LedgerRecord[]> => {
  const response = await fetch(`/api/projects/${projectId}/records/${collection}`);
  if (!response.ok) throw new Error("load failed");
  return response.json();
};

/** `period`: only entries dated from `from` to `to` (inclusive, "YYYY-MM-DD"); `label` names it on the PDF. */
export async function downloadCollectionPdf(
  projectId: string,
  projectName: string,
  collection: CollectionName,
  title: string,
  period?: { from: string; to: string; label: string },
) {
  const [{ downloadTablePdf, money }, all] = await Promise.all([import("@/lib/pdf"), fetchRecords(projectId, collection)]);
  const def = getCollection(collection);
  const dateOf = (r: LedgerRecord) => String(r[def.dateField ?? ""] ?? r.createdAt.slice(0, 10));
  const records = period ? all.filter((r) => dateOf(r) >= period.from && dateOf(r) <= period.to) : all;

  // Names for referenced records (e.g. workers in attendance).
  const refNames = new Map<string, string>();
  for (const ref of new Set(def.fields.flatMap((f) => (f.ref ? [f.ref] : [])))) {
    const titleField = getCollection(ref).titleField;
    for (const r of await fetchRecords(projectId, ref)) refNames.set(r.id, String(r[titleField] ?? ""));
  }

  const show = (field: FieldDef, record: LedgerRecord): string | { payments: { nth: string; amount: string; date: string; mode: string }[] } => {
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

  // Detail fields (like "Material name" for Other) are shown inside the choice they describe.
  const fields = def.fields.filter((f) => !f.describes);
  // Bills that can be part paid also get the balance still owed.
  const hasBalance = def.fields.some((f) => f.name === "paidAmount");
  // Money columns carry "(Rs.)" in the heading, so the cells line up as plain amounts.
  const head = [...fields.map((f) => (f.kind === "money" ? `${f.label} (Rs.)` : f.label)), ...(hasBalance ? ["Balance due (Rs.)"] : [])];
  const sorted = def.dateField ? [...records].sort((a, b) => String(a[def.dateField!]).localeCompare(String(b[def.dateField!]))) : records;
  const rows = sorted.map((r) => {
    const balance = balanceDue(r);
    const advance = billAdvance(r);
    return [...fields.map((f) => show(f, r)), ...(hasBalance ? [balance > 0 ? money(balance) : advance > 0 ? `${money(advance)} advance` : "-"] : [])];
  });
  const rightColumns = [
    ...fields.flatMap((f, i) => (f.kind === "money" || f.kind === "number" ? [i] : [])),
    ...(hasBalance ? [fields.length] : []),
  ];

  // Totals for the total amount, the amount paid on part-paid bills, and the balance due.
  const sum = (pick: (r: LedgerRecord) => number) => money(addMoney(records.map(pick)));
  const totals: Record<number, string> = {};
  const amountIndex = fields.findIndex((f) => f.name === "amount" && !f.showIf);
  if (amountIndex >= 0) totals[amountIndex] = sum((r) => (typeof r.amount === "number" ? r.amount : 0));
  const paidIndex = fields.findIndex((f) => f.name === "paidAmount");
  if (paidIndex >= 0) totals[paidIndex] = sum(billPaid);
  if (hasBalance) totals[fields.length] = sum((r) => balanceDue(r));

  await downloadTablePdf({
    projectName,
    title,
    period: period && { label: period.label, slug: period.from === period.to ? period.from : `${period.from}-to-${period.to}` },
    head,
    rows,
    rightColumns,
    total: Object.keys(totals).length > 0 ? { label: "Total", values: totals } : undefined,
  });
}
