/** Each payment keeps its own mode, saved payments can be corrected, bills can be paid in advance, and a material's total can be typed. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { choiceLabel, computeField, getCollection, isFieldInForm, isFieldRequired, isFilledIn, paymentRowsFor, paymentsText, readPaymentRows } from "@/lib/collections";
import { balanceDue, billAdvance, billPaid, unpaidBills } from "@/lib/ledger";
import type { LedgerRecord } from "@/lib/types";
import { parseRecord } from "@/lib/validation";

const bill = { date: "2026-12-01", category: "cement", unit: "bag", quantity: "100", unitPrice: "400" };
const save = (form: Record<string, unknown>, saved?: Record<string, unknown>) => parseRecord("materials", { ...bill, ...form }, async () => true, saved);
const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

test("each payment keeps its own mode, and the saved entry reads 1st … by UPI, 2nd … by Cash", async () => {
  const first = await save({ paymentStatus: "partial", payments: [{ amount: "5000", date: "2026-12-06", mode: "upi" }] });
  assert.ok(first.ok);
  assert.equal(first.values.paymentMode, "upi");

  // Editing: the saved payment comes back locked, with a fresh row for the next one.
  const form = readPaymentRows(paymentRowsFor(first.values, "2026-12-07"));
  assert.deepEqual(form[0], { amount: "5000", date: "2026-12-06", mode: "upi", locked: true });
  assert.deepEqual(form[1], { amount: "", date: "2026-12-07", mode: "" });
  form[1] = { amount: "4000", date: "2026-12-07", mode: "cash" };

  const second = await save({ paymentStatus: "partial", paymentMode: "upi", payments: form }, first.values);
  assert.ok(second.ok, !second.ok ? second.error : "");
  assert.equal(second.values.paidAmount, 9000);
  assert.equal(second.values.paymentMode, "cash", "the entry shows the latest payment's mode");
  assert.equal(
    paymentsText(second.values.payments, money, day),
    "1st payment: ₹5,000 on 6 Dec 2026 by UPI\n2nd payment: ₹4,000 on 7 Dec 2026 by Cash",
  );
});

test("a new payment needs a mode", async () => {
  const result = await save({ paymentStatus: "partial", payments: [{ amount: "5000", date: "2026-12-06" }] });
  assert.ok(!result.ok && /how the 1st payment was paid/.test(result.error));
});

test("saved payments can be corrected: amount, date and mode", async () => {
  const saved = { ...bill, quantity: 100, unitPrice: 400, amount: 40000, paymentStatus: "partial", paidAmount: 5000, paymentMode: "upi", payments: JSON.stringify([{ amount: 5000, date: "2026-12-06", mode: "upi" }]) };
  const changed = await save({ paymentStatus: "partial", payments: [{ amount: "6000", date: "2026-12-05", mode: "cash" }, { amount: "100", date: "2026-12-07", mode: "upi" }] }, saved);
  assert.ok(changed.ok, !changed.ok ? changed.error : "");
  assert.equal(changed.values.paidAmount, 6100);
  assert.equal(paymentsText(changed.values.payments, money, day), "1st payment: ₹6,000 on 5 Dec 2026 by Cash\n2nd payment: ₹100 on 7 Dec 2026 by UPI");
  // Corrected to more than the bill: refused.
  const tooMuch = await save({ paymentStatus: "partial", payments: [{ amount: "50000", date: "2026-12-06", mode: "upi" }] }, saved);
  assert.ok(!tooMuch.ok && /more than the total/.test(tooMuch.error));
});

test("bills paid in advance work like the labour page: the advance given, the rest still due", async () => {
  const def = getCollection("materials");
  const paid = def.fields.find((f) => f.name === "paidAmount")!;
  assert.ok(isFieldInForm(paid, { paymentStatus: "advance" }), "Amount paid is asked for an advance");
  assert.ok(!isFieldRequired(paid, { paymentStatus: "advance" }), "left empty, the whole bill was paid in advance");

  const record = async (form: Record<string, unknown>) => {
    const r = await save({ paymentStatus: "advance", paymentMode: "upi", ...form });
    assert.ok(r.ok, !r.ok ? r.error : "");
    return { ...r.values, id: "m1", projectId: "p", createdBy: "", createdAt: "", updatedAt: "" } as LedgerRecord;
  };
  const some = await record({ paidAmount: "10000" });
  assert.deepEqual([billPaid(some), balanceDue(some), billAdvance(some)], [10000, 30000, 0]);
  const [due] = unpaidBills([some], []);
  assert.deepEqual([due.status, due.paid, due.balance], ["advance", 10000, 30000]);

  const whole = await record({});
  assert.deepEqual([billPaid(whole), balanceDue(whole), billAdvance(whole)], [40000, 0, 0]);
  const over = await record({ paidAmount: "45000" });
  assert.deepEqual([billPaid(over), balanceDue(over), billAdvance(over)], [45000, 0, 5000]);
});

test("payments saved before modes per payment take the entry's mode, and older apps still save", async () => {
  const old = { ...bill, quantity: 100, unitPrice: 400, amount: 40000, paymentStatus: "partial", paidAmount: 5000, paymentMode: "upi", payments: JSON.stringify([{ amount: 5000, date: "2026-12-06" }]) };
  assert.equal(paymentsText(old.payments, money, day, old.paymentMode), "1st payment: ₹5,000 on 6 Dec 2026 by UPI");
  // An older app: rows without modes, the entry's mode picked once.
  const next = await save({ paymentStatus: "partial", paymentMode: "cash", payments: [{ amount: "5000", date: "2026-12-06" }, { amount: "4000", date: "2026-12-07" }] }, old);
  assert.ok(next.ok, !next.ok ? next.error : "");
  assert.equal(paymentsText(next.values.payments, money, day), "1st payment: ₹5,000 on 6 Dec 2026 by UPI\n2nd payment: ₹4,000 on 7 Dec 2026 by Cash");
});

test("materials: unit and price per unit are optional; the total is typed when there's no price", async () => {
  const def = getCollection("materials");
  const total = def.fields.find((f) => f.name === "totalAmount")!;
  const amount = def.fields.find((f) => f.name === "amount")!;
  assert.equal(def.fields.find((f) => f.name === "unit")!.required, undefined);
  assert.equal(def.fields.find((f) => f.name === "unitPrice")!.required, undefined);

  // Price per unit given: the total is worked out (shown, not typed or stored).
  assert.ok(isFilledIn(total, bill));
  assert.ok(isFieldInForm(total, bill));
  assert.equal(isFieldRequired(total, bill), false);
  const priced = await save({ paymentStatus: "paid", paymentMode: "upi", totalAmount: "1" });
  assert.ok(priced.ok);
  assert.equal(priced.values.amount, 40000);
  assert.equal(priced.values.totalAmount, undefined);

  // No price: the typed total is the total.
  const noPrice = { ...bill, unit: "", unitPrice: "" };
  assert.equal(isFieldRequired(total, noPrice), true);
  assert.equal(computeField(def, amount, { ...noPrice, totalAmount: "12,500" }), 12500);
  const typed = await save({ unit: "", unitPrice: "", totalAmount: "12500", paymentStatus: "paid", paymentMode: "cash" });
  assert.ok(typed.ok, !typed.ok ? typed.error : "");
  assert.equal(typed.values.amount, 12500);
  assert.equal(typed.values.unitPrice, undefined);

  const neither = await save({ unitPrice: "", paymentStatus: "paid", paymentMode: "cash" });
  assert.ok(!neither.ok && /total amount, or the quantity and price per unit/.test(neither.error));
});

test("materials: a sub-category shows with the material, and quantity can be left out", async () => {
  const def = getCollection("materials");
  const wood = await save({ category: "wood", woodType: "teak", paymentStatus: "paid", paymentMode: "cash" });
  assert.ok(wood.ok);
  assert.equal(wood.values.woodType, "teak");
  assert.equal(choiceLabel(def, def.fields.find((f) => f.name === "category")!, wood.values), "Wood / plywood: Teak");
  // Only the chosen material's sub-category is kept.
  const cement = await save({ woodType: "teak", paymentStatus: "paid", paymentMode: "cash" });
  assert.ok(cement.ok);
  assert.equal(cement.values.woodType, undefined);
  assert.equal((await save({ category: "wood", woodType: "gold", paymentStatus: "paid", paymentMode: "cash" })).ok, false);

  const noQuantity = await save({ category: "paint", paintType: "primer", quantity: "", unitPrice: "", totalAmount: "8,400", paymentStatus: "paid", paymentMode: "upi" });
  assert.ok(noQuantity.ok, !noQuantity.ok ? noQuantity.error : "");
  assert.equal(noQuantity.values.quantity, undefined);
  assert.equal(noQuantity.values.amount, 8400);
  const priceOnly = await save({ quantity: "", paymentStatus: "paid", paymentMode: "upi" });
  assert.ok(!priceOnly.ok && /total amount, or the quantity and price per unit/.test(priceOnly.error));
});
