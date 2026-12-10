import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  EQUIPMENT_LIST,
  EXERCISE_NAME_MAX,
  LATERALITY,
  MECHANIC,
  MOVEMENT_PATTERN,
  MUSCLE_GROUPS,
  POPULARITY,
  TRACKING_TYPE,
} from '@/constants/exercise';
import { LOCALES } from '@/i18n/config';
import type { ExerciseMedia } from '@/shared/schemas/exercise';
import type { GymRequirements } from '@/shared/schemas/gym';
import { user } from './auth';
import { inList, subsetOf } from './utils';

export const exercise = pgTable(
  'exercise',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Public exercises outlive their author (spec 30). A trigger on `user` deletes the never-public ones.
    ownerId: uuid('owner_id').references(() => user.id, { onDelete: 'set null' }),
    slug: text('slug'),
    primaryMuscles: text('primary_muscles').array().notNull(),
    secondaryMuscles: text('secondary_muscles')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    movementPattern: text('movement_pattern'),
    equipment: text('equipment').array().notNull(),
    mechanic: text('mechanic'),
    laterality: text('laterality'),
    trackingType: text('tracking_type').notNull(),
    difficulty: smallint('difficulty'),
    popularity: smallint('popularity'),
    media: jsonb('media').$type<ExerciseMedia>().notNull().default({ frames: [] }),
    gymEquipment: jsonb('gym_equipment').$type<GymRequirements>().notNull().default([]),
    isPublic: boolean('is_public').notNull().default(false),
    // The first publish time, never cleared: it keeps references valid after an unpublish (spec 30).
    publishedAt: timestamp('published_at', { withTimezone: true }),
    sourceExerciseId: uuid('source_exercise_id').references((): AnyPgColumn => exercise.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('exercise_owner_id_idx').on(table.ownerId),
    index('exercise_owner_updated_idx').on(table.ownerId, table.updatedAt),
    index('exercise_source_exercise_id_idx').on(table.sourceExerciseId),
    index('exercise_public_idx')
      .on(table.id)
      .where(sql`${table.isPublic} and ${table.deletedAt} is null`),
    check(
      'exercise_public_published',
      sql`not ${table.isPublic} or ${table.publishedAt} is not null`,
    ),
    // Slugs identify system exercises (seed upserts, export files); own exercises have none.
    uniqueIndex('exercise_system_slug_uq')
      .on(table.slug)
      .where(sql`${table.ownerId} is null`),
    check('exercise_primary_muscles_present', sql`cardinality(${table.primaryMuscles}) >= 1`),
    check('exercise_primary_muscles', subsetOf(table.primaryMuscles, MUSCLE_GROUPS)),
    check('exercise_secondary_muscles', subsetOf(table.secondaryMuscles, MUSCLE_GROUPS)),
    check('exercise_equipment_present', sql`cardinality(${table.equipment}) >= 1`),
    check('exercise_equipment', subsetOf(table.equipment, EQUIPMENT_LIST)),
    // Key validity is enforced by Zod at the API and the seed; SQL only guards the shape.
    check('exercise_gym_equipment_array', sql`jsonb_typeof(${table.gymEquipment}) = 'array'`),
    check(
      'exercise_movement_pattern',
      inList(table.movementPattern, Object.values(MOVEMENT_PATTERN)),
    ),
    check('exercise_mechanic', inList(table.mechanic, Object.values(MECHANIC))),
    check('exercise_laterality', inList(table.laterality, Object.values(LATERALITY))),
    check('exercise_tracking_type', inList(table.trackingType, Object.values(TRACKING_TYPE))),
    check('exercise_difficulty', sql`${table.difficulty} between 1 and 3`),
    check(
      'exercise_popularity',
      sql`${table.popularity} between ${sql.raw(String(POPULARITY.min))} and ${sql.raw(String(POPULARITY.max))}`,
    ),
  ],
);

export const exerciseTranslation = pgTable(
  'exercise_translation',
  {
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercise.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    name: text('name').notNull(),
    aliases: text('aliases')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    description: text('description').notNull().default(''),
    instructions: text('instructions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    commonMistakes: text('common_mistakes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    searchName: text('search_name').notNull(),
    searchAliases: text('search_aliases').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.exerciseId, table.locale] }),
    check('exercise_translation_locale', inList(table.locale, LOCALES)),
    check(
      'exercise_translation_name_length',
      sql`char_length(${table.name}) between 1 and ${sql.raw(String(EXERCISE_NAME_MAX))}`,
    ),
  ],
);
