/** Due entries: no payment mode needed until money is paid, then they work like part-paid ones. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { getCollection, isFieldInForm, isFieldRequired, paymentRowsFor, withFormChange } from "@/lib/collections";
import { parseRecord } from "@/lib/validation";

const FORMS = {
  materials: { date: "2026-12-01", category: "cement", unit: "bag", quantity: "100", unitPrice: "400" },
  transport: { date: "2026-12-01", vehicle: "jcb", chargeType: "full", fullAmount: "40000" },
  workers: { date: "2026-12-01", workerType: "team", name: "Team", trade: "mason", amount: "40000" },
} as const;
const save = (collection: keyof typeof FORMS, form: Record<string, unknown>) => parseRecord(collection, { ...FORMS[collection], ...form }, async () => true);
const rows = (...list: [string, string][]) => JSON.stringify([...list.map(([amount, date]) => ({ amount, date })), { amount: "", date: "2026-12-09" }]);

for (const collection of Object.keys(FORMS) as (keyof typeof FORMS)[]) {
  const paidField = collection === "workers" ? "amountPaid" : "paidAmount";
  const field = (name: string) => getCollection(collection).fields.find((f) => f.name === name)!;

  test(`${collection}: Due can be saved without a payment mode; other statuses can't`, async () => {
    const due = await save(collection, { paymentStatus: "due", paymentMode: "", payments: rows() });
    assert.ok(due.ok);
    assert.equal(due.values.paymentStatus, "due");
    assert.equal(due.values.paymentMode, undefined);
    assert.equal(due.values.payments, undefined);
    for (const paymentStatus of ["paid", "advance", "partial"]) {
      const result = await save(collection, { paymentStatus, paymentMode: "", payments: rows(["1000", "2026-12-02"]) });
      assert.ok(!result.ok && /Payment mode is required|how the 1st payment was paid/.test(result.error), paymentStatus);
    }
  });

  test(`${collection}: paying on a Due entry needs a mode, then makes it Part paid or Paid`, async () => {
    const payments = rows(["15,000", "2026-12-05"]);
    const noMode = await save(collection, { paymentStatus: "due", payments });
    assert.ok(!noMode.ok && /how the 1st payment was paid/.test(noMode.error));

    const part = await save(collection, { paymentStatus: "due", paymentMode: "cash", payments });
    assert.ok(part.ok);
    assert.equal(part.values.paymentStatus, "partial");
    assert.equal(part.values[paidField], 15000);
    assert.equal(part.values.paymentMode, "cash");

    const full = await save(collection, { paymentStatus: "due", paymentMode: "upi", payments: rows(["40000", "2026-12-05"]) });
    assert.ok(full.ok);
    assert.equal(full.values.paymentStatus, "paid");

    assert.equal((await save(collection, { paymentStatus: "due", paymentMode: "upi", payments: rows(["50000", "2026-12-05"]) })).ok, false, "more than the total");
    assert.equal((await save(collection, { paymentStatus: "due", paymentMode: "upi", payments: rows(["500", ""]) })).ok, false, "no date");
  });

  test(`${collection}: a Due entry offers a payment row (bills from the start, workers when edited)`, () => {
    const values = { paymentStatus: "due", payments: paymentRowsFor(undefined, "2026-12-08") };
    const bill = collection !== "workers";
    assert.equal(isFieldInForm(field("payments"), values), bill);
    assert.equal(isFieldInForm(field("payments"), values, true), true);
    // Bills: the mode is chosen on the payment row, so there's no separate payment mode on a Due entry.
    assert.equal(isFieldInForm(field("paymentMode"), values), !bill);
    assert.equal(isFieldRequired(field("paymentMode"), values), false);
    assert.equal(isFieldRequired(field("paymentMode"), { ...values, payments: rows(["5", "2026-12-05"]) }), true);
  });
}

test("choosing Due clears the payment mode, unless something has been paid", () => {
  const start = { paymentStatus: "paid", paymentMode: "upi", payments: rows() };
  assert.equal(withFormChange(start, "paymentStatus", "due").paymentMode, "");
  assert.equal(withFormChange({ ...start, payments: rows(["5", "2026-12-05"]) }, "paymentStatus", "due").paymentMode, "upi");
  const chosen = withFormChange({ ...start, paymentStatus: "due" }, "paymentMode", "cash");
  assert.equal(withFormChange(chosen, "paymentStatus", "due").paymentMode, "cash", "a mode picked on a Due entry stays");
});

test("an older app's Amount paid on a Due worker isn't lost", async () => {
  const result = await save("workers", { paymentStatus: "due", paymentMode: "cash", amountPaid: "5000" });
  assert.ok(result.ok);
  assert.equal(result.values.amountPaid, 5000);
  assert.equal(result.values.paymentStatus, "partial");
});
