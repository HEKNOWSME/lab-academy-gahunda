export type CurrencyCode = 'RWF' | 'USD';
export interface Amount {
  amount: number;
  currency: CurrencyCode;
}

/** Prototype: money as any number. Lab 1 makes it exact. */
export function money(amount: number, currency: CurrencyCode): Amount {
  return { amount, currency };
}

export function add(...amounts: [Amount, ...Amount[]]): Amount {
  return money(amounts.reduce((sum, a) => sum + a.amount, 0), amounts[0].currency);
}

/** 30 % of an amount. */
export function percentOf(value: Amount, percent: number): Amount {
  return money((value.amount * percent) / 100, value.currency);
}

export function split(value: Amount, parts: number): Amount[] {
  return Array.from({ length: parts }, () => money(value.amount / parts, value.currency));
}

export function formatMoney(value: Amount, _locale = 'en-RW'): string {
  return `${value.currency} ${value.amount.toFixed(2)}`;
}
