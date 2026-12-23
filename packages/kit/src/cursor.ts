/** The last row of a page, by its sort values: the next page starts after it. */
export interface Keyset {
  at: Date;
  id: string;
}

/** Prototype: the staff list counts rows instead. Lab 13 uses this, and shows why counting goes wrong. */
export function encodeCursor(row: Keyset): string {
  return JSON.stringify(row);
}

export function decodeCursor(cursor: string): Keyset | null {
  return JSON.parse(cursor) as Keyset;
}
