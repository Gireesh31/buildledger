import { computeField, getCollection, hasPayment, isFieldInForm, isFieldRequired, isFilledIn, isTeam, paymentModeChoices, paymentsTotal, startingPayments, type CollectionName, type FieldDef, type Payment } from "@/lib/collections";
import { formatINR } from "@/lib/format";
import type { InviteRole, Project, ProjectStatus, ProjectType } from "@/lib/types";
import { readNumber } from "@/lib/spoken-number";

export function parseName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length > 0 && name.length <= 100 ? name : null;
}

export function parseDescription(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const description = value.trim();
  return description.length <= 500 ? description : null;
}

export const PASSWORD_MIN_LENGTH = 8;

export function parseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function parsePassword(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.length >= PASSWORD_MIN_LENGTH && value.length <= 200 ? value : null;
}

export function parseInviteRole(value: unknown): InviteRole | null {
  return value === "editor" || value === "viewer" ? value : null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: string) {
  return DATE_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function parseAmount(value: unknown): number | null {
  // Also reads dictated numbers ("five hundred", "2 lakh", "450 rupees") from phone keyboards.
  const num = typeof value === "number" || typeof value === "string" ? readNumber(value) : null;
  return num !== null && Number.isFinite(num) && num >= 0 && num < 1e12 ? Math.round(num * 100) / 100 : null;
}

export const projectStatuses: { value: ProjectStatus; label: string }[] = [
  { value: "planning", label: "Planning" },
  { value: "active", label: "In progress" },
  { value: "on-hold", label: "On hold" },
  { value: "completed", label: "Completed" },
];

export const projectTypes: { value: ProjectType; label: string }[] = [
  { value: "residential", label: "Residential house" },
  { value: "commercial", label: "Commercial building" },
  { value: "renovation", label: "Renovation" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "other", label: "Other" },
];

export type ProjectFields = Partial<Omit<Project, "id" | "ownerId" | "createdAt" | "updatedAt">>;

/**
 * Parses the editable project fields present in `body`. With `requireName`, the name must be present.
 * Empty strings clear optional fields.
 */
export function parseProjectFields(
  body: Record<string, unknown>,
  { requireName }: { requireName: boolean },
): { ok: true; fields: ProjectFields } | { ok: false; error: string } {
  const fields: ProjectFields = {};
  const has = (key: string) => key in body && body[key] !== undefined;
  const isEmpty = (key: string) => body[key] === "" || body[key] === null;

  if (requireName || has("name")) {
    const name = parseName(body.name);
    if (!name) return { ok: false, error: "Project name is required (1-100 characters)." };
    fields.name = name;
  }
  if (has("description")) {
    const description = parseDescription(body.description);
    if (description === null) return { ok: false, error: "Description must be 500 characters or fewer." };
    fields.description = description;
  }
  if (has("location")) {
    const location = typeof body.location === "string" ? body.location.trim() : "";
    if (location.length > 200) return { ok: false, error: "Location must be 200 characters or fewer." };
    fields.location = location;
  }
  if (has("projectType") && !isEmpty("projectType")) {
    const type = projectTypes.find((t) => t.value === body.projectType);
    if (!type) return { ok: false, error: "Invalid project type." };
    fields.projectType = type.value;
  }
  if (has("status")) {
    const status = projectStatuses.find((s) => s.value === body.status);
    if (!status) return { ok: false, error: "Invalid status." };
    fields.status = status.value;
  }
  for (const key of ["budget", "areaSqft"] as const) {
    if (!has(key)) continue;
    if (isEmpty(key)) {
      fields[key] = undefined;
      continue;
    }
    const value = parseAmount(body[key]);
    if (value === null) return { ok: false, error: `${key === "budget" ? "Budget" : "Area"} must be a positive number.` };
    fields[key] = value;
  }
  for (const key of ["startDate", "endDate"] as const) {
    if (!has(key)) continue;
    if (isEmpty(key)) {
      fields[key] = undefined;
      continue;
    }
    const value = body[key];
    if (typeof value !== "string" || !isValidDate(value)) return { ok: false, error: "Invalid date." };
    fields[key] = value;
  }
  if (fields.startDate && fields.endDate && fields.endDate < fields.startDate) {
    return { ok: false, error: "End date must be after the start date." };
  }
  return { ok: true, fields };
}

type RecordValues = Record<string, string | number>;

/**
 * Validates a ledger record against its collection definition. `refExists` checks that
 * referenced ids (e.g. a worker) belong to the same project.
 */
export async function parseRecord(
  collection: CollectionName,
  body: unknown,
  refExists: (collection: CollectionName, id: string) => Promise<boolean>,
  /** The entry as saved, when it's being edited: its earlier payments can't be changed. */
  saved?: Record<string, unknown>,
): Promise<{ ok: true; values: RecordValues } | { ok: false; error: string }> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Invalid JSON body." };
  const input = { ...(body as Record<string, unknown>) };
  const values: RecordValues = {};

  const fields = getCollection(collection).fields;
  // Older versions of the app send a worker's "Amount paid" on a Due entry as one number: keep it as a payment.
  const paidNow = input.paymentStatus === "due" && fields.some((f) => f.name === "amountPaid") ? (parseAmount(input.amountPaid) ?? 0) : 0;
  if (paidNow > 0 && !hasPayment(input.payments)) input.payments = [{ amount: paidNow, date: input.date }];
  for (const field of fields) {
    if (!isFieldInForm(field, input)) continue;
    // Worked out from quantity × price per unit, so not stored (the total is computed below).
    if (isFilledIn(field, input)) continue;
    const raw = input[field.name];
    const empty = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");
    if (empty) {
      if (field.filledBy && isFieldRequired(field, input)) return { ok: false, error: "Enter the total amount, or the quantity and price per unit." };
      if (isFieldRequired(field, input)) return { ok: false, error: `${field.label} is required.` };
      continue;
    }
    if (field.kind === "payments") {
      const rows = parsePaymentRows(raw, startingPayments(saved), input.paymentMode);
      if (typeof rows === "object") return rows;
      // Payment rows with nothing filled in: no payments (part paid then asks for the amount below).
      if (rows) values[field.name] = rows;
      continue;
    }
    const result = await parseFieldValue(field, raw, refExists);
    if (result === null) return { ok: false, error: `Invalid ${field.label.toLowerCase()}.` };
    values[field.name] = result;
  }

  // Calculated fields are never taken from the client.
  for (const field of fields) {
    if (!field.computed) continue;
    values[field.name] = computeField(getCollection(collection), field, values);
  }

  // With payment rows, the entry's payment mode is the latest payment's.
  if (typeof values.payments === "string") {
    const latest = (JSON.parse(values.payments) as Payment[]).at(-1)?.mode;
    if (latest && values.paymentMode === undefined) values.paymentMode = latest;
  }

  // The first payment on a Due entry makes it part paid (or Paid, below, when it covers everything).
  if (values.paymentStatus === "due" && typeof values.payments === "string") values.paymentStatus = "partial";

  // Part paid: the amount paid is the total of the dated payment rows (bills keep it in paidAmount,
  // workers and teams in amountPaid), so reports and dues keep working from that one number.
  if (values.paymentStatus === "partial") {
    const total = fields.find((f) => f.fromPayments);
    if (total && typeof values.payments === "string") values[total.name] = paymentsTotal(JSON.parse(values.payments) as Payment[]);
  }

  // "Paid" with a smaller amount typed in would show as Paid in one place and as money owed in another.
  if (collection === "workers" && isTeam(values) && values.paymentStatus === "paid") {
    const [paid, total] = [Number(values.amountPaid) || 0, Number(values.amount) || 0];
    if (paid > 0 && paid < total) return { ok: false, error: `Only ${formatINR(paid)} of ${formatINR(total)} is paid. Choose “Part paid”, or enter the full amount.` };
  }

  // Part paid: something was paid. When the payments reach the total (the last one paid the rest), the entry
  // becomes Paid and keeps its payment history; more than the total is a mistake.
  // A worker's total depends on attendance, so it's only checked for teams.
  if (values.paymentStatus === "partial") {
    const paidField = fields.find((f) => f.fromPayments);
    const paid = Number(values.paidAmount ?? values.amountPaid) || 0;
    if (paid <= 0) return { ok: false, error: "Enter the amount paid." };
    if (typeof values.amount === "number") {
      const total = Math.round(values.amount * 100) / 100;
      const paidRounded = Math.round(paid * 100) / 100;
      if (paidRounded > total) {
        return { ok: false, error: `The payments add up to ${formatINR(paidRounded)}, more than the total of ${formatINR(total)}.` };
      }
      if (paidRounded === total) {
        values.paymentStatus = "paid";
        // A paid bill has no "amount paid" of its own (workers keep theirs: it's shown for every status).
        if (paidField?.name === "paidAmount") delete values.paidAmount;
      }
    }
  }
  return { ok: true, values };
}

/**
 * Part payments from the form: a list (or its JSON text) of { amount, date, mode }. Rows with no amount are
 * dropped (the form's new row starts with today's date). The payments already saved (`earlier`) must come first
 * and unchanged: once saved, a payment stays as it was. Each new one needs an amount, a date and how it was paid
 * (older apps send that once for the whole entry: `entryMode`). Stored as JSON text, at most 100 rows.
 */
function parsePaymentRows(raw: unknown, earlier: Payment[], entryMode: unknown): string | { ok: false; error: string } {
  const invalid = (error: string) => ({ ok: false as const, error });
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return invalid("Enter an amount and a date for each payment.");
    }
  }
  if (!Array.isArray(list) || list.length > 100) return invalid("Enter an amount and a date for each payment.");
  const modes = new Set(paymentModeChoices().map((o) => o.value));
  const rows: Payment[] = [];
  for (const item of list) {
    if (typeof item !== "object" || item === null) return invalid("Enter an amount and a date for each payment.");
    const { amount: rawAmount, date, mode } = item as Record<string, unknown>;
    if (rawAmount === undefined || rawAmount === null || String(rawAmount).trim() === "") continue;
    const amount = parseAmount(rawAmount);
    if (amount === null || amount <= 0 || typeof date !== "string" || !isValidDate(date)) return invalid("Enter an amount and a date for each payment.");
    const before = earlier[rows.length];
    if (before) {
      // An earlier payment: it must be the same as when it was saved (its mode included, when it had one).
      if (amount !== before.amount || date !== before.date || (before.mode && mode && mode !== before.mode)) {
        return invalid("Payments already saved can't be changed. Only a new payment can be added.");
      }
      rows.push(before.mode ? before : { amount, date, ...(typeof mode === "string" && modes.has(mode) && { mode }) });
      continue;
    }
    const how = typeof mode === "string" && mode ? mode : typeof entryMode === "string" ? entryMode : "";
    if (!modes.has(how)) return invalid(`Choose how the ${ordinalOf(rows.length + 1)} payment was paid (UPI, cash, …).`);
    rows.push({ amount, date, mode: how });
  }
  if (rows.length < earlier.length) return invalid("Payments already saved can't be removed.");
  return rows.length === 0 ? "" : JSON.stringify(rows);
}

const ordinalOf = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

async function parseFieldValue(
  field: FieldDef,
  raw: unknown,
  refExists: (collection: CollectionName, id: string) => Promise<boolean>,
): Promise<string | number | null> {
  switch (field.kind) {
    case "number":
    case "money":
      return parseAmount(raw);
    case "date":
      return typeof raw === "string" && isValidDate(raw) ? raw : null;
    case "select":
    case "radio":
      // Hidden (retired) choices stay valid so older entries can still be edited and saved.
      return typeof raw === "string" && [...(field.options ?? []), ...(field.retiredOptions ?? [])].some((o) => o.value === raw) ? raw : null;
    case "ref":
      return typeof raw === "string" && field.ref && (await refExists(field.ref, raw)) ? raw : null;
    case "phone":
      return typeof raw === "string" && /^[+\d][\d\s-]{5,19}$/.test(raw.trim()) ? raw.trim() : null;
    case "textarea":
      return typeof raw === "string" && raw.length <= 2000 ? raw.trim() : null;
    default:
      return typeof raw === "string" && raw.length <= 200 ? raw.trim() : null;
  }
}
