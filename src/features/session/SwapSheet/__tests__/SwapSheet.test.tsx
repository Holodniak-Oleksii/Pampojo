import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@/components/ui/sonner';
import { openLocalDb, putLocalGym, type LocalExercise } from '@/services/local-db';
import type { Workout } from '@/shared/schemas/workout';
import { localExercise } from '@/test/local-data';
import { getExerciseListItemMock } from '@/test/mocks';
import {
  BENCH_ID,
  benchEntry,
  localSession,
  plankEntry,
  resetLocalDbs,
  seedLocal,
  WORKOUT_ID,
} from '@/test/local-session';
import { render, TEST_USER_ID } from '@/test/render';
import { SwapSheet } from '..';

const db = () => openLocalDb(TEST_USER_ID);
const fetchMock = vi.fn<typeof fetch>();
class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const press = { movementPattern: 'horizontal_push', mechanic: 'compound', difficulty: 1 } as const;
const id = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`;

const bench = localExercise('Bench Press', {
  ...press,
  id: BENCH_ID,
  gymEquipment: [['barbell'], ['flat_bench']],
  popularity: 100,
});
const dumbbell = localExercise('Dumbbell Bench Press', {
  ...press,
  id: id(1),
  gymEquipment: [['dumbbells'], ['flat_bench']],
  popularity: 95,
});
const machine = localExercise('Machine Chest Press', {
  ...press,
  id: id(2),
  gymEquipment: [['chest_press_machine']],
  popularity: 90,
});
const incline = localExercise('Incline Barbell Press', {
  ...press,
  id: id(3),
  gymEquipment: [['barbell'], ['adjustable_bench']],
  popularity: 85,
});
const dip = localExercise('Chest Dip', {
  id: id(4),
  movementPattern: 'vertical_push',
  mechanic: 'compound',
  difficulty: 1,
  gymEquipment: [['dip_station']],
  popularity: 10,
});
const extra = Array.from({ length: 9 }, (_, index) =>
  localExercise(`Chest Extra ${index + 1}`, {
    ...press,
    id: id(10 + index),
    popularity: 50 - index,
  }),
);

async function seed(exercises: LocalExercise[] = [bench, dumbbell, machine, incline, dip]) {
  await db().exercises.bulkPut(exercises);
  return seedLocal(localSession());
}

const workout = (): Workout => ({
  id: WORKOUT_ID,
  name: 'Push Day',
  description: null,
  updatedAt: '2026-11-15T10:00:00Z',
  exercises: [
    {
      id: id(90),
      exerciseId: BENCH_ID,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetWeightKg: 80,
      targetDurationSec: null,
      targetDistanceM: null,
      notes: null,
      exercise: {
        id: BENCH_ID,
        name: 'Bench Press',
        trackingType: 'weight_reps',
        laterality: 'bilateral',
        primaryMuscles: ['chest'],
        thumbnailUrl: null,
        isOwn: false,
      },
    },
  ],
});

let putBodies: unknown[] = [];
let putFails = false;

beforeEach(() => {
  vi.clearAllMocks();
  putBodies = [];
  putFails = false;
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('IntersectionObserver', ObserverStub);
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === `/api/v1/workouts/${WORKOUT_ID}`) {
      if (init?.method === 'PUT') {
        putBodies.push(JSON.parse(String(init.body)));
        if (putFails) {
          return Response.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 });
        }
        return Response.json(workout());
      }
      return Response.json(workout());
    }
    if (url.pathname === '/api/v1/me/gym') {
      return Response.json(
        { error: { code: 'GYM_PROFILE_NOT_FOUND', message: 'x' } },
        { status: 404 },
      );
    }
    // Online, the catalog picker lists the server catalog.
    return Response.json({
      items: [getExerciseListItemMock({ id: dip.id, name: 'Chest Dip', section: 'chest' })],
      nextCursor: null,
    });
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await resetLocalDbs();
});

async function open(entry = benchEntry()) {
  const session = localSession();
  const onOpenChange = vi.fn();
  const screen = await render(
    <>
      <SwapSheet open onOpenChange={onOpenChange} session={session} entry={entry} />
      <Toaster />
    </>,
    { localDb: true },
  );
  return { screen, onOpenChange };
}

const optionNames = (screen: Awaited<ReturnType<typeof open>>['screen']) =>
  screen
    .getByRole('option')
    .elements()
    .map((element) => element.querySelector('.font-bold')?.textContent);

describe('SwapSheet', () => {
  it('busy turns on Barbell and lists the presses without a barbell (AC1)', async () => {
    await seed();
    const { screen } = await open();
    await expect.element(screen.getByRole('heading', { name: 'Swap Bench Press' })).toBeVisible();

    await screen.getByRole('button', { name: 'Equipment busy' }).click();

    await expect
      .element(screen.getByRole('button', { name: 'Barbell' }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('button', { name: 'Flat bench' }))
      .toHaveAttribute('aria-pressed', 'false');
    await expect
      .poll(() => optionNames(screen))
      .toEqual(['Dumbbell Bench Press', 'Machine Chest Press', 'Chest Dip']);
    await expect.element(screen.getByText('Needs: Dumbbells · Flat bench')).toBeVisible();
  });

  it('discomfort turns on no chip and puts another movement first (AC7)', async () => {
    await seed();
    const { screen } = await open();
    await screen.getByRole('button', { name: 'Discomfort' }).click();
    await expect
      .element(screen.getByRole('button', { name: 'Discomfort' }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(screen.getByRole('button', { name: 'Barbell' }))
      .toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => optionNames(screen)[0]).toBe('Chest Dip');
  });

  it('shows 3 suggestions, then up to 10 (AC8)', async () => {
    await seed([bench, dumbbell, machine, incline, dip, ...extra]);
    const { screen } = await open();
    await expect.poll(() => optionNames(screen)).toHaveLength(3);
    await screen.getByRole('button', { name: 'Show more' }).click();
    await expect.poll(() => optionNames(screen)).toHaveLength(10);
    await expect.element(screen.getByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('skips the exercises already in the session (AC6)', async () => {
    await db().exercises.bulkPut([bench, dumbbell, machine]);
    const session = localSession({
      exercises: [
        benchEntry(),
        plankEntry({
          exerciseId: dumbbell.id,
          exercise: { ...plankEntry().exercise, id: dumbbell.id, name: 'Dumbbell Bench Press' },
        }),
      ],
    });
    await seedLocal(session);
    const screen = await render(
      <SwapSheet open onOpenChange={vi.fn()} session={session} entry={benchEntry()} />,
      { localDb: true },
    );
    await expect.poll(() => optionNames(screen)).toEqual(['Machine Chest Press']);
  });

  it('today only swaps the entry and keeps the workout (AC4)', async () => {
    await seed();
    const { screen, onOpenChange } = await open();
    await expect.element(screen.getByText('Choose an exercise to swap in.')).toBeVisible();
    await screen.getByRole('option', { name: /Dumbbell Bench Press/ }).click();
    await screen.getByRole('button', { name: 'Today only' }).click();

    await expect.poll(() => onOpenChange.mock.calls).toEqual([[false]]);
    const stored = await db().sessions.get(localSession().id);
    expect(stored?.exercises[0]).toMatchObject({
      exerciseId: dumbbell.id,
      substitutedFromExerciseId: BENCH_ID,
      substitutedFrom: { id: BENCH_ID, name: 'Bench Press' },
      targetWeightKg: null,
    });
    expect(stored?.exercises[0]?.id).not.toBe(benchEntry().id);
    expect(putBodies).toEqual([]);
  });

  it('replace in workout writes the workout with the new exercise (AC5)', async () => {
    await seed();
    const { screen } = await open();
    await screen.getByRole('option', { name: /Machine Chest Press/ }).click();
    await screen.getByRole('button', { name: 'Replace in workout' }).click();

    await expect.poll(() => putBodies).toHaveLength(1);
    expect(putBodies[0]).toMatchObject({
      exercises: [{ id: id(90), exerciseId: machine.id, targetWeightKg: null, targetSets: 3 }],
    });
    const stored = await db().sessions.get(localSession().id);
    expect(stored?.exercises[0]?.exerciseId).toBe(machine.id);
  });

  it('a failed workout write shows the toast and keeps the swap (AC5)', async () => {
    putFails = true;
    await seed();
    const { screen } = await open();
    await screen.getByRole('option', { name: /Machine Chest Press/ }).click();
    await screen.getByRole('button', { name: 'Replace in workout' }).click();

    await expect.element(screen.getByText("Couldn't update the workout.")).toBeVisible();
    const stored = await db().sessions.get(localSession().id);
    expect(stored?.exercises[0]?.exerciseId).toBe(machine.id);
  });

  it('offline blocks replace in workout with the toast, and today only still works (AC3, AC5)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await seed();
    const { screen } = await open();
    await screen.getByRole('option', { name: /Dumbbell Bench Press/ }).click();
    const blocked = screen.getByRole('button', { name: 'Replace in workout. Needs internet' });
    await expect.element(blocked).toHaveAttribute('aria-disabled', 'true');
    await blocked.click({ force: true });
    await expect.element(screen.getByText('Needs internet')).toBeVisible();
    expect(putBodies).toEqual([]);

    await screen.getByRole('button', { name: 'Today only' }).click();
    await expect
      .poll(async () => (await db().sessions.get(localSession().id))?.exercises[0]?.exerciseId)
      .toBe(dumbbell.id);
  });

  it('shows the empty state, and a pick from the catalog swaps (AC8)', async () => {
    await seed();
    await putLocalGym(db(), { equipment: [], updatedAt: '2026-11-01T00:00:00Z' });
    const { screen } = await open();
    await expect.element(screen.getByRole('heading', { name: 'No fitting swap' })).toBeVisible();
    await screen.getByRole('button', { name: 'Choose from catalog' }).click();
    await expect
      .element(screen.getByRole('heading', { name: 'Choose from catalog' }))
      .toBeVisible();
    await screen.getByRole('button', { name: 'Chest Dip', exact: true }).click();
    await screen.getByRole('button', { name: 'Today only' }).click();
    await expect
      .poll(async () => (await db().sessions.get(localSession().id))?.exercises[0]?.exerciseId)
      .toBe(dip.id);
  });
});
