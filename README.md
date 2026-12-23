# Gahunda

> **The starting point of [Full-Stack Labs](https://claudistack.vercel.app/learn/fullstack-labs).** This is a prototype:
> it takes bookings on a quiet day, and does wrong nearly everything that matters on a busy one. In each lab you replace
> one piece, until it is a product you can defend. Press **Use this template**, then **Code → Codespaces**, or follow
> *Run it* below on your own computer.
>
> `pnpm lab` lists the labs. `pnpm lab 1` runs the checks that decide when lab 1 is done. More in [labs/README.md](labs/README.md).
>
> The rest of this page describes the finished product: where you are going.

*Gahunda* is Kinyarwanda for "appointment, schedule". It is a booking platform for small businesses: customers pick a
service, a day and a time; staff see the day and mark who came. One installation serves many businesses, and none of
them can see another's data.

It is the product built in **Full-Stack Labs**. The three businesses in it (a clinic, two football pitches, a hair
studio) are fictional, and so is everyone who books.

## Run it

The quickest way is a codespace: **Code → Codespaces** on GitHub. It installs everything, and fills the database. Then run
the last two commands below. (In a codespace in the browser, sending files with a booking does not work: the page looks for
them on your own computer. Open the codespace in VS Code for that.)

On your own computer you need Node 24 or newer, pnpm 11 and Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:up                 # PostgreSQL 19 on port 5441
pnpm db:migrate
pnpm db:seed
pnpm dev:api               # http://localhost:4000
pnpm dev:web               # http://localhost:3000, in a second terminal
```

Open http://localhost:3000 and book something. Then open **For staff** and sign in as `patrick@remera.example` or
`grace@ineza.example` (or `keza@nyota.example`, whose braids need a deposit) with the password `gahunda-local-only`. `pnpm db:down` stops the
database and keeps its data.

Things to try:

- **The queue.** Open http://localhost:3000/ineza-clinic/board in one window and the staff queue of the clinic in
  another, and call the next person.
- **The deposit.** Book *Box braids* at Studio Nyota and pay with any phone number. No money moves. A number that ends in
  00 refuses, so you can see that too.
- **The mails.** Give an email address when you book. Without a `RESEND_API_KEY` nothing is sent: the API logs the mail.
- **The receptionist.** On the clinic's page, open *Ask the receptionist* and write "Nshaka kubonana na muganga ejo saa
  tatu", or the same in English or French. It works without any key. With a free `GEMINI_API_KEY` or `GROQ_API_KEY` in
  `apps/api/.env`, a model answers.
- **Your own assistant.** `claude mcp add --transport http gahunda http://localhost:4000/mcp`, then ask it to find you a
  haircut tomorrow. It comes back with a link, and you book.

## What is where

| Folder | What it holds |
| --- | --- |
| `packages/contract` | What the web app and the API agree on, as zod schemas: bookings, roles, errors, pages of results |
| `packages/kit` | Small tools with no framework in them: money, free slots across time zones, retry and timeout, cursors |
| `apps/api` | NestJS 12, Prisma 7, PostgreSQL: every rule lives here |
| `apps/web` | Next.js 16 with Cache Components: the pages. It never decides who may do what; it asks the API |

## The decisions worth reading

- **No double booking, even under load.** `src/bookings/bookings.service.ts` locks the resource row, then inserts. An
  exclusion constraint in the first migration refuses an overlap even if the code is wrong. The constraint alone is
  also correct, but slow when many people want one slot: `apps/api/bench/race.mjs` measures it.
- **Pressing Book twice books once.** Each form carries an idempotency key, which is claimed inside the booking's own
  transaction.
- **Nothing is open by accident.** A route without `@Public()`, `@SignedIn()` or `@Can(...)` refuses everybody.
- **One business cannot reach another's rows: two walls.** Every query names its business, and composite foreign keys
  refuse a booking that mixes two. Behind that stands Row-Level Security: the API signs in to PostgreSQL as
  `gahunda_app`, which owns nothing, and sees the bookings of the business given to `prisma.forTenant()`. A query that
  forgets its `where` finds too little, never too much. The owner of the tables runs the migrations and is not held by
  these rules, so never point `DATABASE_URL` at the owner.
- **An unpaid deposit holds a time for 30 minutes, with no background job.** Whoever looks next releases it
  (`src/bookings/holds.ts`).
- **Rate limits work across servers.** One row and one statement per visitor (`src/limits`). The web app says which
  visitor it is asking for and proves it with `PROXY_SECRET`; addresses are stored only as keyed hashes.
- **The queue board is live on every server.** A database trigger announces a change, each API server listens, and the
  browser gets the whole board again (`src/queue`), so a missed message cannot leave it wrong. A screen that hears
  nothing for 45 seconds says so instead of showing old numbers.
- **Work for later is a row, not a timer.** A reminder is written in the transaction of its booking (`src/jobs`), so a
  deploy loses none and a refused booking leaves none. A job can run twice, so what it does must bear that, and a mail
  says what is true when it is sent, not when it was planned.
- **Money: believe nothing twice, forget nothing** (`src/payments`). A webhook must be signed over its exact bytes in the
  last five minutes, and counts once however often it comes, because a payment only moves forward. "Paid" beats an earlier "failed". When no webhook comes, a
  job asks the provider. Every amount in or out is a line in a ledger that the API may add to and cannot change.
- **Who keeps the deposit.** A customer who cancels at least 24 hours before gets it back; when the business cancels they
  always do; money that arrives after the time went to somebody else goes back by itself.
- **Files never pass through the API** (`src/files`, on `@nestjs/storage`). The browser sends them straight to a private
  bucket with a link signed for one type and one size. That link still works after the upload, so a file is first moved
  to an address nobody was given and only then checked, by its first bytes and not its name. Staff open a file with a
  link that lasts five minutes. Files are deleted 30 days after the visit.
- **The receptionist offers, a person books** (`src/reception`, on `@nestjs/ai`). Its two functions look at free times
  and open the booking form with one chosen. It has no function that changes anything, so no message can talk it into
  one. For the same reason the same desk is open to other people's agents at `/mcp`, without a sign-in.
- **There is always an answer.** First a list of emergency words, which gives the number to call before any model is
  asked. Then a model, then a second one from another company. When there is no key, both fail, or the day's tokens are
  spent, rules read the service, the day and the hour in English, French and Kinyarwanda ("saa tatu" is 09:00).
- **A budget that holds.** One answer reserves the most it may use before it starts (`src/reception/budget.ts`), so a
  hundred questions at once cannot all find "a little left". A visitor who closes the page stops the model.
- **What people write is not kept.** Phone numbers, emails and long numbers are taken out before a question goes to a
  provider. The log holds cost, speed and "did this help?". Only a question that did not help is kept, for 90 days, and
  the page says so.
- **Errors have one shape**, RFC 9457 problem details, with a code the web app can act on.
- **"Today" is read when someone asks.** A page built ahead of time would keep the day it was built on, so the clock
  sits behind `todayIn()` in `apps/web/src/lib/when.ts`.

## Checks

```bash
pnpm typecheck
pnpm test                  # needs pnpm db:up: the API tests use a real PostgreSQL, in databases of their own
pnpm lab                   # the labs of the course and their checks: labs/README.md
pnpm e2e                   # needs both apps running and the seed; uses your installed Chrome
pnpm --filter @gahunda/api evals            # asks the real model of your key the questions in evals/cases.json
pnpm --filter @gahunda/api evals:collect    # prints the questions that were not answered well, as new cases
```

The API tests keep an empty copy of the database for each state of the migrations, so only the first run after a new
migration is slow. To run them twice at the same time, give the second run other names: `TEST_DB=gahunda_other pnpm test`.

`pnpm test` asks the same questions to the rules, and checks everything around the model with a fake one. It cannot say
whether a real model answers well: `evals` does. Run it before and after you change the instructions or the model.

The end-to-end tests run at 360 px and 1280 px. They leave bookings behind; `pnpm db:seed` starts clean.

To run them against a production build on your own computer, start the web app with `ALLOW_HTTP_COOKIES=1`: its cookies
are otherwise sent over HTTPS only. Never set it on a public server.

## Not built yet

- No real payments. `PracticeMobileMoney` behaves like a provider and lives in the API's memory: after a restart it has
  forgotten its payments, and they count as failed. A real one is another class behind `PaymentProvider`.
- A deposit that staff mark as received outside the app is not in the ledger, and is not given back by it.
- Old jobs and rate limits are never cleaned up.
- Reading pages has no rate limits; booking, paying and signing in have.
- Files are not scanned for viruses. Tell staff to open only what they expect.
- The receptionist cannot move or cancel a booking; the page of the booking does that.
- The emergency words are a list, and a list misses some. That is why the number is always on the page.
- A native speaker should read the French and Kinyarwanda lines in `src/reception/phrases.ts` before a real clinic uses them.
- Agents that call `/mcp` directly are told apart by their address. Behind a proxy they all share one limit.
