import { expect, test, type Page } from '@playwright/test';

/** The servers of this run have no key, so the rules answer: the same words every time. */
async function open(page: Page, slug = 'ineza-clinic') {
  await page.goto(`/${slug}`);
  await page.getByText('Ask the receptionist').click();
}
async function ask(page: Page, text: string) {
  await page.getByLabel('Your question').fill(text);
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
}
const log = (page: Page) => page.getByRole('log', { name: 'Conversation' });

test('a visitor asks, presses an offered time and books it', async ({ page }, info) => {
  await open(page);
  await ask(page, `Bonjour, un vaccin vendredi à ${info.project.name === 'phone' ? 10 : 11}h ?`);
  await expect(log(page)).toContainText('Answered without AI.');
  await expect(log(page)).toContainText('pour terminer la réservation');
  const offer = log(page).getByRole('link').first();
  const time = (await offer.textContent())!.match(/\d{2}:\d{2}/)![0];
  await offer.click();
  await expect(page.getByRole('radio', { name: time })).toBeChecked();
  // On the screen, and not below its edge: the link scrolls before the times are there.
  await expect(page.getByRole('radio', { name: time }).locator('..')).toBeInViewport({ ratio: 1 });
  // The conversation is still there for a second question.
  await expect(log(page)).toContainText('un vaccin vendredi');
  await page.getByLabel('Your name').fill('claudios-test');
  await page.getByLabel('Phone').fill('0788 123 456');
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByRole('heading', { name: 'You are booked' })).toBeVisible();
  await expect(page.getByText(new RegExp(`${time} to`))).toBeVisible();
  await page.getByRole('button', { name: 'Cancel this booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByRole('heading', { name: 'This booking is cancelled' })).toBeVisible();
});

test('an example starts a conversation, a second question builds on it, and an answer can be rated', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Mufungura ryari?' }).click();
  await expect(log(page)).toContainText('08:00–12:00, 13:00–17:00');
  await ask(page, 'Ndashaka inkingo ejobundi');
  await expect(log(page).getByRole('link')).not.toHaveCount(0);
  await expect(log(page).getByRole('listitem').filter({ hasText: 'Receptionist:' })).toHaveCount(2);
  await page.getByRole('button', { name: 'This did not help' }).click();
  await expect(log(page)).toContainText('Thank you.');
});

test('it says when an answer breaks off, when there were too many questions, and it can be stopped', async ({ page }) => {
  await open(page);
  await page.route('**/ineza-clinic/assistant', (route) => route.fulfill({ contentType: 'application/x-ndjson', body: '{"type":"text","text":"Tomorrow at"}\n{"type":"te' }));
  await ask(page, 'Hello');
  await expect(log(page)).toContainText('Tomorrow at');
  await expect(log(page)).toContainText(/stopped halfway|cannot reach/);
  await page.route('**/ineza-clinic/assistant', (route) => route.fulfill({ status: 429, contentType: 'application/problem+json', body: JSON.stringify({ type: 'x', title: 'Too many tries', status: 429, code: 'TOO_MANY_REQUESTS', detail: 'Try again in 30 seconds' }) }));
  await ask(page, 'Hello again');
  await expect(log(page)).toContainText('Too many tries. Try again in 30 seconds');
  await page.route('**/ineza-clinic/assistant', () => undefined);
  await ask(page, 'And now?');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(log(page)).toContainText('Stopped.');
  await expect(page.getByLabel('Your question')).toBeEnabled();
});

test('a link to a time that is gone says so, and a business without a receptionist shows none', async ({ page }) => {
  await page.goto('/ineza-clinic?time=03:00');
  await expect(page.getByText('03:00 is not free any more')).toBeVisible();
  await page.goto('/remera-five');
  await expect(page.getByRole('heading', { name: 'Remera Five' })).toBeVisible();
  await expect(page.getByText('Ask the receptionist')).toHaveCount(0);
});

test('another site cannot ask in a visitor’s name', async ({ request, baseURL }) => {
  const send = (origin: string) => request.post('/ineza-clinic/assistant', { headers: { origin }, data: { messages: [{ role: 'user', text: 'How much is a consultation?' }] } });
  expect((await send('https://evil.example')).status()).toBe(403);
  expect((await send(baseURL!)).status()).toBe(200);
});
