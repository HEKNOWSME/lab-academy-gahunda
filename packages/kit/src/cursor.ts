/**
 * Keyset pagination: a page starts after the last row seen, by its sort values, so rows that arrive meanwhile
 * never repeat or hide a booking (an offset does both). The cursor is opaque but not secret.
 */
export interface Keyset {
  at: Date;
  id: string;
}

const ID = /^[0-9a-f-]{36}$/;

export function encodeCursor({ at, id }: Keyset): string {
  return btoa(`${at.toISOString()}|${id}`).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Null for anything that is not a cursor this function made. */
export function decodeCursor(cursor: string): Keyset | null {
  try {
    const [time, id, ...rest] = atob(cursor.replaceAll('-', '+').replaceAll('_', '/')).split('|');
    const at = new Date(time ?? '');
    return id && ID.test(id) && !rest.length && !Number.isNaN(at.getTime()) ? { at, id } : null;
  } catch {
    return null;
  }
}
