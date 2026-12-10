import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/server/auth/session';
import { getDb } from '@/server/db/client';
import { exercise } from '@/server/db/schema';
import { GET } from '../[id]/substitutes/route';

vi.mock('@/server/auth/session', () => ({ getSession: vi.fn() }));
vi.setConfig({ testTimeout: 30_000 });

const BASE = 'http://localhost/api/v1/exercises';
let bench = '';

beforeAll(async () => {
  const [row] = await getDb()
    .select({ id: exercise.id })
    .from(exercise)
    .where(and(eq(exercise.slug, 'barbell-bench-press'), isNull(exercise.ownerId)));
  if (!row) throw new Error('The seed catalog has no bench press');
  bench = row.id;
  // A user id that has no rows: the catalog is public, and no gym means all equipment.
  vi.mocked(getSession).mockResolvedValue({
    user: { id: randomUUID() },
  } as Awaited<ReturnType<typeof getSession>>);
});

const call = (id: string, search: string) =>
  GET(new Request(`${BASE}/${id}/substitutes${search}`), { params: Promise.resolve({ id }) });

describe('GET /api/v1/exercises/{id}/substitutes', () => {
  it('returns ranked items for repeated exclude params', async () => {
    const response = await call(bench, '?reason=busy&exclude=barbell&exclude=squat_rack&limit=3');
    expect(response.status).toBe(200);
    const body = (await response.json()) as { items: { exercise: { id: string } }[] };
    expect(body.items).toHaveLength(3);
  });

  it.each([
    ['an unknown gym key', '?exclude=rocket'],
    ['an unknown reason', '?reason=bored'],
    ['a limit over 10', '?limit=11'],
    ['a bad skip id', '?skip=nope'],
  ])('returns 400 for %s', async (_name, search) => {
    const response = await call(bench, search);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('returns 404 for an unknown id', async () => {
    const response = await call(randomUUID(), '');
    expect(response.status).toBe(404);
  });
});
