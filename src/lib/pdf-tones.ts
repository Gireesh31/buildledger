/**
 * Colours for amounts and payment statuses in the PDFs (website and app): money still owed in red, money paid in
 * green, an advance in yellow, and each payment status in the colour of what it means. Same values as the
 * status tokens in globals.css (--status-critical, --status-good, --status-warning).
 */
export type Tone = "due" | "paid" | "advance";

export const TONE_RGB: Record<Tone, [number, number, number]> = { due: [180, 35, 24], paid: [30, 122, 70], advance: [192, 138, 18] };
export const TONE_HEX: Record<Tone, string> = { due: "#b42318", paid: "#1e7a46", advance: "#c08a12" };

/** A payment status's colour: Paid green, Paid in advance yellow, Due and Part paid (money still owed) red. */
export function statusTone(label: string): Tone | undefined {
  if (label === "Paid") return "paid";
  if (label === "Paid in advance") return "advance";
  if (label === "Due" || label === "Part paid") return "due";
  return undefined;
}

/** A table cell's colour, from its column heading and its text ("-" and empty cells stay plain). */
export function cellTone(heading: string, text: string): Tone | undefined {
  const value = text.trim();
  if (!value || value === "-") return undefined;
  const h = heading.toLowerCase();
  if (h.includes("status")) return statusTone(value);
  if (/advance/i.test(value)) return "advance";
  if (/^(balance due|due)\b/.test(h)) return value === "Paid" ? "paid" : "due";
  if (/^(amount paid|paid)\b/.test(h) || h === "payments") return "paid";
  return undefined;
}

/** A summary line's colour: what's been paid out in green, what's still owed in red. */
export function summaryTone(label: string): Tone | undefined {
  if (/^paid out/i.test(label)) return "paid";
  if (/^(owed|unpaid)/i.test(label)) return "due";
  return undefined;
}

/** One payment for the payments column, its parts kept apart so they line up one under another. */
export interface PaymentLine {
  nth: string;
  amount: string;
  date: string;
  mode: string;
}

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
