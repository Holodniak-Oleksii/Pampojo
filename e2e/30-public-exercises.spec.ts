import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { deleteE2eUsers, e2eRunPrefix } from './helpers/db';
import { completeOnboardingViaApi } from './helpers/onboarding';

const PASSWORD = 'Password123!';
const PREFIX = e2eRunPrefix('public');
const IP_RANGE = '198.18.30';
const NETWORK_TIMEOUT = 30_000;

let ipCounter = 0;

test.afterAll(async () => {
  await deleteE2eUsers(PREFIX, IP_RANGE);
});

/** Each user gets an own context and IP, so the sign-up rate limit does not mix them. */
async function newUser(browser: Browser, workerIndex: number): Promise<Page> {
  ipCounter += 1;
  const octet = ((workerIndex * 50 + ipCounter) % 250) + 1;
  const context = await browser.newContext({
    extraHTTPHeaders: { 'x-forwarded-for': `${IP_RANGE}.${octet}` },
  });
  const page = await context.newPage();
  await page.goto('/signup');
  await page.locator('input[type="email"]').fill(`e2e-${PREFIX}-${randomUUID()}@example.com`);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/onboarding');
  await completeOnboardingViaApi(page);
  return page;
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('an author publishes an exercise and another user finds and uses it', async ({
  browser,
}, testInfo) => {
  const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };
  const name = `Band Fly ${randomUUID().slice(0, 6)}`;

  // AC1, AC3, AC18: the author publishes through the dialog.
  const author = await newUser(browser, testInfo.workerIndex);
  await author.setViewportSize(viewport);
  await author.goto('/library/exercises/new');
  await author.getByLabel('Name').fill(name);
  await author
    .getByRole('group', { name: 'Primary muscles' })
    .getByRole('button', { name: 'Chest' })
    .click();
  await author.getByRole('checkbox', { name: 'Band' }).click();
  await author.getByRole('checkbox', { name: 'Public exercise' }).click();
  await expectNoHorizontalScroll(author);
  await author.getByRole('button', { name: 'Save' }).click();
  const dialog = author.getByRole('dialog', { name: 'Publish this exercise?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await author.waitForURL(/\/library\/exercises\/[0-9a-f-]{36}$/, { timeout: NETWORK_TIMEOUT });
  const exerciseId = author.url().split('/').pop()!;

  // AC1, AC4: another user finds it under Community and sees the author.
  const other = await newUser(browser, testInfo.workerIndex);
  await other.setViewportSize(viewport);
  await other.goto('/library/exercises?community=1');
  const card = other.getByRole('link', { name: new RegExp(name) });
  await expect(card).toBeVisible({ timeout: NETWORK_TIMEOUT });
  await expect(card.getByText('Community', { exact: true })).toBeVisible();
  await expectNoHorizontalScroll(other);
  await card.click();
  await expect(other.getByText('By John Smith')).toBeVisible({ timeout: NETWORK_TIMEOUT });
  await expect(other.getByRole('link', { name: 'Duplicate as my own' })).toBeVisible();
  await expectNoHorizontalScroll(other);

  // AC5: the other user puts it into a workout.
  const workout = await other.request.put(`/api/v1/workouts/${randomUUID()}`, {
    data: { name: 'Fly Day', exercises: [{ id: randomUUID(), exerciseId }] },
  });
  expect(workout.ok()).toBe(true);

  // AC10: the author can no longer delete it.
  await author.goto(`/library/exercises/${exerciseId}`);
  await expect(author.getByRole('button', { name: 'Delete' })).toBeDisabled({
    timeout: NETWORK_TIMEOUT,
  });
  await expect(author.getByText('Other people use this exercise')).toBeVisible();

  await author.context().close();
  await other.context().close();
});
