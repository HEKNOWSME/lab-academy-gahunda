/** @module-tag lab4 */
import { describe, expect, it } from 'vitest';
import { BOOKING_STATUSES, BOOKING_TRANSITIONS, CreateBookingSchema, PERMISSIONS, PhoneSchema, roleCan, ROLES, SignInSchema, canBecome } from './index.js';

const booking = {
  customerName: ' Aline ',
  customerPhone: '0788 123 456',
  serviceId: '01938f5e-0000-7000-8000-000000000001',
  startsAt: '2027-01-05T09:00:00+02:00',
};

describe('booking contract', () => {
  it('cleans what people type', () => {
    expect(CreateBookingSchema.parse(booking)).toMatchObject({ customerName: 'Aline', customerPhone: '+250788123456', note: '' });
    expect(PhoneSchema.parse('+32 (470) 12-34-56')).toBe('+32470123456');
  });

  it('refuses a time without an offset, an empty name and a number without a country', () => {
    expect(CreateBookingSchema.safeParse({ ...booking, startsAt: '2027-01-05T09:00:00' }).success).toBe(false);
    expect(CreateBookingSchema.safeParse({ ...booking, customerName: '  ' }).success).toBe(false);
    expect(PhoneSchema.safeParse('470123456').success).toBe(false);
  });
});

describe('booking states', () => {
  it('reach an end from everywhere, and leave it never', () => {
    const ends = BOOKING_STATUSES.filter((s) => BOOKING_TRANSITIONS[s].length === 0);
    expect(ends).toEqual(['DONE', 'NO_SHOW', 'CANCELLED']);
    for (const start of BOOKING_STATUSES) {
      const seen = new Set([start]);
      for (const s of seen) for (const next of BOOKING_TRANSITIONS[s]) seen.add(next);
      expect([...seen].some((s) => ends.includes(s))).toBe(true);
    }
    expect(canBecome('CANCELLED', 'CONFIRMED')).toBe(false);
  });
});

describe('access', () => {
  it('gives the owner everything and staff no management', () => {
    expect(PERMISSIONS.every((p) => roleCan('OWNER', p))).toBe(true);
    expect(roleCan('STAFF', 'members:write')).toBe(false);
    for (const role of ROLES) expect(roleCan(role, 'bookings:read')).toBe(true);
  });
  it('signs in with a tidy email', () => {
    expect(SignInSchema.parse({ email: ' Owner@Ineza.example ', password: 'x' }).email).toBe('owner@ineza.example');
  });
});
