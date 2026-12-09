"use client";

import { createContext, useContext } from "react";
import { DEFAULT_CURRENCY, getCurrency } from "@/lib/currency";
import { formatMoney } from "@/lib/format";

const CurrencyContext = createContext<string>(DEFAULT_CURRENCY);

/** Set by the project layout, so forms, lists and reports inside a project show its currency. */
export function CurrencyProvider({ currency, children }: { currency?: string; children: React.ReactNode }) {
  return <CurrencyContext value={currency ?? DEFAULT_CURRENCY}>{children}</CurrencyContext>;
}

/** The open project's currency code (rupees outside a project). */
export function useCurrency(): string {
  return useContext(CurrencyContext);
}

/** Formats amounts in the open project's currency: money(1200) → "₹1,200", money(12.5, true) → "₹12.50". */
export function useMoney(): (value: number | undefined, precise?: boolean) => string {
  const currency = useCurrency();
  return (value, precise = false) => formatMoney(value, currency, precise);
}

/** The symbol shown inside amount boxes, and the left padding that keeps typed digits clear of it. */
export function useCurrencySymbol(): { symbol: string; padClass: string } {
  const { symbol } = getCurrency(useCurrency());
  return { symbol, padClass: symbol.length <= 1 ? "pl-7" : symbol.length === 2 ? "pl-9" : "pl-12" };
}
