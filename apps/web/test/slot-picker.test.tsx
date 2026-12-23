/** @module-tag lab5 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { SlotPicker, type Slot } from '@/app/[business]/slot-picker';

const slots: Slot[] = [
  { startsAt: '2027-01-05T06:00:00.000Z', label: '08:00' },
  { startsAt: '2027-01-05T07:00:00.000Z', label: '09:00' },
  { startsAt: '2027-01-05T08:00:00.000Z', label: '10:00' },
];
function Picker({ free = slots }: { free?: Slot[] }) {
  const [chosen, choose] = useState<string>();
  return (
    <form data-testid="form">
      <SlotPicker zone="Kigali" slots={free} chosen={chosen} onChoose={choose} />
    </form>
  );
}
const sent = () => new FormData(screen.getByTestId<HTMLFormElement>('form')).get('startsAt');

it('is one question with one answer, and says whose clock it is', () => {
  render(<Picker />);
  expect(screen.getByRole('group', { name: /Kigali/ })).toBeTruthy();
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  expect(sent()).toBeNull();
});

it('sends the moment, not the text on the button', async () => {
  render(<Picker />);
  await userEvent.click(screen.getByRole('radio', { name: '09:00' }));
  expect(screen.getByRole<HTMLInputElement>('radio', { name: '09:00' }).checked).toBe(true);
  expect(sent()).toBe('2027-01-05T07:00:00.000Z');
});

it('works without a mouse: Tab goes in, the arrows choose', async () => {
  render(<Picker />);
  await userEvent.tab();
  await userEvent.keyboard(' {ArrowRight}{ArrowRight}');
  expect(sent()).toBe('2027-01-05T08:00:00.000Z');
});

it('cannot be left out', () => {
  render(<Picker />);
  expect(screen.getByTestId<HTMLFormElement>('form').checkValidity()).toBe(false);
});

it('keeps the choice when an earlier time is taken by somebody else', async () => {
  const { rerender } = render(<Picker />);
  await userEvent.click(screen.getByRole('radio', { name: '10:00' }));
  rerender(<Picker free={slots.slice(1)} />);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: '10:00' }).checked).toBe(true);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: '09:00' }).checked).toBe(false);
});
