import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { applyPullPage, pullTables } from '@/services/sync/apply';
import type { SyncChanges, SyncExercise } from '@/shared/schemas/sync';
import { localExercise } from '@/test/local-data';
import { closeLocalDbs, openLocalDb } from '../db';
import { searchLocalExercises } from '../exercises';
import { pendingEntityIds } from '../outbox';
import { localSubstitutes } from '../substitutes';

afterEach(async () => {
  closeLocalDbs();
  await Promise.all(
    (await Dexie.getDatabaseNames())
      .filter((name) => name.startsWith('pampojo-'))
      .map((name) => Dexie.delete(name)),
  );
});

const filters = {
  q: '',
  muscles: [],
  equipment: [],
  mine: false,
  community: false,
  gym: false,
};
const author = {
  deleted: false,
  displayName: 'John Smith',
  avatarEmoji: 'fox',
  avatarColor: 1,
} as const;
const press = { movementPattern: 'horizontal_push', mechanic: 'compound' } as const;

async function setup() {
  const db = openLocalDb(crypto.randomUUID());
  const system = localExercise('Bench Press', { ...press, popularity: 100 });
  const community = localExercise('Band Press', {
    ...press,
    popularity: null,
    isPublic: true,
    isListed: true,
    author,
  });
  const ownPublic = localExercise('My Press', {
    ...press,
    isOwn: 1,
    popularity: null,
    isPublic: true,
    isListed: true,
  });
  const unlisted = localExercise('Former Press', {
    ...press,
    popularity: null,
    isPublic: false,
    isListed: false,
    author,
  });
  await db.exercises.bulkPut([system, community, ownPublic, unlisted]);
  return { db, system, community, ownPublic, unlisted };
}

describe('community exercises on the device (spec 30)', () => {
  it('lists community rows offline, filters them, and hides unlisted rows (AC14)', async () => {
    const { db, system, community, ownPublic, unlisted } = await setup();

    const all = await searchLocalExercises(db, filters, 'en', null);
    const ids = all.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining([system.id, community.id, ownPublic.id]));
    expect(ids).not.toContain(unlisted.id);
    expect(all.find((item) => item.id === community.id)).toMatchObject({
      isOwn: false,
      isPublic: true,
    });

    const only = await searchLocalExercises(db, { ...filters, community: true }, 'en', null);
    expect(only.map((item) => item.id)).toEqual([community.id]);
  });

  it('ranks community rows in swaps and skips unlisted ones (AC15)', async () => {
    const { db, system, community, unlisted } = await setup();

    const result = await localSubstitutes(
      db,
      { plannedId: system.id, reason: null, excluded: [], skipIds: [] },
      'en',
    );
    const ids = result.items.map(({ item }) => item.id);
    expect(ids).toContain(community.id);
    expect(ids).not.toContain(unlisted.id);

    const fromUnlisted = await localSubstitutes(
      db,
      { plannedId: unlisted.id, reason: null, excluded: [], skipIds: [] },
      'en',
    );
    expect(fromUnlisted.planned?.id).toBe(unlisted.id);
  });

  it('deletes a community row on a tombstone from the pull (AC14)', async () => {
    const { db, community } = await setup();
    const tombstone: SyncExercise = {
      ...community,
      isOwn: false,
      isPublic: false,
      isListed: false,
      author,
      deletedAt: '2026-12-10T10:00:00.000Z',
    };
    const changes: SyncChanges = {
      profile: null,
      gym: null,
      gymChanged: false,
      workouts: [],
      scheduleRules: [],
      exercises: [tombstone],
      lastPerformance: [],
      sessions: [],
      setLogs: [],
      measurements: [],
    };

    await db.transaction('rw', pullTables(db), async () =>
      applyPullPage(db, changes, await pendingEntityIds(db)),
    );

    expect(await db.exercises.get(community.id)).toBeUndefined();
  });
});
