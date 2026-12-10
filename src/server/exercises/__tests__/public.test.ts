import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { exercise, profile, user, workoutSession } from '@/server/db/schema';
import { DomainError } from '@/server/http/errors';
import { listProgressExercises } from '@/server/progress/service';
import { putSession, putSet } from '@/server/sessions/service';
import { pullChanges } from '@/server/sync/pull';
import { putWorkout } from '@/server/workouts/service';
import {
  createExerciseInputSchema,
  updateExerciseInputSchema,
  type ListExercisesQuery,
} from '@/shared/schemas/exercise';
import { putSessionInputSchema, putSetInputSchema } from '@/shared/schemas/session';
import { substitutesQuerySchema } from '@/shared/schemas/substitution';
import type { PullResponse } from '@/shared/schemas/sync';
import { putWorkoutInputSchema } from '@/shared/schemas/workout';
import { deleteUsersByEmail, testPrefix, withRollback } from '@/test/db';
import { benchExerciseId, newHistoryUser, newHistoryWorkout } from '@/test/history-fixtures';
import type { Tx } from '../queries';
import { findExercise, listExercises } from '../service';
import { listSubstitutes } from '../substitution-service';
import {
  createOwnExercise,
  deleteFrame,
  deleteOwnExercise,
  putFrame,
  updateOwnExercise,
} from '../write-service';

vi.mock('@/server/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/storage')>();
  return {
    ...actual,
    ensureBucket: vi.fn(async () => {}),
    putObject: vi.fn(async () => {}),
    copyObject: vi.fn(async () => {}),
    removeObjects: vi.fn(async () => {}),
    isStorageConfigured: vi.fn(() => true),
    signUrls: vi.fn(async (_bucket: string, keys: readonly string[]) => {
      return new Map(keys.map((key) => [key, `https://signed.example.com/${key}`]));
    }),
  };
});

const storage = await import('@/server/storage');

vi.setConfig({ testTimeout: 60_000 });

const PREFIX = testPrefix('exercises-public');

afterAll(async () => {
  await deleteUsersByEmail(`${PREFIX}-%@example.com`);
});

beforeEach(() => {
  vi.clearAllMocks();
});

const listQuery: ListExercisesQuery = { muscle: [], equipment: [], limit: 100 };

const create = (input: Record<string, unknown> = {}) =>
  createExerciseInputSchema.parse({
    name: `Public ${randomUUID().slice(0, 8)}`,
    primaryMuscles: ['chest'],
    equipment: ['band'],
    trackingType: 'weight_reps',
    ...input,
  });

const patch = (input: Record<string, unknown>) => updateExerciseInputSchema.parse(input);

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
}

/** Author A with one public exercise, and user B. */
async function setup(tx: Tx, input: Record<string, unknown> = {}) {
  const authorId = await newHistoryUser(tx, PREFIX);
  const otherId = await newHistoryUser(tx, PREFIX);
  await tx.update(profile).set({ displayName: 'Anna' }).where(eq(profile.userId, authorId));
  const id = randomUUID();
  await createOwnExercise(authorId, 'en', id, create({ isPublic: true, ...input }), tx);
  return { authorId, otherId, id };
}

/** A session with the exercise; its workout holds only a system exercise, so the use is the session. */
async function sessionWith(tx: Tx, userId: string, exerciseId: string) {
  const workoutId = await newHistoryWorkout(tx, userId, await benchExerciseId());
  const entryId = randomUUID();
  const info = {
    id: exerciseId,
    name: 'Exercise',
    trackingType: 'weight_reps',
    laterality: null,
    thumbnailUrl: null,
  };
  const targets = {
    targetSets: 3,
    targetRepsMin: null,
    targetRepsMax: null,
    targetWeightKg: null,
    targetDurationSec: null,
    targetDistanceM: null,
    notes: null,
  };
  const sessionId = randomUUID();
  await putSession(
    userId,
    sessionId,
    putSessionInputSchema.parse({
      workoutId,
      workoutSnapshot: {
        workoutId,
        name: 'Push Day',
        description: null,
        exercises: [{ id: entryId, exerciseId, ...targets, exercise: info }],
      },
      exercises: [{ id: entryId, exerciseId, plannedSets: 3, ...targets, exercise: info }],
      startedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    }),
    tx,
  );
  return { sessionId, entryId };
}

async function pullAll(userId: string, since: string | null | undefined, tx: Tx) {
  const pages: PullResponse[] = [];
  let next = since ?? undefined;
  for (;;) {
    const page = await pullChanges(userId, next, tx);
    pages.push(page);
    if (!page.nextCursor) return { pages, cursor: page.cursor };
    next = page.nextCursor;
  }
}

const pulledExercise = (pages: PullResponse[], id: string) =>
  pages.flatMap((page) => page.changes.exercises).find((item) => item.id === id);

describe('public exercises (spec 30)', () => {
  it('lists a public exercise for other users under Community, and under Mine for the author (AC1, AC2)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx, { name: 'Band Fly Unique' });

      const all = await listExercises(otherId, 'en', listQuery, tx);
      expect(all.items).toContainEqual(
        expect.objectContaining({ id, isOwn: false, isPublic: true }),
      );
      const search = await listExercises(otherId, 'en', { ...listQuery, q: 'band fly uniq' }, tx);
      expect(search.items.map((item) => item.id)).toEqual([id]);
      const community = await listExercises(otherId, 'en', { ...listQuery, community: '1' }, tx);
      expect(community.items.map((item) => item.id)).toContain(id);
      expect(community.items.every((item) => item.isPublic && !item.isOwn)).toBe(true);

      const mine = await listExercises(authorId, 'en', { ...listQuery, mine: '1' }, tx);
      expect(mine.items).toEqual([expect.objectContaining({ id, isOwn: true, isPublic: true })]);
      const own = await listExercises(authorId, 'en', { ...listQuery, community: '1' }, tx);
      expect(own.items.map((item) => item.id)).not.toContain(id);
    });
  });

  it('shows the author, and the new name after a profile change (AC4)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);

      expect(await findExercise(otherId, 'en', id, tx)).toMatchObject({
        isOwn: false,
        isPublic: true,
        inUse: false,
        author: { deleted: false, displayName: 'Anna', avatarEmoji: 'fox', avatarColor: 1 },
      });
      expect(await findExercise(authorId, 'en', id, tx)).toMatchObject({ author: null });

      const first = await pullAll(otherId, undefined, tx);
      await tx
        .update(profile)
        .set({ displayName: 'Anna K', updatedAt: sql`now()` })
        .where(eq(profile.userId, authorId));
      expect((await findExercise(otherId, 'en', id, tx))?.author).toMatchObject({
        displayName: 'Anna K',
      });
      const next = await pullAll(otherId, first.cursor, tx);
      expect(pulledExercise(next.pages, id)?.author).toMatchObject({ displayName: 'Anna K' });
    });
  });

  it('lets another user train it, and shows the author edits to them (AC5, AC6)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);

      await putWorkout(
        otherId,
        'en',
        randomUUID(),
        putWorkoutInputSchema.parse({
          name: 'Push Day',
          exercises: [{ id: randomUUID(), exerciseId: id }],
        }),
        tx,
      );
      const { sessionId, entryId } = await sessionWith(tx, otherId, id);
      await putSet(
        otherId,
        randomUUID(),
        putSetInputSchema.parse({
          sessionId,
          sessionExerciseId: entryId,
          exerciseId: id,
          setIndex: 0,
          weightKg: 40,
          reps: 10,
          durationSec: null,
          distanceM: null,
          completedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        }),
        tx,
      );
      await tx
        .update(workoutSession)
        .set({ status: 'completed', finishedAt: new Date() })
        .where(eq(workoutSession.id, sessionId));
      const progress = await listProgressExercises(otherId, 'en', tx);
      expect(progress.items.map((item) => item.exerciseId)).toContain(id);

      await updateOwnExercise(
        authorId,
        'en',
        id,
        patch({ name: 'Renamed Fly', primaryMuscles: ['shoulders'] }),
        tx,
      );
      expect(await findExercise(otherId, 'en', id, tx)).toMatchObject({
        name: 'Renamed Fly',
        primaryMuscles: ['shoulders'],
      });
    });
  });

  it('locks the tracking type of a public exercise (AC7)', async () => {
    await withRollback(async (tx) => {
      const { authorId, id } = await setup(tx);
      expect(
        await codeOf(updateOwnExercise(authorId, 'en', id, patch({ trackingType: 'time' }), tx)),
      ).toBe('EXERCISE_TRACKING_LOCKED');
      await expect(
        updateOwnExercise(authorId, 'en', id, patch({ trackingType: 'weight_reps' }), tx),
      ).resolves.toMatchObject({ trackingType: 'weight_reps' });
    });
  });

  it('is read-only for other users, and a private exercise is not found (AC8)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      const privateId = randomUUID();
      await createOwnExercise(authorId, 'en', privateId, create(), tx);
      const file = { bytes: new Uint8Array([1]), type: 'image/jpeg' };

      for (const [target, code] of [
        [id, 'EXERCISE_READ_ONLY'],
        [privateId, 'EXERCISE_NOT_FOUND'],
      ] as const) {
        expect(
          await codeOf(updateOwnExercise(otherId, 'en', target, patch({ name: 'X' }), tx)),
        ).toBe(code);
        expect(await codeOf(deleteOwnExercise(otherId, target, tx))).toBe(code);
        expect(await codeOf(putFrame(otherId, 'en', target, randomUUID(), file, tx))).toBe(code);
        expect(await codeOf(deleteFrame(otherId, 'en', target, randomUUID(), tx))).toBe(code);
      }
    });
  });

  it('unpublishes when only the author uses it, and others stop listing it (AC9, AC11)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      await newHistoryWorkout(tx, authorId, id);
      await sessionWith(tx, authorId, id);

      await updateOwnExercise(authorId, 'en', id, patch({ isPublic: false }), tx);

      const list = await listExercises(otherId, 'en', listQuery, tx);
      expect(list.items.map((item) => item.id)).not.toContain(id);
      expect(await findExercise(otherId, 'en', id, tx)).toBeNull();
      const { pages } = await pullAll(otherId, undefined, tx);
      expect(pulledExercise(pages, id)).toBeUndefined();
    });
  });

  it('blocks unpublish and delete while another user has it in a workout or a session (AC10)', async () => {
    await withRollback(async (tx) => {
      const inWorkout = await setup(tx);
      await newHistoryWorkout(tx, inWorkout.otherId, inWorkout.id);
      expect(await findExercise(inWorkout.authorId, 'en', inWorkout.id, tx)).toMatchObject({
        inUse: true,
      });
      expect(
        await codeOf(
          updateOwnExercise(inWorkout.authorId, 'en', inWorkout.id, patch({ isPublic: false }), tx),
        ),
      ).toBe('EXERCISE_IN_USE');
      expect(await codeOf(deleteOwnExercise(inWorkout.authorId, inWorkout.id, tx))).toBe(
        'EXERCISE_IN_USE',
      );

      const inSession = await setup(tx);
      await sessionWith(tx, inSession.otherId, inSession.id);
      expect(await codeOf(deleteOwnExercise(inSession.authorId, inSession.id, tx))).toBe(
        'EXERCISE_IN_USE',
      );
    });
  });

  it('accepts a session made offline before an unpublish, and keeps it readable for that user (AC12, AC13)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      await updateOwnExercise(authorId, 'en', id, patch({ isPublic: false }), tx);

      await sessionWith(tx, otherId, id);

      expect(await findExercise(otherId, 'en', id, tx)).toMatchObject({ id, isPublic: false });
      const list = await listExercises(otherId, 'en', listQuery, tx);
      expect(list.items.map((item) => item.id)).not.toContain(id);
      expect(await codeOf(deleteOwnExercise(authorId, id, tx))).toBe('EXERCISE_IN_USE');

      const stranger = await newHistoryUser(tx, PREFIX);
      expect(await findExercise(stranger, 'en', id, tx)).toBeNull();
    });
  });

  it('lets a user duplicate an exercise that they use after an unpublish (review 30)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      await updateOwnExercise(authorId, 'en', id, patch({ isPublic: false }), tx);
      await sessionWith(tx, otherId, id);

      const copy = await createOwnExercise(
        otherId,
        'en',
        randomUUID(),
        create({ sourceExerciseId: id }),
        tx,
      );
      expect(copy).toMatchObject({ isOwn: true, sourceExerciseId: id });

      const stranger = await newHistoryUser(tx, PREFIX);
      expect(
        await codeOf(
          createOwnExercise(stranger, 'en', randomUUID(), create({ sourceExerciseId: id }), tx),
        ),
      ).toBe('EXERCISE_NOT_FOUND');
    });
  });

  it('locks the tracking type of a private exercise that others still use (review 30)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      await updateOwnExercise(authorId, 'en', id, patch({ isPublic: false }), tx);
      await sessionWith(tx, otherId, id);

      expect(
        await codeOf(updateOwnExercise(authorId, 'en', id, patch({ trackingType: 'time' }), tx)),
      ).toBe('EXERCISE_TRACKING_LOCKED');
      expect((await findExercise(authorId, 'en', id, tx))?.inUse).toBe(true);

      const privateId = randomUUID();
      await createOwnExercise(authorId, 'en', privateId, create(), tx);
      await updateOwnExercise(authorId, 'en', privateId, patch({ trackingType: 'time' }), tx);
      expect((await findExercise(authorId, 'en', privateId, tx))?.inUse).toBe(false);
    });
  });

  it('pulls community exercises, and a tombstone or an unlisted row after an unpublish (AC14)', async () => {
    await withRollback(async (tx) => {
      const unused = await setup(tx);
      const used = await setup(tx);
      const reader = unused.otherId;

      const first = await pullAll(reader, undefined, tx);
      expect(pulledExercise(first.pages, unused.id)).toMatchObject({
        isPublic: true,
        isListed: true,
        deletedAt: null,
        author: { deleted: false, displayName: 'Anna' },
      });

      await updateOwnExercise(unused.authorId, 'en', unused.id, patch({ isPublic: false }), tx);
      await updateOwnExercise(used.authorId, 'en', used.id, patch({ isPublic: false }), tx);
      // The offline case: the reader's workout arrives after the unpublish.
      await newHistoryWorkout(tx, reader, used.id);

      const next = await pullAll(reader, first.cursor, tx);
      expect(pulledExercise(next.pages, unused.id)?.deletedAt).not.toBeNull();
      expect(pulledExercise(next.pages, used.id)).toMatchObject({
        isListed: false,
        deletedAt: null,
      });
    });
  });

  it('skips a former public exercise in swap suggestions (AC9, AC15)', async () => {
    await withRollback(async (tx) => {
      const listed = await setup(tx);
      const hidden = await setup(tx);
      await updateOwnExercise(hidden.authorId, 'en', hidden.id, patch({ isPublic: false }), tx);
      const query = substitutesQuerySchema.parse({ limit: 10 });

      const own = randomUUID();
      await createOwnExercise(listed.otherId, 'en', own, create(), tx);
      const result = await listSubstitutes(listed.otherId, 'en', own, query, tx);
      const ids = result.items.map((item) => item.exercise.id);
      expect(ids).not.toContain(hidden.id);
      const all = await listExercises(listed.otherId, 'en', listQuery, tx);
      expect(all.items.map((item) => item.id)).toContain(listed.id);
    });
  });

  it('shows a public exercise in its only language in the other UI language (AC17)', async () => {
    await withRollback(async (tx) => {
      const authorId = await newHistoryUser(tx, PREFIX);
      const otherId = await newHistoryUser(tx, PREFIX);
      const id = randomUUID();
      await createOwnExercise(
        authorId,
        'uk',
        id,
        create({ name: 'Розведення', isPublic: true }),
        tx,
      );
      expect(await findExercise(otherId, 'en', id, tx)).toMatchObject({ name: 'Розведення' });
    });
  });

  it('duplicates a community exercise with private copies of its photos (AC16)', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      await putFrame(
        authorId,
        'en',
        id,
        randomUUID(),
        {
          bytes: new Uint8Array(
            await (
              await import('sharp')
            )
              .default({
                create: { width: 40, height: 30, channels: 3, background: { r: 1, g: 2, b: 3 } },
              })
              .jpeg()
              .toBuffer(),
          ),
          type: 'image/jpeg',
        },
        tx,
      );
      vi.mocked(storage.copyObject).mockClear();

      const copyId = randomUUID();
      const copy = await createOwnExercise(
        otherId,
        'en',
        copyId,
        create({ sourceExerciseId: id }),
        tx,
      );

      expect(copy).toMatchObject({ isOwn: true, isPublic: false, sourceExerciseId: id });
      expect(copy.frames).toHaveLength(1);
      expect(vi.mocked(storage.copyObject).mock.calls[0]?.[0]).toBe('exercise-user-media');
      expect((await findExercise(authorId, 'en', id, tx))?.isOwn).toBe(true);
    });
  });

  it('keeps the first publish time on a repeat of the same create', async () => {
    await withRollback(async (tx) => {
      const authorId = await newHistoryUser(tx, PREFIX);
      const id = randomUUID();
      const input = create({ isPublic: true });
      await createOwnExercise(authorId, 'en', id, input, tx);
      const [first] = await tx.select().from(exercise).where(eq(exercise.id, id));
      await createOwnExercise(authorId, 'en', id, input, tx);
      const rows = await tx.select().from(exercise).where(eq(exercise.id, id));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.publishedAt).toEqual(first?.publishedAt);
    });
  });

  it('keeps a public exercise without an author when the account is deleted', async () => {
    await withRollback(async (tx) => {
      const { authorId, otherId, id } = await setup(tx);
      const privateId = randomUUID();
      await createOwnExercise(authorId, 'en', privateId, create(), tx);

      await tx.delete(user).where(eq(user.id, authorId));

      const [kept] = await tx.select().from(exercise).where(eq(exercise.id, id));
      expect(kept?.ownerId).toBeNull();
      expect(await tx.select().from(exercise).where(eq(exercise.id, privateId))).toEqual([]);
      expect(await findExercise(otherId, 'en', id, tx)).toMatchObject({
        isOwn: false,
        author: { deleted: true },
      });
      expect(await codeOf(updateOwnExercise(otherId, 'en', id, patch({ name: 'Y' }), tx))).toBe(
        'EXERCISE_READ_ONLY',
      );
    });
  });
});
