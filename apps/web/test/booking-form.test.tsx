/** @module-tag lab6 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { book, type BookState } from '@/app/[business]/actions';
import { BookingForm } from '@/app/[business]/booking-form';

vi.mock('@/app/[business]/actions', () => ({ book: vi.fn() }));
const action = vi.mocked(book);
beforeEach(() => action.mockReset());

const slots = [{ startsAt: '2027-01-05T07:00:00.000Z', label: '09:00' }];
const form = (key = 'key-of-this-form') => <BookingForm business="ineza-clinic" service="s1" zone="Kigali" slots={slots} chosen={slots[0]!.startsAt} idempotencyKey={key} />;
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });
const refuse = (over: Partial<NonNullable<BookState['problem']>>): BookState => ({ problem: { type: 'about:blank', title: 'Some fields need another look', status: 400, code: 'VALIDATION', ...over } });
async function send() {
  await userEvent.type(box(/name/i), 'Aline');
  await userEvent.type(box(/phone/i), '12');
  await userEvent.click(screen.getByRole('button', { name: 'Book' }));
}

it('puts the message at the field it is about, and keeps what was typed', async () => {
  action.mockResolvedValue(refuse({ errors: [{ path: 'customerPhone', message: 'Write the number with its country code' }] }));
  render(form());
  await send();
  await screen.findByText('Write the number with its country code');
  const phone = box(/phone/i);
  expect(phone.getAttribute('aria-invalid')).toBe('true');
  // Read out together with the field.
  expect(document.getElementById(phone.getAttribute('aria-describedby') ?? '')?.textContent).toContain('country code');
  expect(box(/name/i).getAttribute('aria-invalid')).toBeNull();
  expect([box(/name/i).value, phone.value]).toEqual(['Aline', '12']);
});

it('says what went wrong with the booking as a whole', async () => {
  action.mockResolvedValue(refuse({ code: 'SLOT_TAKEN', title: 'Someone just booked this time', detail: 'Choose another time' }));
  render(form());
  await send();
  expect((await screen.findByRole('alert')).textContent).toMatch(/Someone just booked this time.*Choose another time/);
});

it('cannot be sent twice while it is on its way', async () => {
  let answer!: (state: BookState) => void;
  action.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  render(form());
  await send();
  const button = screen.getByRole<HTMLButtonElement>('button');
  expect(button.disabled).toBe(true);
  await userEvent.click(button);
  expect(action).toHaveBeenCalledOnce();
  answer({});
  await expect.poll(() => button.disabled).toBe(false);
});

it('stays the same booking when the page is drawn again', async () => {
  action.mockResolvedValue(refuse({}));
  const { rerender } = render(form());
  // The server makes a new key each time it draws the page. A retry must not become a second booking.
  rerender(form('another-key'));
  await send();
  const sent = action.mock.calls[0]![1];
  expect(Object.fromEntries(sent)).toMatchObject({ business: 'ineza-clinic', serviceId: 's1', startsAt: slots[0]!.startsAt, customerName: 'Aline', key: 'key-of-this-form' });
});
