import { randomUUID } from 'node:crypto';
import { inArray, isNull, and } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { normalizeSearch } from '@/lib/search';
import * as schema from '@/server/db/schema';
import { exercise, exerciseTranslation } from '@/server/db/schema';
import { substitutesQuerySchema } from '@/shared/schemas/substitution';
import { withRollback } from '@/test/db';
import type { Tx } from '../queries';
import { listSubstitutes } from '../substitution-service';

// Every case talks to the remote database, which has the seed catalog.
vi.setConfig({ testTimeout: 30_000 });

const query = (input: Record<string, unknown> = {}) => substitutesQuerySchema.parse(input);

async function insertUser(tx: Tx): Promise<string> {
  const [row] = await tx
    .insert(schema.user)
    .values({ name: 'test', email: `test-substitutes-${randomUUID()}@example.com` })
    .returning({ id: schema.user.id });
  if (!row) throw new Error('No user');
  return row.id;
}

async function insertExercise(tx: Tx, name: string, ownerId: string | null): Promise<string> {
  const [row] = await tx
    .insert(exercise)
    .values({
      ownerId,
      slug: ownerId ? null : `test-${randomUUID()}`,
      primaryMuscles: ['neck'],
      equipment: ['band'],
      movementPattern: 'isolation',
      trackingType: 'weight_reps',
      popularity: ownerId ? null : 1,
    })
    .returning({ id: exercise.id });
  if (!row) throw new Error('No exercise');
  await tx.insert(exerciseTranslation).values({
    exerciseId: row.id,
    locale: 'en',
    name,
    searchName: normalizeSearch(name),
  });
  return row.id;
}

async function slugIds(tx: Tx, slugs: string[]): Promise<Map<string, string>> {
  const rows = await tx
    .select({ id: exercise.id, slug: exercise.slug })
    .from(exercise)
    .where(and(inArray(exercise.slug, slugs), isNull(exercise.ownerId)));
  return new Map(rows.map((row) => [row.slug ?? '', row.id]));
}

describe('listSubstitutes', () => {
  it('ranks the seed catalog as the shared function does', async () => {
    await withRollback(async (tx) => {
      const user = await insertUser(tx);
      const ids = await slugIds(tx, [
        'barbell-bench-press',
        'dumbbell-bench-press',
        'incline-dumbbell-press',
        'machine-chest-press',
      ]);
      const bench = ids.get('barbell-bench-press')!;

      const result = await listSubstitutes(
        user,
        'en',
        bench,
        query({ reason: 'busy', exclude: 'barbell' }),
        tx,
      );

      expect(result.items).toHaveLength(10);
      expect(result.items.slice(0, 3).map((item) => item.exercise.id)).toEqual([
        ids.get('dumbbell-bench-press'),
        ids.get('incline-dumbbell-press'),
        ids.get('machine-chest-press'),
      ]);
      expect(result.items[0]).toMatchObject({
        matchedPrimaryMuscles: ['chest'],
        exercise: { section: null, isOwn: false },
      });
      expect(result.items.every((item) => item.exercise.id !== bench)).toBe(true);
    });
  });

  it('uses the saved gym and the limit', async () => {
    await withRollback(async (tx) => {
      const user = await insertUser(tx);
      await tx.insert(schema.gymProfile).values({ userId: user, equipment: [] });
      const bench = (await slugIds(tx, ['barbell-bench-press'])).get('barbell-bench-press')!;

      const result = await listSubstitutes(user, 'en', bench, query({ limit: '3' }), tx);

      expect(result.items).toHaveLength(3);
      expect(result.items.every((item) => item.gymEquipment.length === 0)).toBe(true);
    });
  });

  it("never returns another user's own exercise, and 404s for it", async () => {
    await withRollback(async (tx) => {
      const owner = await insertUser(tx);
      const other = await insertUser(tx);
      const system = await insertExercise(tx, 'Test Neck System', null);
      const own = await insertExercise(tx, 'Test Neck Own', owner);

      const forOwner = await listSubstitutes(owner, 'en', system, query(), tx);
      const forOther = await listSubstitutes(other, 'en', system, query(), tx);

      expect(forOwner.items.map((item) => item.exercise.id)).toContain(own);
      expect(forOwner.items.find((item) => item.exercise.id === own)?.exercise.isOwn).toBe(true);
      expect(forOther.items.map((item) => item.exercise.id)).not.toContain(own);
      await expect(listSubstitutes(other, 'en', own, query(), tx)).rejects.toMatchObject({
        code: 'EXERCISE_NOT_FOUND',
      });
      await expect(listSubstitutes(other, 'en', randomUUID(), query(), tx)).rejects.toMatchObject({
        code: 'EXERCISE_NOT_FOUND',
      });
    });
  });
});
