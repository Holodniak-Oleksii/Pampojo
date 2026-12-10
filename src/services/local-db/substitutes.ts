import type { GymEquipment } from '@/constants/gym';
import type { MuscleGroup } from '@/constants/exercise';
import type { SubstitutionReason } from '@/constants/substitution';
import type { ExerciseListItem } from '@/shared/schemas/exercise';
import { rankSubstitutes, type SubstitutionExercise } from '@/shared/substitution';
import type { LocalExercise, PampojoDb } from './db';
import { isListed, localExerciseName, toListItem } from './exercises';
import { getLocalGym } from './profile';

export interface LocalSubstitutesInput {
  plannedId: string;
  reason: SubstitutionReason | null;
  excluded: readonly GymEquipment[];
  skipIds: readonly string[];
}

export interface LocalSubstitutes {
  /** Null when the planned exercise is not on the device. */
  planned: ExerciseListItem | null;
  items: { item: ExerciseListItem; matchedPrimaryMuscles: MuscleGroup[] }[];
}

type Candidate = SubstitutionExercise & { row: LocalExercise };

function toCandidate(row: LocalExercise, lang: string): Candidate {
  return {
    row,
    id: row.id,
    name: localExerciseName(row, lang),
    primaryMuscles: row.primaryMuscles,
    secondaryMuscles: row.secondaryMuscles,
    movementPattern: row.movementPattern,
    mechanic: row.mechanic,
    trackingType: row.trackingType,
    difficulty: row.difficulty,
    popularity: row.popularity,
    gymEquipment: row.gymEquipment,
  };
}

/** Swap suggestions from the device copy, so a swap works offline (spec 18). */
export async function localSubstitutes(
  db: PampojoDb,
  input: LocalSubstitutesInput,
  lang: string,
): Promise<LocalSubstitutes> {
  const rows = await db.exercises.filter((row) => row.deletedAt === null).toArray();
  const all = rows.map((row) => toCandidate(row, lang));
  const planned = all.find((item) => item.id === input.plannedId);
  if (!planned) return { planned: null, items: [] };
  // A former public exercise can still be planned, but it is never a suggestion (spec 30).
  const candidates = all.filter((item) => isListed(item.row));
  // `undefined` (before the first pull) and `null` both mean that no gym is saved.
  const gym = (await getLocalGym(db)) ?? null;
  const ranked = rankSubstitutes({
    planned,
    candidates,
    reason: input.reason,
    excluded: input.excluded,
    gymEquipment: gym?.equipment ?? null,
    skipIds: input.skipIds,
    locale: lang,
  });
  return {
    planned: toListItem(planned.row, lang, null),
    items: ranked.map(({ exercise, matchedPrimaryMuscles }) => ({
      item: toListItem(exercise.row, lang, null),
      matchedPrimaryMuscles,
    })),
  };
}
