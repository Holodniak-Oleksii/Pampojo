import {
  MOVEMENT_PATTERN,
  type Difficulty,
  type Mechanic,
  type MovementPattern,
  type MuscleGroup,
  type TrackingType,
} from '@/constants/exercise';
import { GYM_EQUIPMENT_GROUPS, GYM_EQUIPMENT_KEYS, type GymEquipment } from '@/constants/gym';
import {
  SUBSTITUTES_MAX,
  SUBSTITUTION_REASON,
  type SubstitutionReason,
} from '@/constants/substitution';
import { isAvailableInGym } from '../gym';
import { PREFILL_GROUPS, SCORE } from './constants';

export type Requirements = readonly (readonly GymEquipment[])[];

export interface SubstitutionExercise {
  id: string;
  /** In the UI locale; only the tie order uses it. */
  name: string;
  primaryMuscles: readonly MuscleGroup[];
  secondaryMuscles: readonly MuscleGroup[];
  movementPattern: MovementPattern | null;
  mechanic: Mechanic | null;
  trackingType: TrackingType;
  difficulty: Difficulty | null;
  popularity: number | null;
  gymEquipment: Requirements;
}

export interface RankInput<T extends SubstitutionExercise = SubstitutionExercise> {
  planned: SubstitutionExercise;
  candidates: readonly T[];
  reason: SubstitutionReason | null;
  excluded: readonly GymEquipment[];
  /** `null` means no saved gym, so every item counts as available. */
  gymEquipment: readonly GymEquipment[] | null;
  skipIds: readonly string[];
  locale: string;
  limit?: number;
}

export interface RankedSubstitute<T extends SubstitutionExercise = SubstitutionExercise> {
  exercise: T;
  score: number;
  matchedPrimaryMuscles: MuscleGroup[];
}

function isCandidate(planned: SubstitutionExercise, candidate: SubstitutionExercise): boolean {
  if (candidate.primaryMuscles.some((muscle) => planned.primaryMuscles.includes(muscle)))
    return true;
  return (
    planned.movementPattern !== null &&
    planned.movementPattern !== MOVEMENT_PATTERN.ISOLATION &&
    candidate.movementPattern === planned.movementPattern
  );
}

function scoreOf(
  planned: SubstitutionExercise,
  candidate: SubstitutionExercise,
  reason: SubstitutionReason | null,
): { score: number; matched: MuscleGroup[] } {
  const matched = candidate.primaryMuscles.filter((muscle) =>
    planned.primaryMuscles.includes(muscle),
  );
  let score = matched.length * SCORE.primaryMuscle;
  if (planned.movementPattern !== null && candidate.movementPattern === planned.movementPattern) {
    score +=
      reason === SUBSTITUTION_REASON.DISCOMFORT ? SCORE.samePatternDiscomfort : SCORE.samePattern;
  }
  if (planned.mechanic !== null && candidate.mechanic === planned.mechanic) {
    score += SCORE.sameMechanic;
  }
  if (candidate.trackingType === planned.trackingType) score += SCORE.sameTrackingType;
  if (
    planned.difficulty !== null &&
    candidate.difficulty !== null &&
    Math.abs(planned.difficulty - candidate.difficulty) <= 1
  ) {
    score += SCORE.closeDifficulty;
  }
  score +=
    candidate.secondaryMuscles.filter((muscle) => planned.secondaryMuscles.includes(muscle))
      .length * SCORE.secondaryMuscle;
  return { score, matched };
}

/** Deterministic swap suggestions, best first. The same function runs on the client and the server. */
export function rankSubstitutes<T extends SubstitutionExercise>(
  input: RankInput<T>,
): RankedSubstitute<T>[] {
  const excluded = new Set(input.excluded);
  const available = (input.gymEquipment ?? GYM_EQUIPMENT_KEYS).filter(
    (item) => !excluded.has(item),
  );
  const skip = new Set([input.planned.id, ...input.skipIds]);
  const ranked: RankedSubstitute<T>[] = [];
  for (const candidate of input.candidates) {
    if (skip.has(candidate.id)) continue;
    skip.add(candidate.id);
    if (!isCandidate(input.planned, candidate)) continue;
    if (!isAvailableInGym(candidate.gymEquipment, available)) continue;
    const { score, matched } = scoreOf(input.planned, candidate, input.reason);
    ranked.push({ exercise: candidate, score, matchedPrimaryMuscles: matched });
  }
  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      (b.exercise.popularity ?? -1) - (a.exercise.popularity ?? -1) ||
      a.exercise.name.localeCompare(b.exercise.name, input.locale) ||
      a.exercise.id.localeCompare(b.exercise.id),
  );
  return ranked.slice(0, input.limit ?? SUBSTITUTES_MAX);
}

/** The distinct items of the requirements, in display order: the "Exclude equipment" chips. */
export function excludeChoices(requirements: Requirements): GymEquipment[] {
  const items = new Set(requirements.flat());
  return GYM_EQUIPMENT_KEYS.filter((item) => items.has(item));
}

const prefillItems = new Set(
  GYM_EQUIPMENT_GROUPS.filter((group) => PREFILL_GROUPS.includes(group.group)).flatMap(
    (group) => group.items,
  ),
);

/** The chips a reason turns on. */
export function prefilledExclusions(
  requirements: Requirements,
  reason: SubstitutionReason | null,
): GymEquipment[] {
  if (reason !== SUBSTITUTION_REASON.BUSY && reason !== SUBSTITUTION_REASON.MISSING) return [];
  return excludeChoices(requirements).filter((item) => prefillItems.has(item));
}
