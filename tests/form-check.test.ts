/** A missing or wrong box is found before saving, so its message can be shown right at that box. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { getCollection } from "@/lib/collections";
import { fieldForMessage, formProblem } from "@/lib/form-check";

const materials = getCollection("materials");
const transport = getCollection("transport");
const ok = { date: "2026-12-10", category: "cement", totalAmount: "4000", paymentMode: "upi", paymentStatus: "paid" };

test("a correct material has no problem", () => {
  assert.equal(formProblem(materials, ok, false), null);
});

test("each missing box is named at its own field", () => {
  assert.deepEqual(formProblem(materials, { ...ok, category: "" }, false), { field: "category", message: "Choose the material." });
  assert.deepEqual(formProblem(materials, { ...ok, totalAmount: "" }, false)?.field, "totalAmount");
  assert.deepEqual(formProblem(materials, { ...ok, paymentMode: "" }, false), { field: "paymentMode", message: "Choose the payment mode." });
  assert.deepEqual(formProblem(materials, { ...ok, category: "other", otherName: "" }, false), { field: "otherName", message: "Material name is required." });
  assert.deepEqual(formProblem(transport, { date: "2026-12-10", vehicle: "jcb", chargeType: "hourly", hours: "4", ratePerHour: "", paymentMode: "cash", paymentStatus: "paid" }, false)?.field, "ratePerHour");
});

test("wrong amounts and payments are caught", () => {
  assert.equal(formProblem(materials, { ...ok, quantity: "abc" }, false)?.field, "quantity");
  const partial = { ...ok, paymentStatus: "partial", payments: JSON.stringify([{ amount: "500", date: "2026-12-10", mode: "" }]) };
  assert.deepEqual(formProblem(materials, partial, false), { field: "payments", message: "Choose how the 1st payment was paid (UPI, cash, …)." });
  assert.deepEqual(formProblem(materials, { ...ok, paymentStatus: "partial", payments: "[]" }, false), { field: "payments", message: "Enter the amount paid." });
});

test("a message from the server finds its box", () => {
  assert.equal(fieldForMessage(materials, ok, false, "Invalid quantity."), "quantity");
  assert.equal(fieldForMessage(materials, { ...ok, paymentStatus: "partial" }, false, "The payments add up to ₹5,000, more than the total of ₹4,000."), "payments");
});
