import { GYM_EQUIPMENT_GROUP, type GymEquipmentGroup } from '@/constants/gym';

/** Points per signal of `rankSubstitutes`. */
export const SCORE = {
  primaryMuscle: 3,
  samePattern: 4,
  /** With the reason "discomfort", the same movement ranks last among the candidates. */
  samePatternDiscomfort: -6,
  sameMechanic: 2,
  sameTrackingType: 2,
  closeDifficulty: 1,
  secondaryMuscle: 1,
} as const;

/** "Busy" and "missing" turn on only these items: a bench or a rack is often still free. */
export const PREFILL_GROUPS: readonly GymEquipmentGroup[] = [
  GYM_EQUIPMENT_GROUP.FREE_WEIGHTS,
  GYM_EQUIPMENT_GROUP.MACHINES,
  GYM_EQUIPMENT_GROUP.CABLES,
];
