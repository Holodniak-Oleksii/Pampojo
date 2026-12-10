import { z } from 'zod';
import { GYM_EQUIPMENT_KEYS } from '@/constants/gym';
import { SESSION_EXERCISES_MAX } from '@/constants/session';
import { SUBSTITUTES_MAX, SUBSTITUTION_REASON } from '@/constants/substitution';
import { exerciseListItemSchema, muscleGroupSchema } from './exercise';
import { gymEquipmentSchema } from './gym';
import { enumOf, repeatable } from './utils';

export const substitutionReasonSchema = enumOf(SUBSTITUTION_REASON);

export const substitutesQuerySchema = z
  .object({
    reason: substitutionReasonSchema.optional(),
    exclude: repeatable(gymEquipmentSchema, GYM_EQUIPMENT_KEYS.length).default([]),
    skip: repeatable(z.uuid(), SESSION_EXERCISES_MAX).default([]),
    limit: z.coerce.number().int().min(1).max(SUBSTITUTES_MAX).default(SUBSTITUTES_MAX),
  })
  .strict();

export type SubstitutesQuery = z.infer<typeof substitutesQuerySchema>;

export const substituteItemSchema = z.object({
  exercise: exerciseListItemSchema,
  score: z.number(),
  matchedPrimaryMuscles: z.array(muscleGroupSchema),
  gymEquipment: z.array(z.array(gymEquipmentSchema)),
});

export type SubstituteItem = z.infer<typeof substituteItemSchema>;

export const substitutesResponseSchema = z.object({ items: z.array(substituteItemSchema) });

export type SubstitutesResponse = z.infer<typeof substitutesResponseSchema>;
