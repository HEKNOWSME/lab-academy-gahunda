import { expect, test } from '@playwright/test';

test('a walk-in gets a number, is called, and the screen in the waiting room follows by itself', async ({ page, browser }, info) => {
  // Two runs side by side would call each other's people, and this one opens a phone-sized screen itself.
  test.skip(info.project.name !== 'desktop');
  const name = `Walk-in ${Math.random().toString(36).slice(2, 8)}`;
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('diane@ineza.example');
  await page.getByLabel('Password').fill('gahunda-local-only');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Queue' }).click();
  await expect(page.getByRole('heading', { name: 'Queue', exact: true })).toBeVisible();

  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const screen = await context.newPage();
  await screen.goto('/ineza-clinic/board');
  await expect(screen.getByRole('heading', { name: 'Please come in' })).toBeVisible();

  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Came for').selectOption('Vaccination');
  await page.getByRole('button', { name: 'Give a number' }).click();
  const answer = await page.getByRole('status').filter({ hasText: name }).textContent();
  const number = /number (\d+)/.exec(answer!)![1]!;
  await expect(page.getByLabel('Name')).toHaveValue('');
  // Nobody touches the screen.
  await expect(screen.getByRole('region', { name: 'Next' }).getByText(number, { exact: true })).toBeVisible();
  await expect(screen.getByText(name)).toHaveCount(0);

  // An earlier run may have left people: help them first, as the clinic would.
  const nurse = page.getByRole('region', { name: 'Now inside' }).getByRole('listitem').filter({ hasText: 'Nurse Diane' });
  for (let i = 0; i < 15; i++) {
    const inside = nurse.getByRole('button', { name: 'Finish' });
    await expect(inside.or(nurse.getByRole('button', { name: /^Call the next/ }))).toBeVisible();
    if (await nurse.getByText(name).isVisible()) break;
    if (await inside.isVisible()) {
      await inside.click();
      await expect(inside).toHaveCount(0);
    } else {
      await nurse.getByRole('button', { name: /^Call the next/ }).click();
      await expect(inside).toBeVisible();
    }
  }
  await expect(nurse.getByText(name)).toBeVisible();
  const called = screen.getByRole('region', { name: 'Please come in' }).getByRole('listitem').filter({ hasText: 'Nurse Diane' });
  await expect(called).toContainText(number);

  // A colleague at another desk sees it too, without reloading.
  const colleague = await page.context().newPage();
  await colleague.goto('/staff/ineza-clinic/queue');
  await expect(colleague.getByText(name)).toBeVisible();
  await nurse.getByRole('button', { name: 'Finish' }).click();
  await expect(called).toHaveCount(0);
  await expect(colleague.getByText(name)).toHaveCount(0);

  // The device says it is offline: so does the screen, at once.
  await context.setOffline(true);
  await expect(screen.getByText(/^The connection is lost/)).toBeVisible();
  await context.setOffline(false);
  await expect(screen.getByText(/^The connection is lost/)).toHaveCount(0);
  for (const p of [screen, colleague]) {
    await p.setViewportSize({ width: 360, height: 740 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('a screen that hears nothing any more says so by itself', async ({ page }) => {
  await page.clock.install();
  await page.goto('/ineza-clinic/board');
  await expect(page.getByRole('heading', { name: 'Please come in' })).toBeVisible();
  await page.waitForLoadState('load');
  // The connection stays open, new ones fail, and nothing arrives: a router that lost its line.
  await page.route('**/board/live', (route) => route.abort());
  await expect(page.getByText(/^The connection is lost/)).toHaveCount(0);
  await page.clock.fastForward(46_000);
  await expect(page.getByText(/^The connection is lost/)).toBeVisible();
  await page.unroute('**/board/live');
  await page.clock.fastForward(6_000);
  await expect(page.getByText(/^The connection is lost/)).toHaveCount(0);
});
