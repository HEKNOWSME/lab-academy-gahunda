'use client';

export interface Slot {
  startsAt: string;
  /** The time on the clock of the business, like "09:00". */
  label: string;
}
export interface SlotPickerProps {
  zone: string;
  slots: Slot[];
  chosen?: string;
  onChoose: (startsAt: string) => void;
}

/** Radio buttons, so the arrow keys, screen readers and forms without JavaScript work with no code of ours. */
export function SlotPicker({ zone, slots, chosen, onChoose }: SlotPickerProps) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm text-quiet">Times in {zone}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {slots.map((s) => (
          <label
            key={s.startsAt}
            className="grid min-h-12 cursor-pointer place-items-center rounded-xl border border-line bg-card tabular-nums hover:border-brand has-checked:border-brand has-checked:bg-brand has-checked:font-semibold has-checked:text-on-brand has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
          >
            <input type="radio" name="startsAt" value={s.startsAt} required checked={chosen === s.startsAt} onChange={() => onChoose(s.startsAt)} className="sr-only" />
            {s.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
