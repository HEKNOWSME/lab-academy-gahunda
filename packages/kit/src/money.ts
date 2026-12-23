/** Digits after the point in the currency's smallest unit in use. */
const MINOR_DIGITS = { RWF: 0, USD: 2 } as const;
export type CurrencyCode = keyof typeof MINOR_DIGITS;
export interface Amount {
  amount: number;
  currency: CurrencyCode;
}

export function money(amount: number, currency: CurrencyCode): Amount {
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Money is a whole number of the smallest unit, not ${amount}`);
  return { amount, currency };
}

export function add(...amounts: [Amount, ...Amount[]]): Amount {
  const [{ currency }] = amounts;
  if (amounts.some((a) => a.currency !== currency)) throw new TypeError('Cannot add two currencies: convert first');
  return money(amounts.reduce((sum, a) => sum + a.amount, 0), currency);
}

/** A percentage, rounded half up to the smallest unit: 30 % of RWF 12,500 is RWF 3,750. */
export function percentOf(value: Amount, percent: number): Amount {
  return money(Math.round((value.amount * percent) / 100), value.currency);
}

/** Splits without losing or inventing a franc: the first shares take the remainder. */
export function split(value: Amount, parts: number): Amount[] {
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError('Split into one part or more');
  const base = Math.trunc(value.amount / parts);
  const rest = value.amount - base * parts;
  return Array.from({ length: parts }, (_, i) => money(base + (i < Math.abs(rest) ? Math.sign(rest) : 0), value.currency));
}

export function formatMoney(value: Amount, locale = 'en-RW'): string {
  const digits = MINOR_DIGITS[value.currency];
  return new Intl.NumberFormat(locale, { style: 'currency', currency: value.currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(
    value.amount / 10 ** digits,
  );
}
