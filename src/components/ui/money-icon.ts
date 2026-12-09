import { Banknote, DollarSign, Euro, IndianRupee, JapaneseYen, PoundSterling, type LucideIcon } from "lucide-react";
import { getCurrency } from "@/lib/currency";

/** The coin icon for money tiles: ₹, $, €, £ or ¥, and a banknote for the rest. */
export function moneyIcon(currencyCode: string | undefined): LucideIcon {
  const { code, symbol } = getCurrency(currencyCode);
  if (code === "INR") return IndianRupee;
  if (code === "EUR") return Euro;
  if (code === "GBP") return PoundSterling;
  if (code === "JPY") return JapaneseYen;
  if (symbol.endsWith("$")) return DollarSign;
  return Banknote;
}
