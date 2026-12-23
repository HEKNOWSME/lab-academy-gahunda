/** Prototype: it cannot be stopped. Lab 3 listens to the signal. */
export function sleep(ms: number, _signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Gives the work a deadline. */
export async function withTimeout<T>(_ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  return work(new AbortController().signal);
}

export interface RetryOptions {
  /** Tries in all, the first included. */
  attempts?: number;
  baseMs?: number;
  maxMs?: number;
  /** Which failures are worth another try. A refused card is not. */
  when?: (error: unknown) => boolean;
  signal?: AbortSignal;
  /** For tests. */
  random?: () => number;
}

/** Tries again at once, whatever went wrong. */
export async function retry<T>(work: (attempt: number) => Promise<T>, { attempts = 3 }: RetryOptions = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      if (attempt >= attempts) throw error;
    }
  }
}

/** Runs the jobs, one after the other. */
export async function mapLimit<T, R>(items: readonly T[], _max: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (const [i, item] of items.entries()) results.push(await work(item, i));
  return results;
}
