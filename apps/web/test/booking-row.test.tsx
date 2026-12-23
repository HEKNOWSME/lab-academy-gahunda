/** @module-tag lab8 */
import type { StaffBooking } from '@gahunda/contract';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingRow } from '@/app/staff/[business]/booking-row';

const { api, refresh } = vi.hoisted(() => ({ api: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@/lib/session', () => ({ sessionHeaders: async () => ({ cookie: 'gahunda_session=t' }) }));
vi.mock('next/cache', () => ({ refresh }));
beforeEach(() => {
  api.mockReset();
  refresh.mockReset();
});

const id = '01938f5e-0000-7000-8000-000000000001';
const money = { amount: 5000, currency: 'RWF' as const };
const booking: StaffBooking = { id, resourceId: id, reference: 'K7M2QX', status: 'CONFIRMED', startsAt: '2027-01-05T07:00:00.000Z', endsAt: '2027-01-05T07:30:00.000Z', serviceName: 'Consultation', resourceName: 'Dr Eric', price: money, deposit: null, expiresAt: null, payment: null, files: [], customerName: 'Aline', customerPhone: '+250788123456', note: '' };
const refused = { ok: false, problem: { type: 'about:blank', title: 'No', status: 409, code: 'ILLEGAL_TRANSITION', detail: 'Someone changed this booking a moment ago' } };

describe('the row', () => {
  it('shows the new state at once, before the server has answered', async () => {
    let answer!: (result: unknown) => void;
    api.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<ul><BookingRow business="ineza-clinic" booking={booking} time="09:00" /></ul>);
    expect(screen.getByText('Expected')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Arrived' }));
    expect(await screen.findByText('Here')).toBeTruthy();
    answer({ ok: true, data: booking });
  });

  it('goes back and says why when the server refuses', async () => {
    api.mockResolvedValue(refused);
    render(<ul><BookingRow business="ineza-clinic" booking={booking} time="09:00" /></ul>);
    await userEvent.click(screen.getByRole('button', { name: 'Arrived' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Someone changed this booking a moment ago');
    expect(screen.getByText('Expected')).toBeTruthy();
  });
});

describe('the action behind it', () => {
  it('is a public address: what does not fit never reaches the API', async () => {
    const { setStatus } = await import('@/app/staff/[business]/actions');
    for (const [business, row, status] of [['../auth', id, 'DONE'], ['ineza-clinic', '../../remera-five', 'DONE'], ['ineza-clinic', id, 'FREE']]) {
      expect((await setStatus(business!, row!, status as 'DONE')).error).toBeTruthy();
    }
    expect(api).not.toHaveBeenCalled();
  });

  it('draws the page again, also after a refusal: then the list was old', async () => {
    const { setStatus } = await import('@/app/staff/[business]/actions');
    api.mockResolvedValue(refused);
    expect(await setStatus('ineza-clinic', id, 'ARRIVED')).toEqual({ error: 'Someone changed this booking a moment ago' });
    expect(refresh).toHaveBeenCalledOnce();
  });
});
