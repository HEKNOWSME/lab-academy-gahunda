import type { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';

/** For your computer only: every seeded person signs in with it. */
export const SEED_PASSWORD = 'gahunda-local-only';

const everyDay = (days: number[], opens: string, closes: string) => days.map((weekday) => ({ weekday, opens, closes }));

const BUSINESSES = [
  {
    slug: 'ineza-clinic',
    name: 'Ineza Clinic',
    about: 'A health centre in Kimironko. Fictional.',
    queue: true,
    assistant: true,
    slotMinutes: 30,
    noticeMinutes: 60,
    hours: [...everyDay([1, 2, 3, 4, 5], '08:00', '12:00'), ...everyDay([1, 2, 3, 4, 5], '13:00', '17:00'), ...everyDay([6], '08:00', '12:00')],
    resources: ['Nurse Diane', 'Dr Eric'],
    services: [
      { name: 'Consultation', minutes: 30, priceAmount: 5_000, by: ['Dr Eric'] },
      { name: 'Vaccination', minutes: 15, priceAmount: 2_000, by: ['Nurse Diane', 'Dr Eric'] },
    ],
    people: [
      { email: 'grace@ineza.example', name: 'Grace', role: 'OWNER' },
      { email: 'diane@ineza.example', name: 'Diane', role: 'STAFF' },
    ],
  },
  {
    slug: 'remera-five',
    name: 'Remera Five',
    about: 'Two 5-a-side pitches, open late. Fictional.',
    slotMinutes: 60,
    noticeMinutes: 0,
    hours: everyDay([1, 2, 3, 4, 5, 6, 7], '06:00', '22:00'),
    resources: ['Pitch A', 'Pitch B'],
    services: [{ name: 'One hour', minutes: 60, priceAmount: 25_000, by: ['Pitch A', 'Pitch B'] }],
    people: [{ email: 'patrick@remera.example', name: 'Patrick', role: 'OWNER' }],
  },
  {
    slug: 'studio-nyota',
    name: 'Studio Nyota',
    about: 'Braids, cuts and colour in Nyamirambo. Fictional.',
    assistant: true,
    slotMinutes: 30,
    noticeMinutes: 120,
    hours: everyDay([2, 3, 4, 5, 6], '09:00', '19:00'),
    resources: ['Aline', 'Keza'],
    services: [
      { name: 'Cut', minutes: 45, priceAmount: 8_000, by: ['Aline', 'Keza'] },
      { name: 'Box braids', minutes: 240, priceAmount: 35_000, depositAmount: 10_000, by: ['Keza'] },
    ],
    people: [{ email: 'keza@nyota.example', name: 'Keza', role: 'MANAGER' }],
  },
] as const;

/** Replaces everything with the three businesses of the course. Needs the owner's connection: the API may not delete bookings. */
export async function seed(prisma: PrismaClient, passwordHash?: string): Promise<void> {
  await prisma.rateLimit.deleteMany();
  await prisma.assistantDay.deleteMany();
  await prisma.idempotencyKey.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.business.deleteMany();
  await prisma.user.deleteMany();
  // Slow on purpose, so once is enough for everybody.
  passwordHash ??= await hashPassword(SEED_PASSWORD);
  for (const { hours, resources, services, people, ...business } of BUSINESSES) {
    const { id: businessId } = await prisma.business.create({ data: { ...business, timeZone: 'Africa/Kigali', currency: 'RWF', hours: { create: [...hours] } } });
    const ids = new Map<string, string>();
    for (const name of resources) ids.set(name, (await prisma.resource.create({ data: { businessId, name } })).id);
    for (const { by, ...service } of services) {
      const { id: serviceId } = await prisma.service.create({ data: { businessId, ...service } });
      await prisma.serviceResource.createMany({ data: by.map((name) => ({ businessId, serviceId, resourceId: ids.get(name)! })) });
    }
    for (const { role, ...person } of people) {
      await prisma.user.create({ data: { ...person, passwordHash, memberships: { create: { businessId, role } } } });
    }
  }
}
