import { isFieldInForm, isFieldRequired, isFilledIn, paymentModeChoices, readPaymentRows, type CollectionDef, type FieldDef } from "@/lib/collections";
import { readNumber } from "@/lib/spoken-number";

/** What's wrong on a form, and which box it belongs to, so the message can be shown right there. */
export interface FieldProblem {
  field: string;
  message: string;
}

const empty = (value: unknown) => value === undefined || value === null || String(value).trim() === "";
const amountOk = (value: unknown) => {
  const n = typeof value === "number" || typeof value === "string" ? readNumber(value) : null;
  return n !== null && Number.isFinite(n) && n >= 0 && n < 1e12;
};
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/**
 * The first box on the form that's missing or wrong, checked before saving (the server checks the same again):
 * a required box left empty, an amount that isn't a number, or a payment without its amount, date or mode.
 */
export function formProblem(def: CollectionDef, values: Record<string, string>, editing: boolean): FieldProblem | null {
  for (const field of def.fields) {
    if (!isFieldInForm(field, values, editing) || isFilledIn(field, values)) continue;
    const value = values[field.name];
    if (field.kind === "payments") {
      const problem = paymentsProblem(field, value, values.paymentStatus);
      if (problem) return problem;
      continue;
    }
    if (empty(value)) {
      if (!isFieldRequired(field, values)) continue;
      if (field.filledBy) return { field: field.name, message: "Enter the total amount, or the quantity and price per unit." };
      const choose = field.kind === "select" || field.kind === "radio" || field.kind === "ref";
      return { field: field.name, message: choose ? `Choose the ${field.label.toLowerCase()}.` : `${field.label} is required.` };
    }
    if ((field.kind === "money" || field.kind === "number") && !amountOk(value)) {
      return { field: field.name, message: `Enter a correct ${field.label.toLowerCase()} (numbers only).` };
    }
    if (field.kind === "phone" && !/^[+\d][\d\s-]{5,19}$/.test(String(value).trim())) {
      return { field: field.name, message: "Enter a correct phone number." };
    }
  }
  return null;
}

function paymentsProblem(field: FieldDef, value: string | undefined, status: string | undefined): FieldProblem | null {
  const modes = new Set(paymentModeChoices().map((o) => o.value));
  const rows = readPaymentRows(value).filter((r) => !empty(r.amount));
  for (const [i, row] of rows.entries()) {
    const nth = ordinal(i + 1);
    if (!amountOk(row.amount) || (readNumber(row.amount) ?? 0) <= 0) return { field: field.name, message: `Enter a correct amount for the ${nth} payment.` };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return { field: field.name, message: `Enter the date of the ${nth} payment.` };
    if (!modes.has(row.mode)) return { field: field.name, message: `Choose how the ${nth} payment was paid (UPI, cash, …).` };
  }
  if (status === "partial" && rows.length === 0) return { field: field.name, message: "Enter the amount paid." };
  return null;
}

/**
 * The box a message from the server is about, found by the box's name in it ("Quantity is required."), so a
 * problem only the server catches is shown at that box too. Payment messages go to the payments.
 */
export function fieldForMessage(def: CollectionDef, values: Record<string, string>, editing: boolean, message: string): string | null {
  const text = message.toLowerCase();
  const shown = def.fields.filter((f) => isFieldInForm(f, values, editing));
  const named = shown.filter((f) => text.includes(f.label.toLowerCase())).sort((a, b) => b.label.length - a.label.length)[0];
  if (named) return named.name;
  if (/payment|amount paid|paid/.test(text)) return shown.find((f) => f.kind === "payments")?.name ?? null;
  if (/total amount|price per unit/.test(text)) return shown.find((f) => f.filledBy)?.name ?? null;
  return null;
}
