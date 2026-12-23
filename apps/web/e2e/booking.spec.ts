import { expect, test, type Page } from '@playwright/test';

/** A person nobody else in the run is called, so tests never read each other's bookings. */
const someone = () => `Test ${Math.random().toString(36).slice(2, 8)}`;

async function choose(page: Page, daysAhead: number, slot: number) {
  await page.goto('/remera-five');
  await page.getByRole('region', { name: /Which day/ }).getByRole('link').nth(daysAhead).click();
  await expect(page).toHaveURL(/day=/);
  const radio = page.getByRole('radio').nth(slot);
  const time = (await radio.locator('..').textContent())!;
  await radio.locator('..').click();
  return time;
}

test('a customer books, sees the booking and cancels; staff see it', async ({ page }, info) => {
  const name = someone();
  const day = info.project.name === 'phone' ? 3 : 4;
  const time = await choose(page, day, 2);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Phone').fill('12');
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByText(/country code, like \+250/)).toBeVisible();
  // What was right is still there.
  await expect(page.getByLabel('Your name')).toHaveValue(name);
  await expect(page.getByRole('radio', { name: time })).toBeChecked();
  await page.getByLabel('Phone').fill('0788 123 456');
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByRole('heading', { name: 'You are booked' })).toBeVisible();
  await expect(page.getByText(new RegExp(`${time} to`))).toBeVisible();
  const address = page.url();
  // Without the cookie the address shows nothing.
  const stranger = await page.context().browser()!.newContext();
  const other = await stranger.newPage();
  await other.goto(address);
  await expect(other.getByRole('heading', { name: 'This booking does not open here' })).toBeVisible();
  await stranger.close();

  await page.goto('/staff');
  await page.getByLabel('Email').fill('patrick@remera.example');
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
  await page.getByLabel('Password').fill('gahunda-local-only');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /^Today/ })).toBeVisible();
  for (let i = 0; i < day; i++) {
    const heading = await page.getByRole('heading', { level: 1 }).textContent();
    await page.getByRole('link', { name: 'Day after' }).click();
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(heading!);
  }
  const row = page.getByRole('listitem').filter({ hasText: name });
  await expect(row.getByText('Expected')).toBeVisible();

  await page.goto(address);
  await page.getByRole('button', { name: 'Cancel this booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByRole('heading', { name: 'This booking is cancelled' })).toBeVisible();
});

test('someone else is faster: the time leaves the list and nothing typed is lost', async ({ page, browser }, info) => {
  const day = info.project.name === 'phone' ? 5 : 6;
  // Both pitches must go before the time is taken.
  const rivals = await Promise.all([browser.newPage(), browser.newPage()]);
  const time = await choose(page, day, 4);
  await page.getByLabel('Your name').fill('Slow Person');
  await page.getByLabel('Phone').fill('0788123456');
  for (const rival of rivals) {
    await choose(rival, day, 4);
    await rival.getByLabel('Your name').fill(someone());
    await rival.getByLabel('Phone').fill('0788123456');
    await rival.getByRole('button', { name: 'Book' }).click();
    await expect(rival.getByRole('heading', { name: 'You are booked' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByText('Someone just booked this time.')).toBeVisible();
  await expect(page.getByRole('radio', { name: time })).toHaveCount(0);
  await expect(page.getByLabel('Your name')).toHaveValue('Slow Person');
});

test('works with the keyboard alone and fits the screen', async ({ page }) => {
  await page.goto('/remera-five?day=nonsense&service=nonsense');
  // A bad address opens on today. Late in the evening today has no times left, so go on with tomorrow.
  const days = page.getByRole('region', { name: /Which day/ }).getByRole('link');
  await expect(days.first()).toHaveAttribute('aria-current', 'date');
  await days.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(days.nth(1)).toHaveAttribute('aria-current', 'date');
  const first = page.getByRole('radio').first();
  await first.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio').nth(1)).toBeChecked();
  // Wait for the last thing each page draws, as a person would.
  const pages = {
    '/': page.getByRole('link', { name: /Studio Nyota/ }),
    '/remera-five': page.getByRole('button', { name: 'Book' }).or(page.getByRole('link', { name: /^See / })),
    '/sign-in': page.getByRole('button', { name: 'Sign in' }),
    '/nobody-here': page.getByRole('heading', { name: 'There is nothing at this address' }),
  };
  for (const [path, last] of Object.entries(pages)) {
    await page.goto(path);
    await expect(last).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test('a day with nothing free leads to the next one', async ({ page }) => {
  // Studio Nyota is closed on Sundays and Mondays.
  await page.goto('/studio-nyota');
  await page.getByRole('region', { name: /Which day/ }).getByRole('link', { name: /^Sunday/ }).first().click();
  await expect(page.getByText(/^Nothing is free on Sunday/)).toBeVisible();
  await page.getByRole('link', { name: /^See Monday/ }).click();
  await expect(page.getByText(/^Nothing is free on Monday/)).toBeVisible();
  await page.getByRole('link', { name: /^See Tuesday/ }).click();
  await expect(page.getByRole('radio').first()).toBeAttached();
});

/** Books braids, which need a deposit, and stops at the page that asks for it. */
async function bookBraids(page: Page, name: string) {
  await page.goto('/studio-nyota');
  await page.getByRole('link', { name: /Box braids/ }).click();
  await expect(page.getByRole('link', { name: /Box braids/ })).toHaveAttribute('aria-current', 'true');
  const days = page.getByRole('region', { name: /Which day/ }).getByRole('link', { name: /^(Thursday|Friday|Saturday)/ });
  // One stylist and four hours a head: take the first of these days with a time left.
  const slot = page.getByRole('radio').first();
  for (const day of await days.all()) {
    await day.click();
    await expect(day).toHaveAttribute('aria-current', 'date');
    await expect(slot.or(page.getByText(/^Nothing is free/)).first()).toBeAttached();
    if (await slot.count()) break;
  }
  const date = new URL(page.url()).searchParams.get('day');
  await slot.locator('..').click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Phone').fill('0788123456');
  await page.getByRole('button', { name: 'Book' }).click();
  // Two runs side by side may want the same hour: one of them chooses again.
  const held = page.getByRole('heading', { name: 'One step left: the deposit' });
  const refused = page.getByText('Someone just booked this time.');
  await expect(held.or(refused)).toBeVisible();
  if (await refused.isVisible()) {
    await slot.locator('..').click();
    await page.getByRole('button', { name: 'Book' }).click();
  }
  return date;
}

test('a deposit keeps the time until the studio says it came', async ({ page }) => {
  const name = someone();
  const date = await bookBraids(page, name);
  // \s, because the amount is written with a space that never breaks a line.
  await expect(page.getByText(/^Pay RF\s10,000 to Studio Nyota before/)).toBeVisible();
  const address = page.url();

  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('keza@nyota.example');
  await page.getByLabel('Password').fill('gahunda-local-only');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /^Today/ })).toBeVisible();
  await page.goto(`/staff/studio-nyota?day=${date}`);
  const row = page.getByRole('listitem').filter({ hasText: name });
  await row.getByRole('button', { name: 'Deposit received' }).click();
  await expect(row.getByText('Expected')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Arrived' })).toBeEnabled();
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'You are booked' })).toBeVisible();
});

test('a customer pays the deposit, is refused once, and gets it back after cancelling', async ({ page }) => {
  await bookBraids(page, someone());
  const number = page.getByLabel('Mobile money number');
  await number.fill('12');
  await page.getByRole('button', { name: /^Pay RF/ }).click();
  await expect(page.getByText(/country code, like \+250/)).toBeVisible();
  await expect(number).toHaveValue('12');
  // Another number for each run: one phone may be asked five times in ten minutes.
  const digits = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  await number.fill(`0788 ${digits} 100`);
  await page.getByRole('button', { name: /^Pay RF/ }).click();
  await expect(page.getByText('Look at your phone and confirm the payment.')).toBeVisible();
  // Nobody reloads: the page finds out by itself.
  await expect(page.getByText(/did not go through, and nothing was taken/)).toBeVisible({ timeout: 15_000 });
  await number.fill(`0788 ${digits} 456`);
  await page.getByRole('button', { name: /^Pay RF/ }).click();
  await expect(page.getByRole('heading', { name: 'You are booked' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^Your deposit of RF\s10,000 is paid/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel this booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByRole('heading', { name: 'This booking is cancelled' })).toBeVisible();
  await expect(page.getByText(/^(Your deposit of RF\s10,000 is (on its way back|back)|It was cancelled less than 24 hours before)/)).toBeVisible();
});

test('the link in a mail opens the booking on another device, and leaves no key in the address', async ({ page, browser }, info) => {
  await choose(page, info.project.name === 'phone' ? 7 : 8, 1);
  await page.getByLabel('Your name').fill(someone());
  await page.getByLabel('Phone').fill('0788123456');
  await page.getByLabel('Email (optional)').fill('aline@example.com');
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByRole('heading', { name: 'You are booked' })).toBeVisible();
  const path = new URL(page.url()).pathname;
  const key = (await page.context().cookies()).find((c) => c.name === `booking_${path.split('/').pop()}`)!.value;
  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto(`${path}/open?key=${key}`);
  await expect(phone.getByRole('heading', { name: 'You are booked' })).toBeVisible();
  expect(new URL(phone.url()).search).toBe('');
  await other.clearCookies();
  await phone.goto(`${path}/open?key=${'x'.repeat(43)}`);
  await expect(phone.getByRole('heading', { name: 'This booking does not open here' })).toBeVisible();
  await other.close();
});
