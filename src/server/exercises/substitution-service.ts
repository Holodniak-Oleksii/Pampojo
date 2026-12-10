import 'server-only';
import {
  DIFFICULTIES,
  EQUIPMENT_LIST,
  LATERALITY,
  MECHANIC,
  MOVEMENT_PATTERN,
  MUSCLE_GROUPS,
  type Difficulty,
  type Equipment,
  type Laterality,
  type Mechanic,
  type MovementPattern,
  type MuscleGroup,
} from '@/constants/exercise';
import type { Locale } from '@/i18n/config';
import { getDb } from '@/server/db/client';
import { findGym } from '@/server/gym/service';
import { DomainError } from '@/server/http/errors';
import type { SubstitutesQuery, SubstitutesResponse } from '@/shared/schemas/substitution';
import { rankSubstitutes, type SubstitutionExercise } from '@/shared/substitution';
import { EXERCISE_ERROR } from './errors';
import { resolveFrames } from './media';
import { listSubstitutionRows, type Executor, type SubstitutionRow } from './queries';
import { knownTrackingType, only, orNull, requirements } from './service';

type Candidate = SubstitutionExercise & { row: SubstitutionRow };

function toCandidate(row: SubstitutionRow): Candidate {
  return {
    row,
    id: row.id,
    name: row.name,
    primaryMuscles: only<MuscleGroup>(MUSCLE_GROUPS, row.primary_muscles),
    secondaryMuscles: only<MuscleGroup>(MUSCLE_GROUPS, row.secondary_muscles),
    movementPattern: orNull<MovementPattern>(Object.values(MOVEMENT_PATTERN), row.movement_pattern),
    mechanic: orNull<Mechanic>(Object.values(MECHANIC), row.mechanic),
    trackingType: knownTrackingType(row.tracking_type),
    difficulty: orNull<Difficulty>(DIFFICULTIES, row.difficulty),
    popularity: row.popularity,
    gymEquipment: requirements(row.gym_equipment),
  };
}

/** The deterministic swap suggestions for one exercise, with the user's gym (spec 18). */
export async function listSubstitutes(
  userId: string,
  locale: Locale,
  id: string,
  query: SubstitutesQuery,
  db: Executor = getDb(),
): Promise<SubstitutesResponse> {
  const candidates = (await listSubstitutionRows(db, { userId, locale, plannedId: id })).map(
    toCandidate,
  );
  const planned = candidates.find((item) => item.id === id);
  if (!planned) throw new DomainError(EXERCISE_ERROR.NOT_FOUND, 'Exercise not found');
  const gym = await findGym(userId, db);
  const ranked = rankSubstitutes({
    planned,
    candidates,
    reason: query.reason ?? null,
    excluded: query.exclude,
    gymEquipment: gym?.equipment ?? null,
    skipIds: query.skip,
    locale,
    limit: query.limit,
  });
  const frames = await resolveFrames(ranked.map((item) => item.exercise.row));
  return {
    items: ranked.map(({ exercise, score, matchedPrimaryMuscles }, index) => ({
      exercise: {
        id: exercise.id,
        name: exercise.name,
        primaryMuscles: [...exercise.primaryMuscles],
        equipment: only<Equipment>(EQUIPMENT_LIST, exercise.row.equipment),
        thumbnailUrl: frames[index]?.[0]?.thumbUrl ?? null,
        imageUrl: frames[index]?.[0]?.fullUrl ?? null,
        frames: frames[index] ?? [],
        section: null,
        isOwn: exercise.row.owner_id === userId,
        isPublic: exercise.row.is_public,
        gymEquipment: exercise.gymEquipment.map((group) => [...group]),
        trackingType: exercise.trackingType,
        laterality: orNull<Laterality>(Object.values(LATERALITY), exercise.row.laterality),
      },
      score,
      matchedPrimaryMuscles,
      gymEquipment: exercise.gymEquipment.map((group) => [...group]),
    })),
  };
}
