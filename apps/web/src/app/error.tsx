'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="grid gap-3">
      <h1 className="text-2xl font-semibold">Something went wrong on our side</h1>
      <p className="text-quiet">Nothing you did is lost if you saw a reference. Try again in a minute.</p>
      <button type="button" onClick={reset} className="min-h-12 justify-self-start rounded-xl border border-line px-5 font-medium">
        Try again
      </button>
    </div>
  );
}
