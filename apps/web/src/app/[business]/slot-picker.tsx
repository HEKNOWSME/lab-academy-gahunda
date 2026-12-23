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

/** Prototype: it works with a mouse. Lab 5 makes it work for everybody. */
export function SlotPicker({ zone, slots, chosen, onChoose }: SlotPickerProps) {
  return (
    <div className="grid gap-2">
      <p className="mb-2 text-sm text-quiet">Times in {zone}</p>
      <input type="hidden" name="startsAt" value={chosen ?? ''} />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {slots.map((s, i) => (
          <div key={i} onClick={() => onChoose(s.startsAt)} className={`grid min-h-12 cursor-pointer place-items-center rounded-xl border border-line ${chosen === s.startsAt ? 'bg-brand text-on-brand' : 'bg-card'}`}>
            {s.label}
          </div>
        ))}
      </div>
    </div>
  );
}
