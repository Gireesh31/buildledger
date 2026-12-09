/**
 * Definitions for every project ledger. One definition drives the form, the table,
 * server-side validation and PDF export, so adding a field only happens here.
 */
import { readNumber } from "./spoken-number";

/** "radio" is a select shown as a row of choice buttons. */
export type FieldKind = "text" | "textarea" | "number" | "money" | "date" | "select" | "radio" | "ref" | "phone" | "payments";

export interface Option {
  value: string;
  label: string;
}

export interface FieldDef {
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: readonly Option[];
  /** For kind "ref": the collection the id points to. */
  ref?: CollectionName;
  placeholder?: string;
  /** Only shown (and stored) when another field has one of these values. */
  showIf?: { field: string; in: readonly string[] };
  /** Hide from the table to keep it readable; still in the form and PDF export. */
  hideInTable?: boolean;
  /** Titled panel the field appears in on the form (fields without one go in "Details"). */
  group?: string;
  /** Value a new entry starts with (otherwise required choices start on their first option). */
  defaultValue?: string;
  /** Extra detail for a choice, shown with it in lists and reports, e.g. "Other: Waterproofing chemical". */
  describes?: string;
  /**
   * Calculated, not entered: the product of two other fields (e.g. quantity × unit price), or, when either
   * of those isn't shown, the value of `fallback` (e.g. a full amount). Computed again on the server.
   */
  computed?: { product: readonly [string, string]; fallback?: string };
  /** Choices an admin has hidden: no longer offered, but older entries that use them still show their label. */
  retiredOptions?: readonly Option[];
  /** Added by an admin in the admin panel (not part of the built-in form). */
  custom?: boolean;
  /** When the entry is part paid: not typed in, but the total of its "payments" rows (set by the server). */
  fromPayments?: boolean;
  /** Needed only once money has changed hands: may be left empty on a Due entry with no payment yet. */
  optionalWhenDue?: boolean;
  /**
   * Worked out as the product of these two when both are filled in (e.g. quantity × price per unit), and then
   * shown but not typed; typed in otherwise (e.g. a bill's total when the price per unit isn't known).
   */
  filledBy?: readonly [string, string];
  /**
   * On the payment fields: a Due entry offers the payment row (amount, date, mode) from the start, the same as
   * Part paid, instead of a payment mode on its own. Bills do; a worker's wages are owed before anything is paid.
   */
  rowsWhenDue?: boolean;
}

export interface CollectionDef {
  name: CollectionName;
  label: string;
  singular: string;
  fields: readonly FieldDef[];
  /** Field used when another record refers to this one. */
  titleField: string;
  /** Default sort: newest first by this date field, otherwise by title. */
  dateField?: string;
}

const opts = (...values: [string, string][]): Option[] => values.map(([value, label]) => ({ value, label }));

export const materialCategories = opts(
  ["cement", "Cement"],
  ["steel", "Steel / TMT"],
  ["sand", "Sand"],
  ["aggregate", "Aggregate / jelly"],
  ["bricks", "Bricks / blocks"],
  ["wood", "Wood / plywood"],
  ["electrical", "Electrical"],
  ["plumbing", "Plumbing"],
  ["paint", "Paint"],
  ["tiles", "Tiles / granite"],
  ["other", "Other"],
);

/** The kinds within some materials, chosen after the material (e.g. Wood → Teak). */
export const materialSubCategories = {
  wood: opts(["teak", "Teak"], ["plywood", "Plywood"], ["sal", "Sal / hardwood"], ["pine", "Pine / softwood"], ["flush_door", "Flush door"], ["mdf", "MDF / laminate"], ["other", "Other"]),
  electrical: opts(["wires", "Wires & cables"], ["switches", "Switches & sockets"], ["conduit", "Conduit pipes"], ["mcb", "MCB / DB box"], ["lights", "Lights & fans"], ["other", "Other"]),
  plumbing: opts(["pvc", "PVC pipes"], ["cpvc", "CPVC pipes"], ["gi", "GI pipes"], ["fittings", "Fittings"], ["taps", "Taps & valves"], ["sanitary", "Sanitaryware"], ["tank", "Water tank"], ["other", "Other"]),
  paint: opts(["interior", "Interior emulsion"], ["exterior", "Exterior emulsion"], ["primer", "Primer"], ["putty", "Wall putty"], ["enamel", "Enamel"], ["waterproofing", "Waterproofing"], ["other", "Other"]),
  tiles: opts(["floor", "Floor tiles"], ["wall", "Wall tiles"], ["vitrified", "Vitrified tiles"], ["granite", "Granite"], ["marble", "Marble"], ["stone", "Kota / natural stone"], ["other", "Other"]),
} as const;

/** One optional "Sub-category" dropdown per material that has kinds, shown only once that material is chosen. */
const subCategoryFields = (Object.keys(materialSubCategories) as (keyof typeof materialSubCategories)[]).map(
  (category) =>
    ({
      name: `${category}Type`,
      label: "Sub-category",
      kind: "select",
      options: materialSubCategories[category],
      showIf: { field: "category", in: [category] },
      hideInTable: true,
      describes: "category",
    }) as const,
);

export const materialUnits = opts(
  ["bag", "Bag"],
  ["kg", "Kg"],
  ["ton", "Ton"],
  ["cft", "Cu ft"],
  ["brass", "Brass"],
  ["nos", "Nos"],
  ["sqft", "Sq ft"],
  ["rft", "Running ft"],
  ["litre", "Litre"],
  ["load", "Load"],
);

export const trades = opts(
  ["mason", "Mason"],
  ["helper", "Helper"],
  ["carpenter", "Carpenter"],
  ["bar-bender", "Bar bender"],
  ["electrician", "Electrician"],
  ["plumber", "Plumber"],
  ["painter", "Painter"],
  ["tile-worker", "Tile worker"],
  ["welder", "Welder"],
  ["supervisor", "Supervisor"],
  ["other", "Other"],
);

export const workerTypes = opts(["worker", "Worker"], ["team", "Team"]);

/** Older worker records have no type; they're individual workers. */
export const isTeam = (record: Record<string, unknown>) => record.workerType === "team";

export const paymentStatuses = opts(["advance", "Paid in advance"], ["paid", "Paid"], ["due", "Due"]);

/** Material and transport bills can also be part paid: some money given now, the rest still due. */
export const billPaymentStatuses = opts(["advance", "Paid in advance"], ["paid", "Paid"], ["partial", "Part paid"], ["due", "Due"]);

export const paymentModes = opts(["upi", "UPI"], ["cash", "Cash"], ["netbanking", "Net banking"], ["cheque", "Cheque"]);

/** How the money was given: same choice on the material, labour and transport forms. */
const paymentModeField = { name: "paymentMode", label: "Payment mode", kind: "radio", required: true, optionalWhenDue: true, rowsWhenDue: true, options: paymentModes, group: "Payment" } as const;

/** Same status field on the material, labour and transport forms. */
const paymentStatusField = {
  name: "paymentStatus",
  label: "Payment status",
  kind: "radio",
  required: true,
  options: paymentStatuses,
  defaultValue: "paid",
  group: "Payment",
} as const;

/** Payment status on bills, with "Part paid" and the amount paid so far. */
const billPaymentStatusField = { ...paymentStatusField, options: billPaymentStatuses } as const;
/** The total paid so far on a part-paid bill: the sum of its payments, worked out on the server. */
const paidAmountField = {
  name: "paidAmount",
  label: "Amount paid",
  kind: "money",
  showIf: { field: "paymentStatus", in: ["partial"] },
  fromPayments: true,
  group: "Payment",
} as const;
/**
 * Each part payment with its date. Editing a part-paid or due entry lists them and adds an empty row for the next one.
 * The first payment on a due entry makes it Part paid. Once the payments reach the total the entry becomes Paid and keeps this history.
 */
const paymentsField = {
  name: "payments",
  label: "Payments",
  kind: "payments",
  showIf: { field: "paymentStatus", in: ["partial", "paid", "due"] },
  group: "Payment",
  rowsWhenDue: true,
} as const;

export const vehicleTypes = opts(
  ["jcb", "JCB"],
  ["hitachi", "Hitachi / excavator"],
  ["crane", "Crane"],
  ["truck", "Truck / tipper"],
  ["tractor", "Tractor"],
  ["mixer", "Concrete mixer"],
  ["roller", "Road roller"],
  ["tanker", "Water tanker"],
  ["other", "Other"],
);

export const chargeTypes = opts(["hourly", "Per hour"], ["full", "Full amount"]);

export const collections = {
  transport: {
    name: "transport",
    label: "Transport",
    singular: "Vehicle",
    titleField: "vehicle",
    dateField: "date",
    fields: [
      { name: "date", label: "Date", kind: "date", required: true },
      { name: "vehicle", label: "Vehicle", kind: "select", required: true, options: vehicleTypes },
      {
        name: "otherVehicle",
        label: "Vehicle name",
        kind: "text",
        required: true,
        placeholder: "e.g. Boom pump",
        showIf: { field: "vehicle", in: ["other"] },
        hideInTable: true,
        describes: "vehicle",
      },
      { name: "transportName", label: "Name of the transport", kind: "text", placeholder: "Owner or company, e.g. Sri Ganesh Earthmovers" },
      { name: "chargeType", label: "Charged", kind: "radio", required: true, options: chargeTypes, group: "Charges" },
      { name: "hours", label: "Hours", kind: "number", required: true, showIf: { field: "chargeType", in: ["hourly"] }, group: "Charges" },
      { name: "ratePerHour", label: "Rate per hour", kind: "money", required: true, showIf: { field: "chargeType", in: ["hourly"] }, group: "Charges" },
      { name: "fullAmount", label: "Full amount", kind: "money", required: true, showIf: { field: "chargeType", in: ["full"] }, hideInTable: true, group: "Charges" },
      paymentModeField,
      billPaymentStatusField,
      paidAmountField,
      paymentsField,
      { name: "amount", label: "Total", kind: "money", computed: { product: ["hours", "ratePerHour"], fallback: "fullAmount" } },
    ],
  },
  materials: {
    name: "materials",
    label: "Materials",
    singular: "Material",
    titleField: "category",
    dateField: "date",
    fields: [
      { name: "date", label: "Date", kind: "date", required: true },
      { name: "category", label: "Material", kind: "select", required: true, options: materialCategories },
      {
        name: "otherName",
        label: "Material name",
        kind: "text",
        required: true,
        placeholder: "e.g. Waterproofing chemical",
        showIf: { field: "category", in: ["other"] },
        hideInTable: true,
        describes: "category",
      },
      ...subCategoryFields,
      { name: "unit", label: "Unit", kind: "select", options: materialUnits },
      { name: "quantity", label: "Quantity", kind: "number" },
      { name: "unitPrice", label: "Price per unit", kind: "money" },
      // Quantity × price per unit when the price is known; otherwise the bill's total, typed in.
      { name: "totalAmount", label: "Total amount", kind: "money", filledBy: ["quantity", "unitPrice"], hideInTable: true },
      paymentModeField,
      billPaymentStatusField,
      paidAmountField,
      paymentsField,
      { name: "amount", label: "Total price", kind: "money", computed: { product: ["quantity", "unitPrice"], fallback: "totalAmount" } },
    ],
  },
  workers: {
    name: "workers",
    label: "Workers & teams",
    singular: "Worker or team",
    titleField: "name",
    dateField: "date",
    fields: [
      { name: "date", label: "Date", kind: "date", required: true },
      { name: "workerType", label: "Type", kind: "select", required: true, options: workerTypes },
      { name: "name", label: "Name", kind: "text", required: true, placeholder: "e.g. Ramesh, or Ramesh mason team" },
      { name: "trade", label: "Trade", kind: "select", required: true, options: trades },
      // Workers are paid per day of attendance; teams for a fixed amount.
      { name: "dailyWage", label: "Daily wage", kind: "money", required: true, showIf: { field: "workerType", in: ["worker"] }, group: "Wages & payment" },
      { name: "amount", label: "Team amount", kind: "money", required: true, showIf: { field: "workerType", in: ["team"] }, group: "Wages & payment" },
      // What's already been paid to this worker or team.
      { name: "amountPaid", label: "Amount paid", kind: "money", group: "Wages & payment", fromPayments: true },
      { ...paymentsField, group: "Wages & payment", rowsWhenDue: false },
      { ...paymentModeField, group: "Wages & payment", rowsWhenDue: false },
      { ...billPaymentStatusField, group: "Wages & payment" },
    ],
  },
  attendance: {
    name: "attendance",
    label: "Attendance",
    singular: "Attendance",
    titleField: "date",
    dateField: "date",
    fields: [
      { name: "date", label: "Date", kind: "date", required: true },
      { name: "workerId", label: "Worker", kind: "ref", ref: "workers", required: true },
      {
        name: "status",
        label: "Status",
        kind: "select",
        required: true,
        options: opts(["present", "Present"], ["half", "Half day"], ["absent", "Absent"]),
      },
    ],
  },
  dailyLogs: {
    name: "dailyLogs",
    label: "Daily log",
    singular: "Daily log entry",
    titleField: "workDone",
    dateField: "date",
    fields: [
      { name: "date", label: "Date", kind: "date", required: true },
      {
        name: "weather",
        label: "Weather",
        kind: "select",
        options: opts(["sunny", "Sunny"], ["cloudy", "Cloudy"], ["rainy", "Rainy"], ["hot", "Very hot"]),
      },
      { name: "workDone", label: "Work done", kind: "textarea", required: true, placeholder: "e.g. First floor slab shuttering completed" },
      { name: "issues", label: "Issues / delays", kind: "textarea" },
      { name: "visitors", label: "Visitors", kind: "text", hideInTable: true },
    ],
  },
} as const;

export type CollectionName = keyof typeof collections;

export function isCollectionName(value: unknown): value is CollectionName {
  return typeof value === "string" && Object.hasOwn(collections, value);
}

/**
 * Admin changes to the forms, edited in the admin panel and stored in the database.
 * Built-in choices can be renamed or hidden (never removed, older entries use them); new choices
 * and extra fields can be added. Applied with `setFormConfig` on the server, the website and the app.
 */
export interface ChoiceOverride {
  /** New labels for built-in choices, by value. */
  labels?: Record<string, string>;
  /** Built-in or added choices that are no longer offered. */
  hidden?: string[];
  /** Choices added by an admin. */
  added?: Option[];
}

export type CustomFieldKind = "text" | "textarea" | "number" | "money" | "date" | "select";

export interface CustomField {
  /** Stored key in the entry, always starting with "custom_". */
  name: string;
  label: string;
  kind: CustomFieldKind;
  required?: boolean;
  options?: Option[];
  /** Removed from the form; values already saved stay in the data. */
  archived?: boolean;
}

export type FormConfig = Partial<Record<CollectionName, { choices?: Record<string, ChoiceOverride>; customFields?: CustomField[] }>>;

/** Which choice lists admins may edit, and the values the app relies on (they can be renamed, not hidden). */
export const editableChoiceFields: { collection: CollectionName; field: string; locked: readonly string[] }[] = [
  { collection: "materials", field: "category", locked: ["other"] },
  { collection: "materials", field: "unit", locked: [] },
  { collection: "workers", field: "trade", locked: ["other"] },
  { collection: "transport", field: "vehicle", locked: ["other"] },
  { collection: "dailyLogs", field: "weather", locked: [] },
];

/** Forms that admins can add their own fields to. */
export const customFieldCollections: CollectionName[] = ["materials", "workers", "transport", "dailyLogs"];

let formConfig: FormConfig = {};
let formConfigKey = "{}";
const merged = new Map<CollectionName, CollectionDef>();

/** Installs the admin's form changes (idempotent; cheap when nothing changed). */
export function setFormConfig(config: FormConfig | undefined) {
  const key = JSON.stringify(config ?? {});
  if (key === formConfigKey) return;
  formConfig = config ?? {};
  formConfigKey = key;
  merged.clear();
}

/** The built-in form definition, without admin changes (for the admin panel). */
export function getBaseCollection(name: CollectionName): CollectionDef {
  return collections[name] as unknown as CollectionDef;
}

function applyChoices(options: readonly Option[], override: ChoiceOverride | undefined, locked: readonly string[]) {
  if (!override) return { options, retired: [] as Option[] };
  const hidden = new Set((override.hidden ?? []).filter((v) => !locked.includes(v)));
  const all = options.map((o) => ({ value: o.value, label: override.labels?.[o.value]?.trim() || o.label }));
  // Added choices go before "Other", which stays last.
  const otherAt = all.findIndex((o) => o.value === "other");
  all.splice(otherAt === -1 ? all.length : otherAt, 0, ...(override.added ?? []).filter((o) => !all.some((x) => x.value === o.value)));
  return { options: all.filter((o) => !hidden.has(o.value)), retired: all.filter((o) => hidden.has(o.value)) };
}

/** A form definition with the admin's changes applied. */
export function getCollection(name: CollectionName): CollectionDef {
  const cached = merged.get(name);
  if (cached) return cached;
  const base = getBaseCollection(name);
  const config = formConfig[name];
  if (!config) {
    merged.set(name, base);
    return base;
  }
  const fields: FieldDef[] = base.fields.map((field) => {
    const editable = editableChoiceFields.find((e) => e.collection === name && e.field === field.name);
    const override = config.choices?.[field.name];
    if (!editable || !override || !field.options) return field;
    const { options, retired } = applyChoices(field.options, override, editable.locked);
    return { ...field, options, retiredOptions: retired };
  });
  for (const custom of config.customFields ?? []) {
    if (custom.archived || !custom.name.startsWith("custom_") || fields.some((f) => f.name === custom.name)) continue;
    fields.push({
      name: custom.name,
      label: custom.label,
      kind: custom.kind,
      ...(custom.required && { required: true }),
      ...(custom.kind === "select" && { options: custom.options ?? [] }),
      group: "More details",
      hideInTable: true,
      custom: true,
    });
  }
  const def = { ...base, fields };
  merged.set(name, def);
  return def;
}

export function optionLabel(field: FieldDef, value: unknown): string {
  return (
    field.options?.find((option) => option.value === value)?.label ??
    field.retiredOptions?.find((option) => option.value === value)?.label ??
    String(value ?? "")
  );
}

/** Every choice of a field the user can see now, plus hidden ones older entries may still use. */
export const allChoices = (collection: CollectionName, field: string): Option[] => {
  const f = getCollection(collection).fields.find((x) => x.name === field);
  return [...(f?.options ?? []), ...(f?.retiredOptions ?? [])];
};

export function isFieldVisible(field: FieldDef, values: Record<string, unknown>): boolean {
  return !field.showIf || field.showIf.in.includes(String(values[field.showIf.field] ?? ""));
}

/**
 * Shown as a box on the form: visible, not calculated, and not a total that comes from the payment rows.
 * `editing`: the form is open on a saved entry, so a Due one offers a row to enter a payment.
 */
export function isFieldInForm(field: FieldDef, values: Record<string, unknown>, editing = false): boolean {
  if (field.computed || !isFieldVisible(field, values)) return false;
  const open = values.paymentStatus === "partial" || values.paymentStatus === "due";
  if (field.kind === "payments") return paymentRowsShown(values, editing || field.rowsWhenDue === true);
  // Each payment row has its own payment mode, so the entry's one isn't asked for while paying in parts.
  if (field.optionalWhenDue && open && paymentRowsShown(values, editing || field.rowsWhenDue === true)) return false;
  return !(field.fromPayments && open);
}

/** The payment rows are on the form: part paid, a Due entry being edited or with a payment typed, or Paid in parts. */
function paymentRowsShown(values: Record<string, unknown>, editing: boolean): boolean {
  if (values.paymentStatus === "partial") return true;
  if (values.paymentStatus === "due") return editing || hasPayment(values.payments);
  return values.paymentStatus === "paid" && readPayments(values.payments).length > 0;
}

const filled = (value: unknown) => value !== undefined && value !== null && String(value).trim() !== "";
const bothFilled = (names: readonly [string, string], values: Record<string, unknown>) => filled(values[names[0]]) && filled(values[names[1]]);

/** A box worked out from two others (quantity × price per unit) right now: shown on the form, not typed. */
export const isFilledIn = (field: FieldDef, values: Record<string, unknown>) => Boolean(field.filledBy && bothFilled(field.filledBy, values));

/**
 * Whether the form needs a value here: the payment mode isn't needed on a Due entry until a payment is entered,
 * and a total amount is needed only when there's no price per unit to work it out from.
 */
export function isFieldRequired(field: FieldDef, values: Record<string, unknown>): boolean {
  if (field.optionalWhenDue && values.paymentStatus === "due" && !hasPayment(values.payments)) return false;
  if (field.filledBy) return !bothFilled(field.filledBy, values);
  return field.required === true;
}

/** The payment mode choices (UPI, Cash, …), including ones an admin hid that older payments may still use. */
export const paymentModeChoices = (): Option[] => allChoices("materials", "paymentMode");
export const paymentModeLabel = (value: string | undefined) => (value ? (paymentModeChoices().find((o) => o.value === value)?.label ?? value) : "");

/** An amount has been typed in one of the payment rows (a list or its JSON text), valid or not. */
export function hasPayment(raw: unknown): boolean {
  return readPaymentRows(typeof raw === "string" ? raw : JSON.stringify(raw ?? [])).some((row) => row.amount.trim() !== "");
}

/**
 * One box on the form changed. Choosing Due clears the payment mode while nothing is paid, so an entry isn't
 * saved as "UPI" when no money was given.
 */
export function withFormChange(values: Record<string, string>, name: string, value: string): Record<string, string> {
  const next = { ...values, [name]: value };
  if (name === "paymentStatus" && value === "due" && values.paymentStatus !== "due" && !hasPayment(values.payments)) next.paymentMode = "";
  return next;
}

/** One part payment: how much, on which day ("YYYY-MM-DD"), and how it was paid (UPI, cash, …) when known. */
export interface Payment {
  amount: number;
  date: string;
  mode?: string;
}

/** The saved payments of an entry (stored as JSON text), or [] for none or anything unreadable. */
export function readPayments(raw: unknown): Payment[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((p) => {
    const amount = Number((p as Payment)?.amount);
    const date = String((p as Payment)?.date ?? "");
    const mode = (p as Payment)?.mode;
    return Number.isFinite(amount) && amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [{ amount, date, ...(typeof mode === "string" && mode && { mode }) }] : [];
  });
}

export const paymentsTotal = (payments: readonly Payment[]) => payments.reduce((sum, p) => sum + p.amount, 0);

/**
 * The payments an entry already has: its saved ones, or for an entry saved before payments had dates, its one
 * "amount paid" (dated with the entry). Payments saved before each had its own mode take the entry's mode.
 */
export function startingPayments(record: Record<string, unknown> | undefined): Payment[] {
  if (!record) return [];
  const entryMode = typeof record.paymentMode === "string" && record.paymentMode ? record.paymentMode : undefined;
  const withMode = (p: Payment): Payment => (p.mode || !entryMode ? p : { ...p, mode: entryMode });
  const saved = readPayments(record.payments);
  if (saved.length) return saved.map(withMode);
  const paid = Number(record.paidAmount ?? record.amountPaid) || 0;
  const date = String(record.date ?? "");
  return paid > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [withMode({ amount: paid, date })] : [];
}

/**
 * A payment row as on the form (text boxes, so the values are strings). `locked`: saved before, so it's shown
 * but can't be changed; only new payments are typed.
 */
export interface PaymentRow {
  amount: string;
  date: string;
  mode: string;
  locked?: boolean;
}

/**
 * The form's payment rows, as JSON text: the payments saved so far (locked), then one empty row dated today for
 * the next payment, with its own amount, date and payment mode.
 */
export function paymentRowsFor(record: Record<string, unknown> | undefined, today: string): string {
  const rows: PaymentRow[] = startingPayments(record).map((p) => ({ amount: String(p.amount), date: p.date, mode: p.mode ?? "", locked: true }));
  rows.push(blankPaymentRow(today));
  return JSON.stringify(rows);
}

export const blankPaymentRow = (today: string): PaymentRow => ({ amount: "", date: today, mode: "" });

/** The rows in a form value written by paymentRowsFor (or [] when it isn't one). */
export function readPaymentRows(value: string | undefined): PaymentRow[] {
  try {
    const list = JSON.parse(value ?? "[]");
    return Array.isArray(list)
      ? list.map((r) => ({ amount: String(r?.amount ?? ""), date: String(r?.date ?? ""), mode: String(r?.mode ?? ""), ...(r?.locked === true && { locked: true }) }))
      : [];
  } catch {
    return [];
  }
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/**
 * Each payment on its own line, for saved entries and PDFs: "1st payment: ₹5,000 on 6 Dec 2026 by UPI", then
 * "2nd payment: ₹4,000 on 7 Dec 2026 by Cash". Money and dates are formatted by the caller. `entryMode` is the
 * mode for payments saved before each one had its own.
 */
export function paymentsText(raw: unknown, money: (n: number) => string, day: (iso: string) => string, entryMode?: unknown): string {
  return readPayments(raw)
    .map((p, i) => {
      const mode = paymentModeLabel(p.mode ?? (typeof entryMode === "string" ? entryMode : undefined));
      return `${ordinal(i + 1)} payment: ${money(p.amount)} on ${day(p.date)}${mode ? ` by ${mode}` : ""}`;
    })
    .join("\n");
}

/** A choice's label plus any detail field that describes it, e.g. "Other: Waterproofing chemical". */
export function choiceLabel(def: CollectionDef, field: FieldDef, record: Record<string, unknown>): string {
  const label = optionLabel(field, record[field.name]);
  const detail = def.fields.find((f) => f.describes === field.name && isFieldVisible(f, record) && record[f.name]);
  if (!detail) return label;
  // A dropdown's label (Wood / plywood: Teak), or the typed name (Other: Waterproofing chemical).
  return `${label}: ${detail.kind === "select" ? optionLabel(detail, record[detail.name]) : String(record[detail.name])}`;
}

/** Value of a calculated field from the visible inputs: product (hours × rate) or the fallback (full amount). */
export function computeField(def: CollectionDef, field: FieldDef, values: Record<string, unknown>): number {
  if (!field.computed) return 0;
  const shown = (name: string) => {
    const f = def.fields.find((x) => x.name === name);
    return f ? isFieldVisible(f, values) : true;
  };
  const [a, b] = field.computed.product;
  // readNumber, so totals already work while a dictated "five hundred" is still in the box.
  const num = (name: string) => readNumber(values[name] as string | number | undefined) ?? 0;
  // The fallback (a typed total) counts when the two can't give one: hidden, or one of them left empty.
  const usable = (name: string) => shown(name) && (!field.computed!.fallback || filled(values[name]));
  const value =
    usable(a) && usable(b)
      ? num(a) * num(b)
      : field.computed.fallback && shown(field.computed.fallback)
        ? num(field.computed.fallback)
        : 0;
  return Math.round(value * 100) / 100;
}
