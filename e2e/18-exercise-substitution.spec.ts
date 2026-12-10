import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { deleteE2eUsers, e2eRunPrefix } from './helpers/db';
import { completeOnboardingViaApi } from './helpers/onboarding';

const PASSWORD = 'Password123!';
const PREFIX = e2eRunPrefix('swap');
const IP_RANGE = '198.18.18';
// On CI each API call takes 1-5 s, and a sync waits for several of them in a row.
const NETWORK_TIMEOUT = 30_000;

let ipCounter = 0;
test.beforeEach(async ({ context }, testInfo) => {
  ipCounter += 1;
  const octet = ((testInfo.workerIndex * 50 + ipCounter) % 250) + 1;
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `${IP_RANGE}.${octet}` });
});

test.afterAll(async () => {
  await deleteE2eUsers(PREFIX, IP_RANGE);
});

async function signUp(page: Page) {
  await page.goto('/signup');
  await page.locator('input[type="email"]').fill(`e2e-${PREFIX}-${randomUUID()}@example.com`);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/onboarding');
  await completeOnboardingViaApi(page);
}

async function benchId(page: Page): Promise<string> {
  const search = await page.request.get('/api/v1/exercises?q=barbell%20bench%20press&limit=1');
  const [bench] = ((await search.json()) as { items: { id: string }[] }).items;
  return bench!.id;
}

async function createWorkout(page: Page, exerciseId: string): Promise<string> {
  const id = randomUUID();
  const response = await page.request.put(`/api/v1/workouts/${id}`, {
    data: {
      name: 'Swap Day',
      exercises: [
        {
          id: randomUUID(),
          exerciseId,
          targetSets: 1,
          targetRepsMin: 8,
          targetRepsMax: 8,
          targetWeightKg: 80,
        },
      ],
    },
  });
  expect(response.ok()).toBe(true);
  return id;
}

function outboxCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const names = (await indexedDB.databases())
      .map((db) => db.name ?? '')
      .filter((name) => name.startsWith('pampojo-'));
    let total = 0;
    for (const name of names) {
      total += await new Promise<number>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result.transaction('outbox').objectStore('outbox').count();
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result);
          };
        };
      });
    }
    return total;
  });
}

async function startSession(page: Page, mobile: boolean): Promise<string> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { name: 'Preparing your data for the gym' })).toBeHidden({
    timeout: NETWORK_TIMEOUT,
  });
  const start = mobile
    ? page
        .getByRole('navigation', { name: 'Main navigation' })
        .last()
        .getByRole('button', { name: 'Start workout' })
    : page.getByRole('complementary').getByRole('button', { name: 'Start workout' });
  await start.click();
  await page
    .getByRole('dialog', { name: 'Choose workout' })
    .getByRole('button', { name: /Swap Day/ })
    .click();
  await page.waitForURL('**/session/*', { timeout: NETWORK_TIMEOUT });
  await expect.poll(() => outboxCount(page), { timeout: NETWORK_TIMEOUT }).toBe(0);
  return page.url().split('/session/')[1]!;
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('exercise substitution', () => {
  test.use({ locale: 'en-US' });
  test.slow();

  test('an offline swap for today reaches the server with the planned exercise (AC1, AC3, AC4, AC15)', async ({
    page,
    context,
  }, testInfo) => {
    await signUp(page);
    const bench = await benchId(page);
    const workoutId = await createWorkout(page, bench);
    const sessionId = await startSession(page, testInfo.project.name === 'mobile');

    await context.setOffline(true);
    await page.getByRole('button', { name: 'Swap exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Swap Bench Press' });
    await sheet.getByRole('button', { name: 'Equipment busy' }).click();
    await expect(sheet.getByRole('button', { name: 'Barbell' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const options = sheet.getByRole('option');
    await expect(options).toHaveCount(3);
    await expect(options.first()).toContainText('Dumbbell Bench Press');
    await noHorizontalScroll(page);
    await options.first().click();
    await sheet.getByRole('button', { name: 'Today only' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Dumbbell Bench Press' })).toBeVisible();
    await expect(page.getByText('instead of Bench Press').first()).toBeVisible();

    await page.getByRole('textbox', { name: 'Set 1, weight' }).fill('30');
    await page.getByRole('textbox', { name: 'Set 1, reps' }).fill('10');
    await page.getByRole('button', { name: 'Check set 1', exact: true }).click();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => outboxCount(page), { timeout: NETWORK_TIMEOUT }).toBe(0);

    const session = (await (await page.request.get(`/api/v1/sessions/${sessionId}`)).json()) as {
      setLogs: { exerciseId: string; substitutedFromExerciseId: string | null }[];
    };
    expect(session.setLogs).toHaveLength(1);
    expect(session.setLogs[0]?.substitutedFromExerciseId).toBe(bench);
    expect(session.setLogs[0]?.exerciseId).not.toBe(bench);
    const workout = (await (await page.request.get(`/api/v1/workouts/${workoutId}`)).json()) as {
      exercises: { exerciseId: string }[];
    };
    expect(workout.exercises.map((item) => item.exerciseId)).toEqual([bench]);
  });

  test('replace in workout changes the workout online (AC5)', async ({ page }, testInfo) => {
    await signUp(page);
    const bench = await benchId(page);
    const workoutId = await createWorkout(page, bench);
    await startSession(page, testInfo.project.name === 'mobile');

    await page.getByRole('button', { name: 'Swap exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Swap Bench Press' });
    await sheet.getByRole('button', { name: 'Equipment busy' }).click();
    await sheet.getByRole('option').first().click();
    // The workout write ends with a sync pull; the user cleanup must not race it in the database.
    const pulled = page.waitForResponse(
      (response) => response.url().includes('/api/v1/sync/pull'),
      {
        timeout: NETWORK_TIMEOUT,
      },
    );
    await sheet.getByRole('button', { name: 'Replace in workout' }).click();
    await expect(sheet).toBeHidden();

    await expect
      .poll(
        async () => {
          const workout = (await (
            await page.request.get(`/api/v1/workouts/${workoutId}`)
          ).json()) as { exercises: { exerciseId: string; targetWeightKg: number | null }[] };
          return workout.exercises.map((item) => [item.exerciseId === bench, item.targetWeightKg]);
        },
        { timeout: NETWORK_TIMEOUT },
      )
      .toEqual([[false, null]]);
    await noHorizontalScroll(page);
    await pulled;
    await expect.poll(() => outboxCount(page), { timeout: NETWORK_TIMEOUT }).toBe(0);
    await page.close();
  });
});
