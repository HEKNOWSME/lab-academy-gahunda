'use client';

import type { Board } from '@gahunda/contract';
import { useBoard } from '@/lib/use-board';

/** Read from across a room, and by a screen reader: numbers first, no names. */
export function LiveBoard({ business, initial }: { business: string; initial: Board }) {
  const { board, live } = useBoard(business, initial);
  return (
    <div className="grid gap-10">
      <section aria-labelledby="now" className="grid gap-3">
        <h2 id="now" className="text-2xl font-semibold">
          Please come in
        </h2>
        <ul aria-live="polite" className="grid gap-3">
          {board.called.length === 0 && <li className="rounded-2xl border border-dashed border-line p-6 text-lg text-quiet">Nobody is called yet.</li>}
          {board.called.map((c) => (
            <li key={c.number} className="flex flex-wrap items-center justify-between gap-x-6 rounded-2xl bg-brand p-5 text-on-brand sm:p-6">
              <span className="text-6xl font-semibold tabular-nums sm:text-8xl">{c.number}</span>
              <span className="text-2xl font-medium sm:text-4xl">{c.place}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="next" className="grid gap-3">
        <h2 id="next" className="text-2xl font-semibold">
          Next
        </h2>
        {board.waiting.length === 0 ? (
          <p className="text-lg text-quiet">Nobody is waiting.</p>
        ) : (
          <ol className="flex flex-wrap gap-2">
            {board.waiting.map((n) => (
              <li key={n} className="grid min-h-16 min-w-16 place-items-center rounded-2xl border border-line bg-card px-4 text-3xl font-semibold tabular-nums">
                {n}
              </li>
            ))}
          </ol>
        )}
        <p className="text-quiet">People with a booking keep the turn of their time, so numbers can be out of order.</p>
      </section>
      {/* An old number shown as if it were new sends somebody home: say that we do not know. */}
      {!live && (
        <p role="alert" className="rounded-2xl border border-alert px-4 py-3 text-lg text-alert">
          The connection is lost, so this may be out of date. Trying again…
        </p>
      )}
    </div>
  );
}
