/**
 * What "done" means for each lab. `api`, `web`, `kit` and `contract` name the test files that hold its checks: only the
 * tests with the tag of the lab run. `script` is a check of its own, in labs/checks.
 */
export const labs = [
  { n: 0, title: 'Set up', build: 'Your computer or a codespace runs Gahunda', script: 'setup.js' },
  { n: 1, title: 'Types that model a business', build: 'packages/kit/src/money.ts', kit: ['kit'] },
  { n: 2, title: 'Time, the hardest data type', build: 'packages/kit/src/slots.ts', kit: ['kit'] },
  { n: 3, title: 'Async without surprises', build: 'packages/kit/src/async.ts', kit: ['kit'] },
  { n: 4, title: 'The contract', build: 'packages/contract/src/booking.ts and auth.ts', contract: ['contract'] },
  { n: 5, title: 'Components people can use', build: 'apps/web: <SlotPicker>', web: ['slot-picker'] },
  { n: 6, title: 'Data, effects and forms', build: 'apps/web: <BookingForm>', web: ['booking-form'] },
  { n: 7, title: 'The Next.js App Router', build: 'apps/web/src/lib/businesses.ts: what is cached, and for how long', script: 'shell.js' },
  { n: 8, title: 'Mutations and the stale page', build: 'apps/web: the staff day, its action and <BookingRow>', web: ['booking-row'] },
  { n: 9, title: 'A first API', build: 'apps/api/src/businesses/businesses.service.ts', api: ['booking'] },
  { n: 10, title: 'The request pipeline', build: 'apps/api/src/common/problem.ts', api: ['booking', 'access'] },
  { n: 11, title: 'Configuration, lifecycle and tests', build: 'apps/api/src/config/env.ts, and a server that stops without dropping a booking', api: ['env', 'queue'] },
  { n: 12, title: 'A schema that defends itself', build: 'A migration with the rules of the bookings table', api: ['booking'] },
  { n: 13, title: 'Queries that stay fast', build: 'The staff list, free times and packages/kit/src/cursor.ts', kit: ['kit'], api: ['booking', 'access', 'speed'] },
  { n: 14, title: 'Transactions, races and money', build: 'apps/api/src/bookings: book() and the holds', api: ['booking', 'access', 'limits'] },
  { n: 15, title: 'Sign-in done right', build: 'apps/api/src/auth: passwords, sessions and the origin check', api: ['access', 'password'] },
  { n: 16, title: 'Who may do what', build: 'The access guard, and a migration with Row-Level Security', api: ['access', 'limits'] },
  { n: 17, title: 'Attack your own app', build: 'apps/api/src/limits', api: ['limits'] },
  { n: 18, title: 'Next meets Nest', build: 'apps/web/src/lib/api.ts and visitor.ts', web: ['api'] },
  { n: 19, title: 'Files without melting the server', build: 'apps/api/src/files/files.service.ts', api: ['files'] },
  { n: 20, title: 'Live updates and work that waits', build: 'The live queue and the jobs table', api: ['queue', 'messages', 'files'] },
  { n: 21, title: 'Payments and webhooks', build: 'apps/api/src/payments and the webhook signature', api: ['payments'] },
  { n: 22, title: 'Tests that catch real bugs', build: 'packages/kit/src/weekly.test.ts', script: 'mutants.js' },
  { n: 23, title: 'Fast and observable', build: 'Health check, request ids and the request log', api: ['health'] },
  { n: 24, title: 'Ship it', build: '.github/workflows/ci.yml, and your two live addresses', script: 'ship.js' },
  { n: 28, title: 'Ship an AI feature', build: 'apps/api/src/reception', api: ['reception', 'mcp', 'mask', 'understand'] },
];

/** Where the starting points and the worked solutions are, as tags: lab-14-start and lab-14-done. */
export const TEMPLATE = 'https://github.com/HEKNOWSME/lab-academy-gahunda.git';
