import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GYM_EQUIPMENT_KEYS, type GymEquipment } from '@/constants/gym';
import type { SubstitutionReason } from '@/constants/substitution';
import { seedCatalogSchema } from '@/server/db/seed/seed-schema';
import {
  excludeChoices,
  prefilledExclusions,
  rankSubstitutes,
  type SubstitutionExercise,
} from '../index';

// The real seed catalog, so the cases check the suggestions a user sees.
const catalog: SubstitutionExercise[] = seedCatalogSchema
  .parse(
    JSON.parse(
      readFileSync(new URL('../../../server/db/seed/exercises.json', import.meta.url), 'utf8'),
    ),
  )
  .map((entry) => ({
    id: entry.slug,
    name: entry.translations.en.name,
    primaryMuscles: entry.primaryMuscles,
    secondaryMuscles: entry.secondaryMuscles,
    movementPattern: entry.movementPattern,
    mechanic: entry.mechanic,
    trackingType: entry.trackingType,
    difficulty: entry.difficulty,
    popularity: entry.popularity ?? null,
    gymEquipment: entry.gymEquipment,
  }));

const bySlug = new Map(catalog.map((item) => [item.id, item]));

function planned(slug: string): SubstitutionExercise {
  const item = bySlug.get(slug);
  if (!item) throw new Error(`No seed exercise ${slug}`);
  return item;
}

function rank(
  slug: string,
  options: {
    reason?: SubstitutionReason | null;
    excluded?: GymEquipment[];
    gym?: GymEquipment[] | null;
    skip?: string[];
    limit?: number;
    candidates?: SubstitutionExercise[];
  } = {},
) {
  const plan = options.candidates?.find((item) => item.id === slug) ?? planned(slug);
  const reason = options.reason ?? null;
  return rankSubstitutes({
    planned: plan,
    candidates: options.candidates ?? catalog,
    reason,
    excluded: options.excluded ?? prefilledExclusions(plan.gymEquipment, reason),
    gymEquipment: options.gym === undefined ? null : options.gym,
    skipIds: options.skip ?? [],
    locale: 'en',
    limit: options.limit,
  });
}

const ids = (items: { exercise: { id: string } }[]) => items.map((item) => item.exercise.id);

function fixture(id: string, overrides: Partial<SubstitutionExercise> = {}): SubstitutionExercise {
  return {
    id,
    name: id,
    primaryMuscles: ['chest'],
    secondaryMuscles: [],
    movementPattern: 'horizontal_push',
    mechanic: 'compound',
    trackingType: 'weight_reps',
    difficulty: 1,
    popularity: 50,
    gymEquipment: [],
    ...overrides,
  };
}

describe('prefilledExclusions', () => {
  it.each([
    { slug: 'barbell-bench-press', reason: 'busy', expected: ['barbell'] },
    { slug: 'barbell-bench-press', reason: 'missing', expected: ['barbell'] },
    { slug: 'barbell-bench-press', reason: 'discomfort', expected: [] },
    { slug: 'barbell-bench-press', reason: null, expected: [] },
    { slug: 'lat-pulldown', reason: 'busy', expected: ['cable_station', 'pulldown_row_station'] },
    { slug: 'push-up', reason: 'busy', expected: [] },
  ] as const)('$slug with $reason → $expected', ({ slug, reason, expected }) => {
    expect(prefilledExclusions(planned(slug).gymEquipment, reason)).toEqual(expected);
  });

  it('lists the chips of an exercise in display order', () => {
    expect(excludeChoices(planned('barbell-bench-press').gymEquipment)).toEqual([
      'barbell',
      'flat_bench',
      'squat_rack',
    ]);
    expect(excludeChoices(planned('push-up').gymEquipment)).toEqual([]);
  });
});

describe('rankSubstitutes on the seed catalog', () => {
  it.each([
    {
      name: 'bench press, busy: dumbbell and machine presses first',
      slug: 'barbell-bench-press',
      reason: 'busy' as const,
      top: ['dumbbell-bench-press', 'incline-dumbbell-press', 'machine-chest-press'],
    },
    {
      name: 'back squat, busy: dumbbell, Smith and leg press',
      slug: 'barbell-back-squat',
      reason: 'busy' as const,
      top: ['dumbbell-squat', 'smith-machine-squat', 'leg-press'],
    },
    {
      name: 'bench press, discomfort: other movements first',
      slug: 'barbell-bench-press',
      reason: 'discomfort' as const,
      top: ['chest-dip', 'dumbbell-pullover', 'cable-crossover'],
    },
  ])('$name', ({ slug, reason, top }) => {
    expect(ids(rank(slug, { reason })).slice(0, 3)).toEqual(top);
  });

  it('bench press, busy: no result needs a barbell with no alternative', () => {
    const results = rank('barbell-bench-press', { reason: 'busy' });
    expect(results).toHaveLength(10);
    for (const { exercise } of results) {
      expect(exercise.gymEquipment.some((group) => group.every((item) => item === 'barbell'))).toBe(
        false,
      );
    }
  });

  it('bench press, no reason: push-up is not in the top 3, because the tracking type differs', () => {
    expect(ids(rank('barbell-bench-press')).slice(0, 3)).not.toContain('push-up');
  });

  it('bench press, discomfort: no horizontal push in the top 3', () => {
    for (const { exercise } of rank('barbell-bench-press', { reason: 'discomfort' }).slice(0, 3)) {
      expect(exercise.movementPattern).not.toBe('horizontal_push');
    }
  });

  it('back squat, discomfort: lunges first', () => {
    for (const { exercise } of rank('barbell-back-squat', { reason: 'discomfort' }).slice(0, 3)) {
      expect(exercise.movementPattern).toBe('lunge');
    }
  });

  it('lat pulldown, missing, in a gym with cables only: nothing fits', () => {
    expect(
      rank('lat-pulldown', { reason: 'missing', gym: ['pulldown_row_station', 'cable_station'] }),
    ).toEqual([]);
  });

  it('lat pulldown, busy: a crossover still meets a cable group', () => {
    expect(ids(rank('lat-pulldown', { reason: 'busy' }))).toContain('kneeling-high-pulley-row');
  });

  it('triceps pushdown, busy, in a gym with a cable station and dumbbells: no cable result', () => {
    const results = rank('triceps-pushdown', {
      reason: 'busy',
      gym: ['cable_station', 'dumbbells'],
    });
    expect(results.length).toBeGreaterThan(0);
    for (const { exercise } of results) {
      expect(exercise.gymEquipment.flat()).not.toContain('cable_station');
      expect(exercise.gymEquipment.flat()).not.toContain('cable_crossover');
    }
  });

  it('an empty gym leaves only exercises that need nothing', () => {
    const results = rank('barbell-bench-press', { gym: [] });
    expect(results.length).toBeGreaterThan(0);
    for (const { exercise } of results) expect(exercise.gymEquipment).toEqual([]);
  });

  it('no saved gym gives the same result as a gym with every item', () => {
    expect(ids(rank('barbell-bench-press', { gym: null }))).toEqual(
      ids(rank('barbell-bench-press', { gym: [...GYM_EQUIPMENT_KEYS] })),
    );
  });

  it('every result is available in the gym without the excluded items', () => {
    const gym: GymEquipment[] = ['dumbbells', 'flat_bench', 'cable_station', 'barbell'];
    for (const { exercise } of rank('barbell-bench-press', { reason: 'busy', gym })) {
      expect(
        exercise.gymEquipment.every((group) =>
          group.some((item) => item !== 'barbell' && gym.includes(item)),
        ),
      ).toBe(true);
    }
  });

  it('skips the exercises already in the session', () => {
    const results = rank('barbell-bench-press', {
      reason: 'busy',
      skip: ['dumbbell-bench-press'],
    });
    expect(ids(results)).not.toContain('dumbbell-bench-press');
    expect(ids(results)).not.toContain('barbell-bench-press');
  });

  it.each([3, 10])('returns at most %i results', (limit) => {
    expect(rank('barbell-bench-press', { limit })).toHaveLength(limit);
  });

  it('push-up, busy: needs nothing, so nothing is excluded', () => {
    expect(rank('push-up', { reason: 'busy' }).length).toBeGreaterThan(0);
  });

  it('returns the shared primary muscles', () => {
    expect(rank('barbell-bench-press')[0]?.matchedPrimaryMuscles).toEqual(['chest']);
  });
});

describe('rankSubstitutes rules', () => {
  it('orders equal scores by popularity, then by name', () => {
    const candidates = [
      fixture('plan'),
      fixture('b', { popularity: 10 }),
      fixture('a', { popularity: 10 }),
      fixture('top', { popularity: 90 }),
    ];
    expect(ids(rank('plan', { candidates }))).toEqual(['top', 'a', 'b']);
  });

  it('an isolation pattern alone does not make a candidate', () => {
    const candidates = [
      fixture('plan', { primaryMuscles: ['biceps'], movementPattern: 'isolation' }),
      fixture('other', { primaryMuscles: ['calves'], movementPattern: 'isolation' }),
    ];
    expect(rank('plan', { candidates })).toEqual([]);
  });

  it('the same non-isolation pattern makes a candidate with no shared muscle', () => {
    const candidates = [
      fixture('plan', { primaryMuscles: ['chest'] }),
      fixture('other', { primaryMuscles: ['triceps'] }),
    ];
    expect(ids(rank('plan', { candidates }))).toEqual(['other']);
  });

  it('null pattern, mechanic and difficulty give no points', () => {
    const candidates = [
      fixture('plan', { movementPattern: null, mechanic: null, difficulty: null }),
      fixture('other', { movementPattern: null, mechanic: null, difficulty: null }),
    ];
    // One shared primary muscle (3) and the same tracking type (2).
    expect(rank('plan', { candidates })[0]?.score).toBe(5);
  });

  it('counts each candidate once', () => {
    const candidates = [fixture('plan'), fixture('twice'), fixture('twice')];
    expect(ids(rank('plan', { candidates }))).toEqual(['twice']);
  });
});
