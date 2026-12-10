import 'server-only';
import { sql, type SQL } from 'drizzle-orm';

/**
 * Every rule for who sees an exercise (spec 30). Each fragment reads the alias `e` for `exercise`.
 *
 * - system: no owner and never public;
 * - listed: in the catalog, the picker and the swap suggestions of the user;
 * - referenceable: a workout or a session of the user can point at it;
 * - readable: the details by id.
 */
export const isSystemSql = (): SQL => sql`(e.owner_id is null and e.published_at is null)`;

export const listedSql = (userId: string): SQL =>
  sql`(e.deleted_at is null and (e.is_public or e.owner_id = ${userId} or ${isSystemSql()}))`;

// `published_at` stays after an unpublish, so a reference made before it (offline) is still valid.
export const referenceableSql = (userId: string): SQL =>
  sql`(e.deleted_at is null and (e.owner_id is null or e.owner_id = ${userId} or e.published_at is not null))`;

/** The exercise is in a live workout, a session or a live set log of the users that `owner` matches. */
function usedSql(owner: (column: SQL) => SQL): SQL {
  // Session JSON keeps ids as strings, so the containment value must be text.
  const entry = sql`jsonb_build_array(jsonb_build_object('exerciseId', e.id::text))`;
  const swapped = sql`jsonb_build_array(jsonb_build_object('substitutedFromExerciseId', e.id::text))`;
  return sql`(exists (
      select 1 from workout_exercise we join workout w on w.id = we.workout_id
      where we.exercise_id = e.id and w.deleted_at is null and ${owner(sql`w.owner_id`)})
    or exists (
      select 1 from workout_session s
      where ${owner(sql`s.user_id`)}
        and (s.exercises @> ${entry} or s.exercises @> ${swapped}
          or s.workout_snapshot -> 'exercises' @> ${entry}))
    or exists (
      select 1 from set_log l join workout_session s on s.id = l.session_id
      where (l.exercise_id = e.id or l.substituted_from_exercise_id = e.id)
        and l.deleted_at is null and ${owner(sql`s.user_id`)}))`;
}

export const usedBySql = (userId: string): SQL => usedSql((column) => sql`${column} = ${userId}`);

export const usedByOthersSql = (authorId: string): SQL =>
  usedSql((column) => sql`${column} <> ${authorId}`);

export const readableSql = (userId: string): SQL =>
  sql`(${listedSql(userId)} or (${referenceableSql(userId)} and ${usedBySql(userId)}))`;
