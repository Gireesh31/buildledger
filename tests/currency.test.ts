/**
 * A project's currency changes how amounts are written, never the amounts. Rupee projects (and every
 * project from before the choice existed) must look exactly as they did. Run with: npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { currencies, getCurrency, isCurrencyCode } from "@/lib/currency";
import { formatINR, formatINRCompact, formatMoney, formatMoneyCompact, formatMoneyDigits } from "@/lib/format";
import { parseProjectFields, parseRecord } from "@/lib/validation";

test("rupee amounts read the same as before", () => {
  const before = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  const beforePrecise = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
  for (const n of [0, 7, 999.5, 1234567, 45_00_000, -2500, 250.01]) {
    assert.equal(formatINR(n), before.format(n));
    assert.equal(formatINR(n, true), beforePrecise.format(n));
    assert.equal(formatMoney(n), formatINR(n), "no currency means rupees");
    assert.equal(formatMoney(n, undefined, true), formatINR(n, true));
  }
  assert.equal(formatINRCompact(1_23_00_000), "₹1.2Cr");
  assert.equal(formatINRCompact(4_50_000), "₹4.5L");
  assert.equal(formatINRCompact(12_400), "₹12.4K");
  assert.equal(formatMoneyDigits(1234567.5, "INR"), "12,34,567.50");
});

test("other currencies use their own symbol and grouping", () => {
  assert.equal(formatMoney(1234567, "USD"), "$1,234,567");
  assert.equal(formatMoney(1234.5, "EUR", true), "€1,234.50");
  assert.equal(formatMoney(1200, "AED"), "AED 1,200", "a letter symbol gets a space");
  assert.equal(formatMoney(-1200, "GBP"), "-£1,200");
  assert.equal(formatMoney(1234567, "BDT"), "৳12,34,567", "taka groups like the rupee");
  assert.equal(formatMoney(1234.56, "JPY", true), "¥1,235", "yen has no decimals");
  assert.equal(formatMoneyCompact(2_500_000, "USD"), "$2.5M");
  assert.equal(formatMoneyCompact(1_200_000_000, "EUR"), "€1.2B");
  assert.equal(formatMoneyCompact(950, "GBP"), "£950");
  assert.equal(formatMoneyDigits(1234567.5, "USD"), "1,234,567.50");
});

test("unknown codes fall back to rupees", () => {
  assert.equal(getCurrency(undefined).code, "INR");
  assert.equal(getCurrency("XYZ").code, "INR");
  assert.equal(formatMoney(100, "XYZ"), "₹100");
  assert.ok(currencies.every((c) => isCurrencyCode(c.code)));
  assert.equal(isCurrencyCode("usd"), false);
});

test("a project's currency must be one from the list", () => {
  const ok = parseProjectFields({ name: "Site", currency: "USD" }, { requireName: true });
  assert.ok(ok.ok && ok.fields.currency === "USD");
  const bad = parseProjectFields({ name: "Site", currency: "DOGE" }, { requireName: true });
  assert.equal(bad.ok, false);
  const untouched = parseProjectFields({ name: "Site" }, { requireName: true });
  assert.ok(untouched.ok && !("currency" in untouched.fields), "leaving it out keeps the saved currency");
});

test("payment errors name amounts in the project's currency", async () => {
  const team = { date: "2026-12-01", workerType: "team", name: "Tilers", trade: "mason", amount: 10000, amountPaid: 4000, paymentMode: "cash", paymentStatus: "paid" };
  const result = await parseRecord("workers", team, async () => true, "USD");
  assert.equal(result.ok, false);
  assert.match(!result.ok ? result.error : "", /\$4,000 of \$10,000/);
});
