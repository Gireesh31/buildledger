import { CircleAlert, Pencil, Plus, Trash2 } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./text";
import { catalogs, type Catalog, type CatalogName } from "@/lib/catalogs";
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
  withFormChange,
  type CollectionName,
  type FieldDef,
  type Option,
} from "@/lib/collections";
import { fieldForMessage, formProblem } from "@/lib/form-check";
import { formatDate, formatINR, todayISO } from "@/lib/format";
import type { LedgerRecord } from "@/lib/types";
import { api, errorMessage } from "./api";
import { CatalogPicker } from "./CatalogPicker";
import { ChoiceInput, DateInput, SelectInput } from "./inputs";
import { colors, radius } from "./theme";
import { Button, Card, Field, Input, Message, useScrollTo } from "./ui";

type Values = Record<string, string>;

/** Starting values: the record's own when editing; otherwise defaults (and nothing picked in the picture picker). */
function initialValues(fields: readonly FieldDef[], record?: LedgerRecord, blank: readonly string[] = []): Values {
  const values: Values = {};
  for (const field of fields) {
    if (field.computed) continue;
    const existing = record?.[field.name];
    if (field.kind === "payments") values[field.name] = paymentRowsFor(record, todayISO());
    else if (existing !== undefined) values[field.name] = String(existing);
    else if (blank.includes(field.name)) values[field.name] = "";
    else if (field.defaultValue !== undefined) values[field.name] = field.defaultValue;
    else if (field.kind === "date") values[field.name] = todayISO();
    // Like the website: nothing is chosen for you (only a field's own default, e.g. "Paid").
    else values[field.name] = "";
  }
  return values;
}

/**
 * Add or edit an entry; a new one can hold several items (the picker or "Add more"), saved together.
 * Same fields, defaults and rules as the website's form, from the shared collection definitions.
 */
export function RecordForm({
  projectId,
  collection,
  record,
  catalog,
  multiple,
  refOptions,
  onDone,
  onCancel,
}: {
  projectId: string;
  collection: CollectionName;
  record?: LedgerRecord;
  catalog?: CatalogName;
  multiple?: boolean;
  refOptions?: Option[];
  /** After saving: how many entries were saved. */
  onDone: (count: number) => void;
  onCancel?: () => void;
}) {
  const def = getCollection(collection);
  const picker: Catalog | undefined = catalog ? catalogs[catalog] : undefined;
  // A box that's missing or wrong: its message is shown right under that box.
  const [problem, setProblem] = useState<{ item: number; field: string; message: string } | null>(null);
  const blank = picker ? [picker.choiceField, ...(picker.unitField ? [picker.unitField] : [])] : [];
  const fresh = () => {
    const values = initialValues(def.fields, undefined, blank);
    if (def.dateField && items[active]?.[def.dateField]) values[def.dateField] = items[active][def.dateField];
    return values;
  };
  const [items, setItems] = useState<Values[]>(() => [initialValues(def.fields, record, blank)]);
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const many = multiple && !record;

  function set(index: number, name: string, value: string) {
    setProblem((p) => (p?.item === index ? null : p));
    setItems((list) =>
      list.map((item, i) => {
        if (i !== index) return item;
        const next = withFormChange(item, name, value);
        // Choosing a material from the list fills in its usual unit (cement → bag, steel → ton …).
        if (picker?.unitField && name === picker.choiceField) {
          const unit = picker.items.find((p) => p.value === value)?.unit;
          if (unit) next[picker.unitField] = unit;
        }
        return next;
      }),
    );
  }

  /** A picture tapped in the picker: fills an empty item, or adds a new one when the form takes several. */
  function pickItem(changes: Values) {
    const choice = picker?.choiceField ?? "";
    const empty = !items[active]?.[choice] ? active : items.findIndex((item) => !item[choice]);
    if (!many || empty !== -1) {
      const index = many ? empty : active;
      setItems((list) => list.map((item, i) => (i === index ? { ...item, ...changes } : item)));
      setActive(index);
      return;
    }
    setItems((list) => [...list, { ...fresh(), ...changes }]);
    setActive(items.length);
  }

  function addItem() {
    setItems((list) => [...list, fresh()]);
    setActive(items.length);
  }

  function removeItem(index: number) {
    setItems((list) => list.filter((_, i) => i !== index));
    setActive((current) => (current === index ? Math.max(0, index - 1) : current > index ? current - 1 : current));
  }

  /** A picked item double-tapped: drop its entry, or clear the form when it's the only one. */
  function unpickItem(index: number) {
    if (many && items.length > 1) return removeItem(index);
    // Editing: only the material is cleared, the rest of the saved entry stays.
    const cleared = record
      ? { ...items[index], ...Object.fromEntries(blank.map((name) => [name, ""])) }
      : initialValues(def.fields, undefined, blank);
    if (!record && def.dateField && items[index]?.[def.dateField]) cleared[def.dateField] = items[index][def.dateField];
    setItems((list) => list.map((item, i) => (i === index ? cleared : item)));
  }

  const totalOf =(item: Values) => def.fields.filter((f) => f.computed).reduce((s, f) => s + computeField(def, f, item), 0);

  async function save() {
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
    // Saved one by one; if one fails, the saved ones leave the form so a retry doesn't duplicate them.
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const body = Object.fromEntries(def.fields.filter((f) => isFieldInForm(f, item, record !== undefined)).map((f) => [f.name, item[f.name]]));
      try {
        await api(record ? `${base}/${record.id}` : base, { method: record ? "PUT" : "POST", body });
      } catch (e) {
        setItems((list) => list.slice(i));
        setActive(0);
        const field = fieldForMessage(def, item, record !== undefined, errorMessage(e));
        if (field) setProblem({ item: 0, field, message: errorMessage(e) });
        if (!field || i > 0) setError(items.length > 1 ? `Item ${i + 1}: ${errorMessage(e)}` : errorMessage(e));
        setPending(false);
        return;
      }
    }
    setPending(false);
    setItems([initialValues(def.fields, undefined, blank)]);
    setActive(0);
    onDone(items.length);
  }

  return (
    <Card title={record ? `Edit ${def.singular.toLowerCase()}` : `New ${def.singular.toLowerCase()}`}>
      {error ? <Message text={error} /> : null}
      {/* Pictures are for adding; editing an entry shows just its form. */}
      {picker && !record ? (
        <CatalogPicker
          catalog={picker}
          items={items}
          onChange={(index, changes) => Object.entries(changes).forEach(([name, value]) => set(index, name, value))}
          onPick={pickItem}
          onRemove={many && items.length > 1 ? removeItem : undefined}
          onUnpick={unpickItem}
        />
      ) : null}

      {items.map((item, index) => (
        <View
          key={index}
          onTouchStart={() => setActive(index)}
          style={
            items.length > 1
              ? { gap: 12, borderWidth: 1.5, borderColor: index === active ? colors.brand : colors.border, borderRadius: radius.md, padding: 12 }
              : { gap: 12 }
          }
        >
          {items.length > 1 ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontWeight: "700", color: colors.text }}>
                {def.singular} {index + 1}
              </Text>
              <Pressable onPress={() => removeItem(index)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Trash2 size={14} color={colors.critical} />
                <Text style={{ color: colors.critical, fontSize: 13 }}>Remove</Text>
              </Pressable>
            </View>
          ) : null}

          {paymentInOrder(def.fields.filter((f) => isFieldInForm(f, item, record !== undefined)))
            .map((f) => ({ ...f, required: isFieldRequired(f, item) }))
            .map((field) => (
              <ProblemSpot key={field.name} message={problem && problem.item === index && problem.field === field.name ? problem.message : undefined}>
              {field.kind === "payments" ? (
                <PaymentRowsInput
                  key={field.name}
                  value={item[field.name] ?? ""}
                  status={item.paymentStatus}
                  modes={def.fields.find((f) => f.name === "paymentMode")?.options ?? []}
                  onChange={(v) => set(index, field.name, v)}
                />
              ) : isFilledIn(field, item) ? (
                // Quantity × price per unit, worked out here instead of typed.
                <Field key={field.name} label={field.label}>
                  <View style={{ backgroundColor: colors.background, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 12 }}>
                    <Text style={{ fontSize: 17, fontWeight: "700", color: colors.text }}>{formatINR(computeField(def, { ...field, computed: { product: field.filledBy! } }, item), true)}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>Quantity × price per unit</Text>
                  </View>
                </Field>
              ) : (
                <Field key={field.name} label={field.label} required={field.required}>
                  <FieldInput field={field} value={item[field.name] ?? ""} options={field.kind === "ref" ? refOptions : undefined} onChange={(v) => set(index, field.name, v)} />
                </Field>
              )}
              </ProblemSpot>
            ))}

          {def.fields
            // A total shown in its own box on the form (Total amount) isn't repeated here.
            .filter((f) => f.computed && !def.fields.some((x) => x.filledBy && x.name === f.computed?.fallback))
            .map((field) => (
              <View key={field.name} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", backgroundColor: colors.background, borderRadius: radius.md, padding: 12 }}>
                <Text style={{ color: colors.muted, fontWeight: "600" }}>{field.label}</Text>
                <Text style={{ fontSize: 22, fontWeight: "700", color: colors.text }}>{formatINR(computeField(def, field, item), true)}</Text>
              </View>
            ))}

          {item.paymentStatus === "partial" || (item.paymentStatus === "due" && (record !== undefined || hasPayment(item.payments)))
            ? (() => {
                // Bills: the calculated total and paidAmount. Teams: their fixed amount and amountPaid.
                const total = totalOf(item) || Number(item.amount) || 0;
                const paid = paymentsTotal(readPayments(item.payments));
                const balance = Math.round((total - paid) * 100) / 100;
                if (total <= 0) return null;
                // The last payment paid the rest: saving marks the entry Paid and keeps the payments.
                const full = balance === 0;
                return (
                  <View style={{ backgroundColor: full ? colors.brandSoft : colors.criticalSoft, borderRadius: radius.md, padding: 12 }}>
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      Paid {formatINR(paid, true)} of {formatINR(total, true)}
                    </Text>
                    <Text style={{ color: full ? colors.brand : colors.critical, fontSize: full ? 16 : 20, fontWeight: "700" }}>
                      {full
                        ? "Fully paid. Saving marks it Paid."
                        : balance > 0
                          ? `Balance due ${formatINR(balance, true)}`
                          : `That's ${formatINR(-balance, true)} more than the total`}
                    </Text>
                    {item.paymentStatus === "due" && paid > 0 && balance > 0 ? <Text style={{ color: colors.muted, fontSize: 13 }}>Saving marks it Part paid.</Text> : null}
                  </View>
                );
              })()
            : null}
        </View>
      ))}

      {many ? (
        <Pressable
          onPress={addItem}
          style={{ flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.brand, borderRadius: radius.md, paddingVertical: 12 }}
        >
          <Plus size={16} color={colors.brand} />
          <Text style={{ color: colors.brand, fontWeight: "700" }}>Add more</Text>
        </Pressable>
      ) : null}

      {items.length > 1 && def.fields.some((f) => f.computed) ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: colors.text, borderRadius: radius.md, padding: 14 }}>
          <Text style={{ color: "#fff", fontWeight: "600" }}>Grand total · {items.length}</Text>
          <Text style={{ color: "#fff", fontWeight: "700" }}>{formatINR(items.reduce((s, item) => s + totalOf(item), 0), true)}</Text>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button
            tone="secondary"
            label={onCancel ? "Cancel" : "Clear"}
            onPress={() => {
              setItems([initialValues(def.fields, record, blank)]);
              setActive(0);
              setError(null);
              setProblem(null);
              onCancel?.();
            }}
          />
        </View>
        <View style={{ flex: 2 }}>
          <Button label={items.length > 1 ? `Save all ${items.length}` : "Save"} busy={pending} onPress={save} />
        </View>
      </View>
    </Card>
  );
}

function FieldInput({ field, value, onChange, options }: { field: FieldDef; value: string; onChange: (v: string) => void; options?: Option[] }) {
  switch (field.kind) {
    case "date":
      return <DateInput value={value} onChange={onChange} />;
    case "radio":
      // A choice that can be left empty is cleared by tapping it again.
      return <ChoiceInput value={value} options={field.options ?? []} onChange={(v) => onChange(!field.required && v === value ? "" : v)} />;
    case "select":
    case "ref":
      return <SelectInput title={field.label} value={value} options={(field.kind === "ref" ? options : field.options) ?? []} onChange={onChange} />;
    case "money":
      return <Input prefix="₹" value={value} onChangeText={onChange} numeric placeholder="0" />;
    case "number":
      return <Input value={value} onChangeText={onChange} numeric placeholder="0" />;
    case "phone":
      return <Input value={value} onChangeText={onChange} keyboardType="phone-pad" placeholder="98765 43210" />;
    case "textarea":
      return <Input value={value} onChangeText={onChange} multiline placeholder={field.placeholder} />;
    default:
      return <Input value={value} onChangeText={onChange} placeholder={field.placeholder} />;
  }
}

/** The payment questions in the order you answer them, as on the website: status, amount paid, then how it was paid. */
function paymentInOrder(fields: FieldDef[]): FieldDef[] {
  const order = ["paymentStatus", "amountPaid", "payments", "paymentMode"];
  const questions = order.flatMap((name) => fields.filter((f) => f.name === name));
  return fields.map((f) => (order.includes(f.name) ? questions.shift()! : f));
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
    <View style={{ gap: 10 }}>
      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }}>
        {settled ? "Payments made" : "Payments "}
        {status !== "partial" ? null : <Text style={{ color: colors.critical }}>*</Text>}
      </Text>
      {rows.map((row, i) => {
        if (row.locked) {
          return (
            <View
              key={i}
              accessibilityLabel={`${ordinal(i + 1)} payment: ${formatINR(Number(row.amount), true)} on ${formatDate(row.date)}${row.mode ? ` by ${paymentModeLabel(row.mode)}` : ""}`}
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, backgroundColor: colors.background, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 10 }}
            >
              <Text style={{ color: colors.muted, fontSize: 13 }}>{ordinal(i + 1)} payment</Text>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14 }}>{formatINR(Number(row.amount), true)}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>on {formatDate(row.date)}</Text>
              {row.mode ? (
                <Text style={{ color: colors.brand, backgroundColor: colors.brandSoft, fontSize: 12, fontWeight: "600", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: "hidden" }}>
                  {paymentModeLabel(row.mode)}
                </Text>
              ) : null}
              <Pressable
                onPress={() => update(i, { locked: false })}
                accessibilityRole="button"
                accessibilityLabel={`Edit the ${ordinal(i + 1)} payment`}
                hitSlop={8}
                style={({ pressed }) => ({ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}
              >
                <Pencil size={13} color={colors.text} />
                <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: "600" }}>Edit</Text>
              </Pressable>
            </View>
          );
        }
        // Fully paid: just the payments made, no box for another one.
        if (settled && !row.amount) return null;
        return (
          <View key={i} style={{ gap: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brand + "40", padding: 10 }}>
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: colors.muted }}>
              {ordinal(i + 1)} payment
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Input prefix="₹" value={row.amount} onChangeText={(v) => update(i, { amount: v })} numeric placeholder="Amount" />
              </View>
              <View style={{ flex: 1 }}>
                <DateInput value={row.date} onChange={(v) => update(i, { date: v })} />
              </View>
            </View>
            <ChoiceInput value={row.mode} options={modes} onChange={(v) => update(i, { mode: v === row.mode ? "" : v })} />
            {row.amount.trim() !== "" && !row.mode ? <Text style={{ color: colors.critical, fontSize: 12.5 }}>Choose how this payment was made.</Text> : null}
          </View>
        );
      })}
      {rows.filter((r) => r.amount).length > 1 ? (
        <Text style={{ color: colors.muted, fontSize: 14 }}>
          Paid so far: <Text style={{ color: colors.text, fontWeight: "700" }}>{formatINR(total, true)}</Text>
        </Text>
      ) : null}
    </View>
  );
}

/**
 * One box on the form, with what's missing or wrong shown right under it as a red bubble pointing at it; the page
 * scrolls to it when the problem appears.
 */
function ProblemSpot({ message, children }: { message?: string; children: ReactNode }) {
  const spot = useRef<ComponentRef<typeof View>>(null);
  const scrollTo = useScrollTo();
  useEffect(() => {
    if (message) scrollTo?.(spot.current);
  }, [message, scrollTo]);
  return (
    <View ref={spot} style={message ? { gap: 8, borderLeftWidth: 3, borderLeftColor: colors.critical, paddingLeft: 9 } : undefined}>
      {children}
      {message ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
          <View style={{ position: "absolute", top: -5, left: 16, width: 11, height: 11, backgroundColor: colors.critical, transform: [{ rotate: "45deg" }] }} />
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, backgroundColor: colors.critical, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 }}>
            <CircleAlert size={15} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600", flexShrink: 1 }}>{message}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
