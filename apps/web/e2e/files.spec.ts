import { expect, test } from '@playwright/test';

const PDF = Buffer.from('%PDF-1.7\nA referral letter\n%%EOF\n');

test('a customer sends a letter along, and only staff can open it', async ({ page, browser }, info) => {
  const name = `Test ${Math.random().toString(36).slice(2, 8)}`;
  await page.goto('/ineza-clinic');
  await page.getByRole('region', { name: /Which day/ }).getByRole('link').nth(info.project.name === 'phone' ? 9 : 10).click();
  await expect(page).toHaveURL(/day=/);
  // The day may be a Sunday: then the page offers the next one.
  const slot = page.getByRole('radio').first();
  const next = page.getByRole('link', { name: /^See \w+day/ });
  await expect(slot.or(next).first()).toBeAttached();
  if (!(await slot.count())) await next.click();
  await slot.locator('..').click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Phone').fill('0788123456');
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByRole('heading', { name: 'You are booked' })).toBeVisible();
  const day = await page.getByText(/ to .*\(Kigali\)/).textContent();

  const choose = page.getByLabel('Add a photo or PDF');
  await choose.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByText('Choose a photo (JPEG, PNG or WebP) or a PDF')).toBeVisible();
  // It says it is a photo. It is not.
  await choose.setInputFiles({ name: 'scan.png', mimeType: 'image/png', buffer: Buffer.from('<script>alert(1)</script>') });
  await expect(page.getByText(/^This is not a photo .* whatever its name says$/)).toBeVisible();
  await choose.setInputFiles({ name: 'referral letter.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(page.getByText('referral letter.pdf is added.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'referral letter.pdf' })).toBeVisible();

  const staff = await browser.newContext();
  const desk = await staff.newPage();
  await desk.goto('/sign-in');
  await desk.getByLabel('Email').fill('grace@ineza.example');
  await desk.getByLabel('Password').fill('gahunda-local-only');
  await desk.getByRole('button', { name: 'Sign in' }).click();
  await expect(desk.getByRole('heading', { name: /^Today/ })).toBeVisible();
  const link = desk.getByRole('listitem').filter({ hasText: name }).getByRole('link', { name: 'referral letter.pdf' });
  for (let i = 0; i < 14 && !(await link.count()); i++) {
    const heading = await desk.getByRole('heading', { level: 1 }).textContent();
    await desk.getByRole('link', { name: 'Day after' }).click();
    await expect(desk.getByRole('heading', { level: 1 })).not.toHaveText(heading!);
  }
  expect(day).toContain((await desk.getByRole('heading', { level: 1 }).textContent())!);
  const address = (await link.getAttribute('href'))!;
  const opened = await staff.request.get(address);
  expect([opened.status(), opened.headers()['content-type'], await opened.body()]).toEqual([200, 'application/pdf', PDF]);
  // The same address without the session opens nothing.
  expect((await page.request.get(address)).status()).toBe(401);
  await staff.close();

  await page.getByRole('button', { name: 'Remove referral letter.pdf' }).click();
  await expect(page.getByText('referral letter.pdf is removed.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
});

test('a file that does not get through says so, and can be chosen again', async ({ page }, info) => {
  await page.goto('/remera-five');
  await page.getByRole('region', { name: /Which day/ }).getByRole('link').nth(info.project.name === 'phone' ? 11 : 12).click();
  await expect(page).toHaveURL(/day=/);
  await page.getByRole('radio').nth(3).locator('..').click();
  await page.getByLabel('Your name').fill('Test Offline');
  await page.getByLabel('Phone').fill('0788123456');
  await page.getByRole('button', { name: 'Book' }).click();
  const choose = page.getByLabel('Add a photo or PDF');
  const letter = { name: 'letter.pdf', mimeType: 'application/pdf', buffer: PDF };
  await page.route(/\/files\?/, (route) => route.abort());
  await choose.setInputFiles(letter);
  await expect(page.getByText(/did not get through/)).toBeVisible();
  await page.unroute(/\/files\?/);
  await choose.setInputFiles(letter);
  await expect(page.getByText('letter.pdf is added.')).toBeVisible();
  await expect(page.getByText(/did not get through/)).toHaveCount(0);
});
