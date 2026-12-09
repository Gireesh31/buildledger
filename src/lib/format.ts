import { DEFAULT_CURRENCY, getCurrency, type Currency } from "@/lib/currency";

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
// Made once and reused: toLocaleDateString builds a new one every time, which is slow on phones.
const dayMonthYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
const monthYear = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" });

const groupers = new Map<string, Intl.NumberFormat>();

/** 12,34,567 or 1,234,567 with exactly `decimals` digits after the point (0 hides them). */
function grouped(value: number, grouping: Currency["grouping"], decimals: number, minDecimals = 0): string {
  const key = `${grouping}:${minDecimals}:${decimals}`;
  let format = groupers.get(key);
  if (!format) {
    format = new Intl.NumberFormat(grouping === "indian" ? "en-IN" : "en-US", { minimumFractionDigits: minDecimals, maximumFractionDigits: decimals });
    groupers.set(key, format);
  }
  return format.format(value);
}

/** "₹" sits against the number; a letter symbol ("AED", "KSh") gets a space. */
function withSymbol(symbol: string, digits: string, negative: boolean): string {
  return `${negative ? "-" : ""}${symbol}${/[A-Za-z]$/.test(symbol) ? " " : ""}${digits}`;
}

/** ₹12,34,567 / $1,234,567 in the project's currency (rupees when none is given). */
export function formatMoney(value: number | undefined, currencyCode: string = DEFAULT_CURRENCY, precise = false): string {
  const currency = getCurrency(currencyCode);
  const amount = value ?? 0;
  const decimals = precise ? currency.decimals : 0;
  return withSymbol(currency.symbol, grouped(Math.abs(amount), currency.grouping, decimals, decimals), amount < 0);
}

/** ₹12.3L / ₹1.2Cr, or $12.3K / $1.2M, for compact displays like chart axes. */
export function formatMoneyCompact(value: number, currencyCode: string = DEFAULT_CURRENCY): string {
  const { symbol, grouping } = getCurrency(currencyCode);
  const abs = Math.abs(value);
  const steps: [number, string][] =
    grouping === "indian" ? [[1e7, "Cr"], [1e5, "L"], [1e3, "K"]] : [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  const [size, suffix] = steps.find(([step]) => abs >= step) ?? [1, ""];
  return withSymbol(symbol, `${trim(abs / size)}${suffix}`, value < 0);
}

/** An amount without its symbol, grouped for the currency (for "Amount (USD)" columns). */
export function formatMoneyDigits(value: number, currencyCode: string = DEFAULT_CURRENCY, precise = true): string {
  const currency = getCurrency(currencyCode);
  const decimals = precise ? currency.decimals : 0;
  return (value < 0 ? "-" : "") + grouped(Math.abs(value), currency.grouping, decimals, decimals);
}

/** ₹12,34,567 (Indian digit grouping). Rupee projects; others use formatMoney. */
export function formatINR(value: number | undefined, precise = false): string {
  return formatMoney(value, "INR", precise);
}

/** ₹12.3L / ₹1.2Cr for compact displays like chart axes. */
export function formatINRCompact(value: number): string {
  return formatMoneyCompact(value, "INR");
}

function trim(value: number) {
  return Number(value.toFixed(1)).toString();
}

export function formatNumber(value: number | undefined): string {
  return number.format(value ?? 0);
}

/** 23 Oct 2026 */
export function formatDate(value: string | undefined): string {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime())
    ? value
    : dayMonthYear.format(date);
}

/** Oct 2026, from a YYYY-MM key */
export function formatMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return monthYear.format(new Date(year, month - 1, 1));
}

/** Today's date as YYYY-MM-DD in the viewer's time zone. */
export function todayISO(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
