/**
 * The currencies a project can keep its accounts in. Each project has one (Settings → Currency);
 * projects made before this choice existed are in rupees.
 *
 * Amounts are drawn from a fixed symbol and digit grouping rather than Intl's currency style, so the
 * server, every browser and the phone app print exactly the same text (their locale data differs:
 * one shows "AED 1,200", another "د.إ.‏ 1,200").
 */
export interface Currency {
  code: CurrencyCode;
  name: string;
  /** Shown before amounts and in the "Amount (…)" box on forms. */
  symbol: string;
  /** "indian" groups as 12,34,567 and shortens to L / Cr; "western" as 1,234,567 and K / M / B. */
  grouping: "indian" | "western";
  /** Digits after the point when an amount is shown exactly (yen has none). */
  decimals: number;
}

export const currencies = [
  { code: "INR", name: "Indian rupee", symbol: "₹", grouping: "indian", decimals: 2 },
  { code: "USD", name: "US dollar", symbol: "$", grouping: "western", decimals: 2 },
  { code: "EUR", name: "Euro", symbol: "€", grouping: "western", decimals: 2 },
  { code: "GBP", name: "British pound", symbol: "£", grouping: "western", decimals: 2 },
  { code: "AED", name: "UAE dirham", symbol: "AED", grouping: "western", decimals: 2 },
  { code: "SAR", name: "Saudi riyal", symbol: "SAR", grouping: "western", decimals: 2 },
  { code: "QAR", name: "Qatari riyal", symbol: "QAR", grouping: "western", decimals: 2 },
  { code: "SGD", name: "Singapore dollar", symbol: "S$", grouping: "western", decimals: 2 },
  { code: "MYR", name: "Malaysian ringgit", symbol: "RM", grouping: "western", decimals: 2 },
  { code: "AUD", name: "Australian dollar", symbol: "A$", grouping: "western", decimals: 2 },
  { code: "CAD", name: "Canadian dollar", symbol: "C$", grouping: "western", decimals: 2 },
  { code: "NZD", name: "New Zealand dollar", symbol: "NZ$", grouping: "western", decimals: 2 },
  { code: "ZAR", name: "South African rand", symbol: "R", grouping: "western", decimals: 2 },
  { code: "LKR", name: "Sri Lankan rupee", symbol: "LKR", grouping: "western", decimals: 2 },
  { code: "NPR", name: "Nepalese rupee", symbol: "NPR", grouping: "indian", decimals: 2 },
  { code: "BDT", name: "Bangladeshi taka", symbol: "৳", grouping: "indian", decimals: 2 },
  { code: "PKR", name: "Pakistani rupee", symbol: "PKR", grouping: "indian", decimals: 2 },
  { code: "KES", name: "Kenyan shilling", symbol: "KSh", grouping: "western", decimals: 2 },
  { code: "NGN", name: "Nigerian naira", symbol: "₦", grouping: "western", decimals: 2 },
  { code: "JPY", name: "Japanese yen", symbol: "¥", grouping: "western", decimals: 0 },
] as const;

export type CurrencyCode = (typeof currencies)[number]["code"];

/** Projects without a currency (all of them, before this setting) are in rupees. */
export const DEFAULT_CURRENCY: CurrencyCode = "INR";

const byCode = new Map<string, Currency>(currencies.map((c) => [c.code, c]));

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && byCode.has(value);
}

/** The currency for a code; unknown or missing codes fall back to rupees. */
export function getCurrency(code: string | undefined | null): Currency {
  return byCode.get(code ?? "") ?? byCode.get(DEFAULT_CURRENCY)!;
}

/** "US dollar ($)", for pickers. */
export function currencyLabel(currency: Currency): string {
  return currency.symbol === currency.code ? `${currency.name} (${currency.code})` : `${currency.name} (${currency.symbol})`;
}
