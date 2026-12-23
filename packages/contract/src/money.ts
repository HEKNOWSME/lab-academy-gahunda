import { z } from 'zod';

/** RWF has no minor unit in use; a USD amount is counted in cents. */
export const CURRENCIES = ['RWF', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Money is a whole number of the currency's smallest unit. Never a float. */
export const MoneySchema = z.object({ amount: z.int(), currency: z.enum(CURRENCIES) });
export type Money = z.infer<typeof MoneySchema>;
