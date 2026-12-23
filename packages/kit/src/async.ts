/** Waits, and stops waiting at once when the signal aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Gives the work a deadline, and tells it to stop: a timeout that only stops waiting leaves the work running. */
export async function withTimeout<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = AbortSignal.timeout(ms);
  let onAbort: () => void;
  const late = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([work(signal), late]);
  } finally {
    signal.removeEventListener('abort', onAbort!);
  }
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

/** Tries again with "full jitter": a random wait up to a doubling ceiling, so clients do not return in one wave. */
export async function retry<T>(work: (attempt: number) => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 3, baseMs = 100, maxMs = 5_000, when = () => true, signal, random = Math.random } = options;
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await work(attempt);
    } catch (error) {
      if (attempt >= attempts || !when(error)) throw error;
      await sleep(random() * Math.min(maxMs, baseMs * 2 ** (attempt - 1)), signal);
    }
  }
}

/** Runs at most `max` jobs at a time; the results keep the order of the items. The first failure stops new starts. */
export async function mapLimit<T, R>(items: readonly T[], max: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (!Number.isInteger(max) || max < 1) throw new RangeError('Run one job at a time or more');
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        results[i] = await work(items[i]!, i);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(max, items.length) }, worker));
  return results;
}
