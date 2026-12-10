import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { localExercise } from '@/test/local-data';
import { closeLocalDbs, openLocalDb } from '../db';
import { putLocalGym } from '../profile';
import { localSubstitutes } from '../substitutes';

afterEach(async () => {
  closeLocalDbs();
  await Promise.all(
    (await Dexie.getDatabaseNames())
      .filter((name) => name.startsWith('pampojo-'))
      .map((name) => Dexie.delete(name)),
  );
});

const press = {
  movementPattern: 'horizontal_push',
  mechanic: 'compound',
  difficulty: 1,
} as const;

async function setup() {
  const db = openLocalDb(crypto.randomUUID());
  const bench = localExercise('Bench Press', {
    ...press,
    gymEquipment: [['barbell'], ['flat_bench']],
    popularity: 100,
  });
  const dumbbell = localExercise('Dumbbell Bench Press', {
    ...press,
    gymEquipment: [['dumbbells'], ['flat_bench']],
    popularity: 90,
  });
  const machine = localExercise('Machine Chest Press', {
    ...press,
    gymEquipment: [['chest_press_machine']],
    popularity: 80,
  });
  const own = localExercise('My Floor Press', { ...press, isOwn: 1, popularity: null });
  const gone = localExercise('Deleted Press', { ...press, deletedAt: '2026-11-01T00:00:00Z' });
  const legs = localExercise('Leg Curl', { primaryMuscles: ['hamstrings'] });
  await db.exercises.bulkPut([bench, dumbbell, machine, own, gone, legs]);
  return { db, bench, dumbbell, machine, own };
}

const input = (plannedId: string, override = {}) => ({
  plannedId,
  reason: null,
  excluded: [],
  skipIds: [],
  ...override,
});

describe('localSubstitutes', () => {
  it('ranks system and own exercises from Dexie, without deleted rows (AC3)', async () => {
    const { db, bench, dumbbell, machine, own } = await setup();

    const result = await localSubstitutes(db, input(bench.id), 'en');

    expect(result.planned?.id).toBe(bench.id);
    expect(result.items.map(({ item }) => item.id)).toEqual([dumbbell.id, machine.id, own.id]);
    expect(result.items[0]).toMatchObject({
      item: { name: 'Dumbbell Bench Press', isOwn: false },
      matchedPrimaryMuscles: ['chest'],
    });
    expect(result.items[2]?.item.isOwn).toBe(true);
  });

  it('reads the local gym, and no gym means all items (AC2)', async () => {
    const { db, bench, dumbbell, own } = await setup();
    const all = await localSubstitutes(db, input(bench.id), 'en');
    expect(all.items).toHaveLength(3);

    await putLocalGym(db, {
      equipment: ['dumbbells', 'flat_bench'],
      updatedAt: '2026-11-01T00:00:00Z',
    });
    const gym = await localSubstitutes(db, input(bench.id), 'en');
    expect(gym.items.map(({ item }) => item.id)).toEqual([dumbbell.id, own.id]);

    const excluded = await localSubstitutes(db, input(bench.id, { excluded: ['dumbbells'] }), 'en');
    expect(excluded.items.map(({ item }) => item.id)).toEqual([own.id]);
  });

  it('skips exercises in the session, and returns nothing for an unknown plan', async () => {
    const { db, bench, dumbbell } = await setup();
    const skipped = await localSubstitutes(db, input(bench.id, { skipIds: [dumbbell.id] }), 'en');
    expect(skipped.items.map(({ item }) => item.id)).not.toContain(dumbbell.id);

    expect(await localSubstitutes(db, input(crypto.randomUUID()), 'en')).toEqual({
      planned: null,
      items: [],
    });
  });
});
