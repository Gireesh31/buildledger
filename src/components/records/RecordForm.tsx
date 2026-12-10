"use client";

import { Banknote, CalendarClock, CircleAlert, CircleCheck, FileText, IndianRupee, Landmark, List, Pencil, Plus, Smartphone, Trash2, type LucideIcon } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { FormMessage, sendJson } from "@/components/auth/form";
import { buttonClass, inputClass } from "@/components/ui/primitives";
import { DateInput } from "@/components/ui/DateInput";
import {
  computeField,
  getCollection,
  hasPayment,
  isFieldInForm,
  isFieldRequired,
  isFilledIn,
  paymentModeLabel,
  type PaymentRow,
  paymentRowsFor,
  paymentsTotal,
  readPaymentRows,
  readPayments,
  type CollectionName,
  type FieldDef,
  withFormChange,
  type Option,
} from "@/lib/collections";
import { catalogs, type Catalog, type CatalogName } from "@/lib/catalogs";
import { formatDate, formatINR, todayISO } from "@/lib/format";
import { fieldForMessage, formProblem } from "@/lib/form-check";
import { tidyNumberText } from "@/lib/spoken-number";
import type { AttachmentKind, LedgerRecord } from "@/lib/types";
import { AttachmentPicker } from "./AttachmentPicker";
import { CatalogPicker } from "./CatalogPicker";

export interface RecordFormProps {
  projectId: string;
  collection: CollectionName;
  record?: LedgerRecord;
  refOptions: Partial<Record<CollectionName, Option[]>>;
  attachmentKind?: AttachmentKind;
  /** Shop-style picture picker shown above the fields. */
  catalog?: CatalogName;
  /** Show "Add more" so several items can be entered and saved together. */
  multiple?: boolean;
  /** Called after saving, with how many items were saved. */
  onDone: (count: number) => void;
  onCancel: () => void;
  /** Called when some items were saved but a later one failed, so the list can show the saved ones. */
  onSaved?: () => void;
  /** Label for the secondary button (e.g. "Clear" when the form is always open). */
  cancelLabel?: string;
}

type Values = Record<string, string>;

function initialValues(fields: readonly FieldDef[], record?: LedgerRecord, blank?: readonly string[]): Values {
  const values: Values = {};
  for (const field of fields) {
    if (field.computed) continue;
    const existing = record?.[field.name];
    if (field.kind === "payments") values[field.name] = paymentRowsFor(record, todayISO());
    else if (existing !== undefined) values[field.name] = String(existing);
    else if (blank?.includes(field.name)) values[field.name] = "";
    else if (field.defaultValue !== undefined) values[field.name] = field.defaultValue;
    // Saved without a payment mode (nothing paid yet): it's chosen when a payment is entered.
    else if (record && field.optionalWhenDue) values[field.name] = "";
    else if (field.kind === "date") values[field.name] = todayISO();
    else if ((field.kind === "select" || field.kind === "radio") && field.required) values[field.name] = field.options?.[0]?.value ?? "";
    else values[field.name] = "";
  }
  return values;
}

export function RecordForm({ projectId, collection, record, refOptions, attachmentKind, catalog, multiple, onDone, onCancel, onSaved, cancelLabel = "Cancel" }: RecordFormProps) {
  const def = getCollection(collection);
  // Text fields that only appear for "Other" in a dropdown (material name, vehicle name) are typed into that dropdown's own box.
  const otherText = new Map(
    def.fields
      .filter((f) => f.kind === "text" && f.showIf?.in.length === 1 && f.showIf.in[0] === "other")
      .map((f) => [f.showIf!.field, f] as const),
  );
  const otherTextNames = new Set([...otherText.values()].map((f) => f.name));
  // A new entry can hold several items ("Add more"), saved together; editing is always one item.
  // New entries start with nothing picked (no material or vehicle, no unit) rather than the first option.
  const pickerDef: Catalog | undefined = catalog ? catalogs[catalog] : undefined;
  const pickerBlank = pickerDef ? [pickerDef.choiceField, ...(pickerDef.unitField ? [pickerDef.unitField] : [])] : [];
  const [items, setItems] = useState<Values[]>(() => [initialValues(def.fields, record, pickerBlank)]);
  // The item the picture picker fills in.
  const [active, setActive] = useState(0);
  const values = items[active] ?? items[0];
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A box that's missing or wrong: its message is shown right under that box.
  const [problem, setProblem] = useState<{ item: number; field: string; message: string } | null>(null);
  // "Other" typed in place of the list: its problem shows at the list's box.
  const problemAt = (itemIndex: number, name: string) =>
    problem && problem.item === itemIndex && (problem.field === name || otherText.get(name)?.name === problem.field) ? problem.message : undefined;
  // Bring the box with the problem into view, with the cursor in it.
  useEffect(() => {
    if (!problem) return;
    const spot = document.querySelector<HTMLElement>(`[data-item="${problem.item}"] [data-spot="${problem.field}"], [data-item="${problem.item}"] [data-spot-other="${problem.field}"]`);
    spot?.scrollIntoView({ block: "center", behavior: "smooth" });
    spot?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus({ preventScroll: true });
  }, [problem]);

  const updateItem = (index: number, change: (current: Values) => Values) =>
    setItems((list) => list.map((item, i) => (i === index ? change(item) : item)));

  function set(name: string, value: string, index = active) {
    if (problem?.item === index) setProblem(null);
    updateItem(index, (current) => {
      const next = withFormChange(current, name, value);
      // Choosing a material from the list fills in its usual unit (cement → bag, steel → ton …).
      if (pickerDef && pickerDef.unitField && name === pickerDef.choiceField) {
        const unit = pickerDef.items.find((item) => item.value === value)?.unit;
        if (unit) next[pickerDef.unitField] = unit;
      }
      return next;
    });
  }

  /** Adds another item below, starting from the same date so a day's purchases go in quickly. */
  function addItem() {
    const fresh = initialValues(def.fields, undefined, pickerBlank);
    if (def.dateField && values[def.dateField]) fresh[def.dateField] = values[def.dateField];
    setItems((list) => [...list, fresh]);
    setActive(items.length);
  }

  /** A picture tapped in the picker: fills an empty item, or adds a new one when the form takes several. */
  function pickItem(changes: Values) {
    const choiceField = pickerDef?.choiceField ?? "";
    const empty = !values[choiceField] ? active : items.findIndex((item) => !item[choiceField]);
    if (!multiple || record || empty !== -1) {
      const index = multiple && !record ? empty : active;
      updateItem(index, (current) => ({ ...current, ...changes }));
      setActive(index);
      return;
    }
    const fresh = { ...initialValues(def.fields, undefined, pickerBlank), ...changes };
    if (def.dateField && values[def.dateField]) fresh[def.dateField] = values[def.dateField];
    setItems((list) => [...list, fresh]);
    setActive(items.length);
  }

  function removeItem(index: number) {
    setItems((list) => list.filter((_, i) => i !== index));
    setActive((current) => (current === index ? Math.max(0, index - 1) : current > index ? current - 1 : current));
  }

  /** A picked picture double-tapped: its entry leaves the form (or, the only one, is cleared). */
  function unpickItem(index: number) {
    if (multiple && !record && items.length > 1) return removeItem(index);
    // Editing: only the material is cleared, the rest of the saved entry stays.
    const cleared = record
      ? { ...items[index], [pickerDef?.choiceField ?? ""]: "", ...(pickerDef?.unitField && { [pickerDef.unitField]: "" }) }
      : initialValues(def.fields, undefined, pickerBlank);
    if (!record && def.dateField && items[index]?.[def.dateField]) cleared[def.dateField] = items[index][def.dateField];
    updateItem(index, () => cleared);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setProblem(null);
    // Checked here first, so a missing or wrong box is pointed out where it is.
    for (let i = 0; i < items.length; i++) {
      const found = formProblem(def, items[i], record !== undefined);
      if (found) {
        setActive(i);
        setProblem({ item: i, ...found });
        return;
      }
    }
    setPending(true);

    const base = `/api/projects/${projectId}/records/${collection}`;
    let firstSavedId: string | undefined;
    // Items are saved one by one; if one fails, the saved ones leave the form so a retry doesn't duplicate them.
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const body = Object.fromEntries(def.fields.filter((f) => isFieldInForm(f, item, record !== undefined)).map((f) => [f.name, item[f.name]]));
      const result = record ? await sendJson<LedgerRecord>(`${base}/${record.id}`, body, "PUT") : await sendJson<LedgerRecord>(base, body);
      if (!result.ok) {
        setItems((list) => list.slice(i));
        setActive(0);
        const field = fieldForMessage(def, item, record !== undefined, result.error);
        if (field) setProblem({ item: 0, field, message: result.error });
        if (!field || i > 0) setError(items.length > 1 ? `Item ${i + 1}: ${result.error}${i > 0 ? ` (the ${i} item${i === 1 ? "" : "s"} before it were saved)` : ""}` : result.error);
        setPending(false);
        if (i > 0) onSaved?.();
        return;
      }
      firstSavedId ??= result.data.id;
    }

    // A bill or photos belong with the first item (one bill usually covers the whole purchase).
    for (const file of files) {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", attachmentKind ?? "document");
      form.set("collection", collection);
      form.set("recordId", firstSavedId!);
      const upload = await fetch(`/api/projects/${projectId}/files`, { method: "POST", body: form });
      if (!upload.ok) {
        const data = await upload.json().catch(() => ({}));
        setError(`Saved, but "${file.name}" didn't upload: ${data.error ?? "upload failed"}`);
        setPending(false);
        setFiles([]);
        return;
      }
    }
    onDone(items.length);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="animate-scale-in flex flex-col gap-4 rounded-xl border border-foreground/[0.09] bg-surface p-5 shadow-sm">
      <h3 className="text-sm font-semibold">{record ? `Edit ${def.singular.toLowerCase()}` : `New ${def.singular.toLowerCase()}`}</h3>
      {error && <FormMessage tone="error">{error}</FormMessage>}

      {/* Pictures are for adding; editing an entry shows just its form. */}
      {catalog && !record && (
        <CatalogPicker
          catalog={catalogs[catalog]}
          items={items}
          onChange={(index, changes) => Object.entries(changes).forEach(([name, value]) => set(name, value, index))}
          onPick={pickItem}
          onRemove={multiple && !record && items.length > 1 ? removeItem : undefined}
          onUnpick={unpickItem}
        />
      )}

      {items.map((item, itemIndex) => {
        const many = items.length > 1;
        return (
          <div
            key={itemIndex}
            data-item={itemIndex}
            onFocusCapture={() => setActive(itemIndex)}
            onPointerDownCapture={() => setActive(itemIndex)}
            className={
              many
                ? `animate-fade-up flex flex-col gap-4 rounded-xl border-2 p-4 transition-colors ${itemIndex === active ? "border-brand/50 bg-brand-soft/30" : "border-foreground/[0.08]"}`
                : "flex flex-col gap-4"
            }
          >
            {many && (
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-semibold">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">{itemIndex + 1}</span>
                  {def.singular} {itemIndex + 1}                </h4>
                <button
                  type="button"
                  onClick={() => removeItem(itemIndex)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-foreground/60 hover:bg-critical/10 hover:text-critical"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
                </button>
              </div>
            )}

            {groupFields(
              def.fields
                .filter((field) => !otherTextNames.has(field.name) && isFieldInForm(field, item, record !== undefined))
                .map((field) => ({ ...field, required: isFieldRequired(field, item) })),
            ).map(([group, fields], index, groups) => (
              <section key={group} className={groups.length > 1 ? "rounded-xl border border-foreground/[0.08] bg-surface p-4" : ""}>
                {groups.length > 1 && (
                  <h4 className="mb-3 flex items-center gap-2 font-sans text-sm font-semibold text-foreground/60">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[10px] text-brand">{index + 1}</span>
                    {group}
                  </h4>
                )}
                <div
                  className={`grid gap-x-4 gap-y-3 sm:grid-cols-2 ${COLUMNS[fields.filter((f) => f.kind !== "radio" && f.kind !== "textarea" && f.kind !== "payments").length] ?? "lg:grid-cols-3"}`}
                >
                  {fields.map((field) => (
                    <FieldSpot
                      key={field.name}
                      name={field.name}
                      other={otherText.get(field.name)?.name}
                      wide={field.kind === "radio" || field.kind === "textarea" || field.kind === "payments"}
                      message={problemAt(itemIndex, field.name)}
                    >
                      {(() => {
                    if (isFilledIn(field, item)) {
                      return (
                        <div key={field.name} className="flex min-w-0 flex-col gap-1.5 text-sm">
                          <span className="font-medium text-foreground/80">{field.label}</span>
                          <output aria-live="polite" className={`${inputClass} flex items-center bg-foreground/[0.04] font-semibold tabular-nums`}>
                            {formatINR(computeField(def, { ...field, computed: { product: field.filledBy! } }, item), true)}
                          </output>
                          <span className="text-xs text-foreground/55">Quantity × price per unit</span>
                        </div>
                      );
                    }
                    const plain = (f: FieldDef) => (
                      <label key={f.name} className={`flex min-w-0 flex-col gap-1.5 text-sm ${f.kind === "textarea" ? "col-span-full" : ""}`}>
                        <FieldLabel field={f} />
                        <FieldInput field={f} value={item[f.name] ?? ""} onChange={(v) => set(f.name, v, itemIndex)} options={f.ref ? refOptions[f.ref] : undefined} />
                      </label>
                    );
                    if (field.kind === "payments") {
                      return <PaymentRowsInput key={field.name} value={item[field.name] ?? ""} status={item.paymentStatus} modes={def.fields.find((f) => f.name === "paymentMode")?.options ?? []} onChange={(v) => set(field.name, v, itemIndex)} />;
                    }
                    return field.kind === "radio" ? (
                      <RadioField
                        key={field.name}
                        field={field}
                        name={`${field.name}-${itemIndex}`}
                        value={item[field.name] ?? ""}
                        onChange={(v) => set(field.name, v, itemIndex)}
                      />
                    ) : otherText.has(field.name) && item[field.name] === "other" ? (
                      // "Other" chosen: the same box becomes a text box for its name.
                      <OtherNameInput
                        key={field.name}
                        field={field}
                        textField={otherText.get(field.name)!}
                        value={item[otherText.get(field.name)!.name] ?? ""}
                        onChange={(v) => set(otherText.get(field.name)!.name, v, itemIndex)}
                        onBackToList={() => set(field.name, "", itemIndex)}
                      />
                    ) : (
                      plain(field)
                    );
                      })()}
                    </FieldSpot>
                  ))}
                </div>
              </section>
            ))}

            {def.fields
              // A total shown in its own box on the form (Total amount) isn't repeated here.
              .filter((field) => field.computed && !def.fields.some((f) => f.filledBy && f.name === field.computed?.fallback))
              .map((field) => (
                <div
                  key={field.name}
                  className="flex items-baseline justify-between rounded-xl border border-foreground/[0.07] bg-foreground/[0.03] px-4 py-3"
                  aria-live="polite"
                >
                  <span className="text-sm font-medium text-foreground/70">{field.label}</span>
                  <span className="text-2xl font-semibold tabular-nums">{formatINR(computeField(def, field, item), true)}</span>
                </div>
              ))}

            {(item.paymentStatus === "partial" || (item.paymentStatus === "due" && (record !== undefined || hasPayment(item.payments)))) &&
              (() => {
                // Bills: the calculated total and paidAmount. Teams: their fixed amount and amountPaid (a worker's total comes from attendance).
                const total = def.fields.filter((f) => f.computed).reduce((s, f) => s + computeField(def, f, item), 0) || Number(item.amount) || 0;
                return total > 0 ? <BalanceDue total={total} paid={paymentsTotal(readPayments(item.payments))} wasDue={item.paymentStatus === "due"} /> : null;
              })()}
          </div>
        );
      })}

      {multiple && !record && (
        <button
          type="button"
          onClick={addItem}
          className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand/40 py-3 text-sm font-semibold text-brand transition-colors hover:border-brand hover:bg-brand-soft"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add more <span className="font-normal text-foreground/60">(another {def.singular.toLowerCase()})</span>
        </button>
      )}

      {items.length > 1 &&
        def.fields
          .filter((field) => field.computed)
          .map((field) => (
            <div key={field.name} className="flex items-baseline justify-between rounded-xl bg-foreground px-4 py-3 text-background" aria-live="polite">
              <span className="text-sm font-medium">
                Grand total · {items.length} {def.label.toLowerCase()}
              </span>
              <span className="text-2xl font-semibold tabular-nums">
                {formatINR(
                  items.reduce((sum, item) => sum + computeField(def, field, item), 0),
                  true,
                )}
              </span>
            </div>
          ))}

      {attachmentKind && <AttachmentPicker kind={attachmentKind} files={files} onChange={setFiles} />}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={buttonClass("secondary")}>
          {cancelLabel}
        </button>
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? "Saving…" : items.length > 1 ? `Save all ${items.length}` : "Save"}
        </button>
      </div>
    </form>
  );
}

function FieldInput({
  field,
  value,
  onChange,
  options,
}: {
  field: FieldDef;
  value: string;
  onChange: (value: string) => void;
  options?: Option[];
}) {
  const common = { value, required: field.required, className: inputClass, placeholder: field.placeholder };
  switch (field.kind) {
    case "textarea":
      return <textarea rows={3} {...common} onChange={(e) => onChange(e.target.value)} maxLength={2000} />;
    case "select":
    case "ref": {
      const list = field.kind === "ref" ? (options ?? []) : (field.options ?? []);
      return (
        <select {...common} onChange={(e) => onChange(e.target.value)}>
          {(!field.required || !value) && <option value="">{field.kind === "ref" && list.length === 0 ? "None added yet" : "Select…"}</option>}
          {list.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }
    // Text boxes with a number keypad, not type="number": a phone's voice typing enters things like
    // "500 rupees" or "five hundred", which a number box silently throws away. They're turned into
    // digits when you leave the box (and read the same way by the server).
    case "money":
      return (
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-foreground/50">₹</span>
          <input
            {...common}
            inputMode="decimal"
            autoComplete="off"
            onChange={(e) => onChange(e.target.value)}
            onBlur={(e) => onChange(tidyNumberText(e.target.value))}
            className={`${inputClass} pl-7`}
          />
        </div>
      );
    case "number":
      return (
        <input
          {...common}
          inputMode="decimal"
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onChange(tidyNumberText(e.target.value))}
        />
      );
    case "date":
      return <DateInput {...common} onChange={(e) => onChange(e.target.value)} />;
    case "phone":
      return <input {...common} type="tel" inputMode="tel" placeholder="98765 43210" onChange={(e) => onChange(e.target.value)} />;
    default:
      return <input {...common} maxLength={200} onChange={(e) => onChange(e.target.value)} />;
  }
}

/**
 * Part payments: one row per payment, the amount with its date on the right. The last row is empty, ready for
 * the next payment, so every time a part-paid or due entry is edited there's a new box to fill in.
 */
/**
 * Part payments: the ones saved before are shown as one line each (amount, date, how it was paid) with an Edit
 * button to correct them; one new payment is typed below, with its own date and payment mode.
 */
function PaymentRowsInput({ value, status, modes, onChange }: { value: string; status: string; modes: readonly Option[]; onChange: (value: string) => void }) {
  const settled = status === "paid";
  const rows = readPaymentRows(value);
  const total = paymentsTotal(readPayments(value));
  const update = (index: number, change: Partial<PaymentRow>) => {
    onChange(JSON.stringify(rows.map((row, i) => (i === index ? { ...row, ...change } : row))));
  };
  const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

  return (
    <fieldset className="col-span-full flex flex-col gap-3 text-sm">
      <legend className="mb-1 font-medium text-foreground/80">
        {settled ? "Payments made" : "Payments"} {status === "partial" && <span className="text-critical">*</span>}
      </legend>
      {rows.map((row, index) => {
        if (row.locked) {
          return (
            <div key={index} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-foreground/[0.08] bg-foreground/[0.03] px-3 py-2">
              <span className="text-foreground/60">{ordinal(index + 1)} payment</span>
              <span className="font-semibold tabular-nums">{formatINR(Number(row.amount), true)}</span>
              <span className="text-foreground/60">on {formatDate(row.date)}</span>
              {row.mode && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">{paymentModeLabel(row.mode)}</span>}
              <button
                type="button"
                onClick={() => update(index, { locked: false })}
                aria-label={`Edit the ${ordinal(index + 1)} payment`}
                className="ml-auto flex items-center gap-1 rounded-full border border-foreground/15 bg-surface px-2.5 py-1 text-xs font-medium transition-colors hover:border-brand/50 hover:text-brand"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
              </button>
            </div>
          );
        }
        // Fully paid: just the payments made, no box for another one.
        if (settled && !row.amount) return null;
        return (
          <div key={index} className="flex flex-col gap-2 rounded-lg border border-brand/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground/60">{ordinal(index + 1)} payment</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-foreground/50">₹</span>
                <input
                  value={row.amount}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Amount"
                  aria-label={`Payment ${index + 1} amount`}
                  onChange={(e) => update(index, { amount: e.target.value })}
                  onBlur={(e) => update(index, { amount: tidyNumberText(e.target.value) })}
                  className={`${inputClass} pl-7`}
                />
              </div>
              <DateInput value={row.date} aria-label={`Payment ${index + 1} date`} onChange={(e) => update(index, { date: e.target.value })} />
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Payment ${index + 1} paid by`}>
              {modes.map((option) => {
                const Icon = CHOICE_ICONS[option.value];
                const on = row.mode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => update(index, { mode: on ? "" : option.value })}
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition duration-200 ${on ? "border-brand bg-brand text-white" : "border-foreground/15 bg-surface hover:border-brand/50"}`}
                  >
                    {Icon && <Icon className="h-4 w-4" aria-hidden />}
                    {option.label}
                  </button>
                );
              })}
            </div>
            {row.amount.trim() !== "" && !row.mode && <span className="text-xs text-critical">Choose how this payment was made.</span>}
          </div>
        );
      })}
      {rows.filter((r) => r.amount).length > 1 ? (
        <p className="text-foreground/60">
          Paid so far: <span className="font-semibold text-foreground tabular-nums">{formatINR(total, true)}</span>
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * One box on the form, with what's missing or wrong shown right under it as a red bubble pointing at it, and the
 * box itself outlined in red until it's changed.
 */
function FieldSpot({ name, other, wide, message, children }: { name: string; other?: string; wide: boolean; message?: string; children: ReactNode }) {
  return (
    <div
      data-spot={name}
      data-spot-other={other}
      className={`relative flex min-w-0 flex-col ${wide ? "col-span-full" : ""} ${message ? "[&_input]:border-critical [&_select]:border-critical [&_textarea]:border-critical" : ""}`}
    >
      {children}
      {message && (
        <p
          role="alert"
          className="animate-fade-up relative mt-2.5 flex items-start gap-1.5 self-start rounded-lg bg-critical px-3 py-2 text-xs font-medium text-white shadow-card before:absolute before:-top-1 before:left-4 before:h-2.5 before:w-2.5 before:rotate-45 before:bg-critical"
        >
          <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {message}
        </p>
      )}
    </div>
  );
}

/** A dropdown with "Other" chosen: its box turns into a text box for the name, with a way back to the list. */
function OtherNameInput({
  field,
  textField,
  value,
  onChange,
  onBackToList,
}: {
  field: FieldDef;
  textField: FieldDef;
  value: string;
  onChange: (value: string) => void;
  onBackToList: () => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
      <FieldLabel field={field} />
      <span className="relative flex items-center">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={textField.required}
          maxLength={200}
          autoFocus
          placeholder={textField.placeholder ? `Other: ${textField.placeholder}` : `Type the ${field.label.toLowerCase()} name`}
          aria-label={textField.label}
          className={`${inputClass} pr-24`}
        />
        <button
          type="button"
          onClick={onBackToList}
          className="absolute right-1.5 flex items-center gap-1 rounded-md bg-brand-soft px-2 py-1 text-xs font-medium text-brand hover:bg-brand hover:text-white"
        >
          <List className="h-3.5 w-3.5" aria-hidden /> List
        </button>
      </span>
    </label>
  );
}

/** Part paid: what was paid and the balance still due, worked out as you type. */
function BalanceDue({ total, paid, wasDue }: { total: number; paid: number; wasDue: boolean }) {
  const balance = Math.round((total - paid) * 100) / 100;
  if (balance === 0) {
    // The last payment paid the rest: saving marks the entry Paid and keeps the payments.
    return (
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-brand/25 bg-brand-soft px-4 py-3" aria-live="polite">
        <span className="text-sm text-foreground/70">
          Paid {formatINR(paid, true)} of {formatINR(total, true)}
        </span>
        <span className="text-sm font-semibold text-brand">Fully paid. Saving marks it Paid.</span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3" aria-live="polite">
      <span className="text-sm text-foreground/70">
        Paid {formatINR(paid, true)} of {formatINR(total, true)}
        {wasDue && paid > 0 && balance > 0 && <span className="block">Saving marks it Part paid.</span>}
      </span>
      {balance > 0 ? (
        <span className="text-right">
          <span className="block text-sm font-semibold text-critical">Balance due</span>
          <span className="text-2xl font-semibold tabular-nums text-critical">{formatINR(balance, true)}</span>
        </span>
      ) : (
        <span className="text-sm font-medium text-critical">That’s {formatINR(-balance, true)} more than the total. Check the amounts.</span>
      )}
    </div>
  );
}

const CHOICE_ICONS: Record<string, LucideIcon> = {
  upi: Smartphone,
  cash: Banknote,
  netbanking: Landmark,
  cheque: FileText,
  advance: CalendarClock,
  paid: CircleCheck,
  partial: IndianRupee,
  due: CircleAlert,
};

/** A select shown as a row of choice buttons (real radio inputs underneath, so keyboard and screen readers work). */
function RadioField({ field, name, value, onChange }: { field: FieldDef; name: string; value: string; onChange: (value: string) => void }) {
  return (
    <fieldset className="col-span-full flex flex-col gap-1.5 text-sm">
      <legend className="mb-1.5">
        <FieldLabel field={field} />
      </legend>
      <div className="flex flex-wrap gap-2">
        {field.options?.map((option) => {
          const Icon = CHOICE_ICONS[option.value];
          return (
            <label key={option.value} className="cursor-pointer">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                // A choice that can be left empty is cleared by picking it again.
                onClick={() => !field.required && value === option.value && onChange("")}
                required={field.required}
                className="peer sr-only"
              />
              <span className="flex items-center gap-1.5 rounded-full border border-foreground/15 bg-surface px-3.5 py-2 text-sm transition duration-200 hover:border-brand/50 peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40">
                {Icon && <Icon className="h-4 w-4" aria-hidden />}
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// Columns on wide screens by number of text boxes in the panel, so rows end up full.
const COLUMNS: Record<number, string> = { 1: "lg:grid-cols-2", 2: "lg:grid-cols-2", 4: "lg:grid-cols-4" };

function FieldLabel({ field }: { field: FieldDef }) {
  return (
    <span className="font-medium text-foreground/80">
      {field.label}
      {field.required && <span className="text-critical"> *</span>}
    </span>
  );
}

/**
 * Splits fields into their form panels, keeping the order they're defined in.
 * Text boxes come before choice buttons inside a panel so columns line up,
 * except a choice that controls which fields show (like "Charged"), which stays first.
 */
function groupFields(fields: FieldDef[]): [string, FieldDef[]][] {
  const groups = new Map<string, FieldDef[]>();
  for (const field of fields) {
    const name = field.group ?? "Details";
    groups.set(name, [...(groups.get(name) ?? []), field]);
  }
  return [...groups].map(([name, list]) => {
    const controls = new Set(fields.flatMap((f) => (f.showIf ? [f.showIf.field] : [])));
    const leading = list.filter((f) => f.kind === "radio" && controls.has(f.name));
    const inputs = list.filter((f) => f.kind !== "radio");
    const choices = list.filter((f) => f.kind === "radio" && !controls.has(f.name));
    return [name, [...leading, ...inputs, ...choices]];
  });
}
