# API

JSON over HTTPS under `/api/v1`. Auth by Better Auth session cookie. Conventions for writing handlers: `docs/development/backend/api-handlers.md`. Request and response bodies are Zod schemas in `src/shared/schemas`; this page lists the surface, the schemas are the contract.

## Conventions

- Plural nouns: `/api/v1/workouts`, `/api/v1/workouts/{id}`.
- Sub-resources for ownership: `/api/v1/workouts/{id}/share-links`.
- Actions that are not CRUD use a verb sub-path: `POST /api/v1/share/{token}/import`.
- Create with a client id uses `PUT /resource/{id}` (idempotent upsert). Create with a server id uses `POST` plus an `Idempotency-Key` header.
- Partial update is `PATCH` with only the changed fields.
- Lists: `?limit=` (default 50, max 200) and `?cursor=`; response `{ items, nextCursor }`.
- Filtering by query params named after the field: `?muscle=chest&equipment=dumbbell`. Search: `?q=`.
- Errors: `{ "error": { "code": "WORKOUT_NOT_FOUND", "message": "…", "details"?: … } }`.

| Status | When |
| --- | --- |
| 400 | Validation failed (`details` holds Zod issues) |
| 401 | No session (`UNAUTHORIZED`; every `/api/v1` route except health and the share preview declares `auth: 'required'`) |
| 403 | Authenticated but not allowed (for example, offline-only client trying an online action is not a server concern) |
| 404 | Not found **or not owned** — never reveal other users' rows |
| 409 | Conflicting state (revoked link, stale version) |
| 410 | Share link expired or revoked |
| 422 | Valid shape, invalid business rule |
| 429 | Rate limit (AI) |

## Surface

| Method and path | Purpose | Spec |
| --- | --- | --- |
| `/api/auth/*` | Better Auth endpoints (sign-up, sign-in, Google, sign-out, session) | 03 |
| `GET/PUT/PATCH /api/v1/me/profile` | Profile; `PUT` finishes onboarding | 04 |
| `GET /api/v1/exercises` | Catalog (system + own + public), filters, search; `gym=1` keeps exercises the saved gym allows (ignored without one); `community=1` keeps public exercises of other users; items carry `trackingType`, `laterality` (09) and `isPublic` (30) | 06, 08, 09, 30 |
| `GET /api/v1/exercises/{id}` | Exercise details, with `isPublic`, `author` and `inUse` (30) | 06, 30 |
| `PUT/PATCH/DELETE /api/v1/exercises/{id}` | Custom exercises (`PUT` creates with a client id); `isPublic` publishes. 403 `EXERCISE_READ_ONLY` for a community exercise, 409 `EXERCISE_IN_USE` for unpublish or delete while others use it, 422 `EXERCISE_TRACKING_LOCKED` for a tracking change of a public exercise | 07, 30 |
| `PUT/DELETE /api/v1/exercises/{id}/frames/{frameId}` | Upload (multipart) or remove one photo frame of an own exercise | 07 |
| `GET/PUT /api/v1/me/gym` | Gym equipment `{ equipment, updatedAt }`; `GET` is 404 `GYM_PROFILE_NOT_FOUND` before the first save; `PUT` upserts | 08 |
| `GET /api/v1/workouts`, `GET/PUT/DELETE /api/v1/workouts/{id}` | Workouts with exercises, see below | 09 |
| `GET /api/v1/sessions` (`?status=&exerciseId=&scheduledFor=`), `GET/PUT/PATCH/DELETE /api/v1/sessions/{id}` | Sessions, see below | 10, 11 |
| `PUT/PATCH/DELETE /api/v1/sets/{id}` | Set logs | 10 |
| `GET /api/v1/exercises/{id}/last-performance` | Previous values in session | 10 |
| `GET /api/v1/schedule-rules`, `PUT/PATCH/DELETE /api/v1/schedule-rules/{id}` | Plan rules, see below | 11 |
| `GET /api/v1/calendar?from=&to=` | Occurrences with statuses and the completed sessions of each date, see below | 12 |
| `GET /api/v1/progress/exercises` | Trained exercises and this month's numbers, see below | 13 |
| `GET /api/v1/progress/exercises/{id}?range=` | Chart points and all-time records, see below | 13 |
| `GET/PUT/DELETE /api/v1/measurements[/{id}]` | Body measurements. `GET` returns `{ items }` with every live row. `PUT /{id}` takes `{ type, value, measuredOn }` and answers `{ item }`: 201 on a new row, 200 when it updates the row of that day. `DELETE /{id}` answers 204; an unknown or foreign id is 404 | 14 |
| `POST /api/v1/sync/push`, `GET /api/v1/sync/pull?since=` | Offline sync | 16 |
| `GET /api/v1/exercises/{id}/substitutes` | Deterministic suggestions | 18 |
| `POST /api/v1/workouts/{id}/share-links`, `DELETE …/{linkId}` | Share links | 19 |
| `GET /api/v1/share/{token}`, `POST /api/v1/share/{token}/import` | Preview and import | 19 |
| `GET /api/v1/workouts/{id}/export`, `POST /api/v1/workouts/import` | File export and import | 19 |
| `POST /api/v1/ai/workouts/generate` | AI workout draft | 21 |
| `POST /api/v1/ai/substitutes` | AI re-ranking | 22 |
| `POST /api/v1/ai/exercises/tags` | Tag suggestions | 23 |
| `POST /api/v1/ai/exercises/from-voice` | Voice → exercise draft | 24 |

## Sync (spec 16)

- **`POST /api/v1/sync/push`** takes `{ mutations: [{ id, type, entityId, payload, createdAt }] }`, 1–50 items, in outbox order.
  - `type` is `session.put`, `session.patch`, `set.put`, `set.patch`, `set.delete`, `measurement.put` or `measurement.delete`. `payload` is the body of the matching REST request, and the server calls the same service function.
  - The batch runs in one transaction with one savepoint per mutation. It answers `{ results: [{ id, status, error? }] }` in order: `applied`, `duplicate` (the id is in `sync_mutation`) or `rejected` with the error code (a 4xx case, or `CONFLICT` for an id of another user).
  - Any other error rolls back the whole batch and answers 500. No `Idempotency-Key`: the mutation ids make a replay safe.
- **`GET /api/v1/sync/pull?since=`** answers `{ changes, nextCursor, cursor, totals? }`.
  - `changes` has `profile`, `gym` with `gymChanged`, `workouts` (each with its exercise list), `scheduleRules`, `exercises` (both translations, resolved frames), `lastPerformance` (as `GET /exercises/{id}/last-performance`, per exercise of a live workout), `sessions`, `setLogs` and `measurements`. Rows carry `deletedAt`; a session to delete has the status `abandoned`.
  - Without `since` it is a full download of live rows. `totals` (row counts) comes on its first page only.
  - A run walks the phases in that order, at most 500 rows per page. `nextCursor` continues the run. The last page gives `cursor`, the next `since`.
  - A run takes rows with `updatedAt` in `(previous high − 30 s, now]`, because a transaction can commit after its `updatedAt`. Clients upsert, so a repeat is safe.
  - Sessions are the ones that started in the last 30 days (padded for every time zone) plus every `in_progress` one; set logs follow them. Exercises are all live system exercises, all own ones (spec 18) and the public ones of other users, plus former public ones that the user uses (spec 30). Each has `isPublic`, `isListed` and `author`. An incremental pull sends the exercises that changed, also when the author's profile changed. A row that the user neither lists nor uses comes as a tombstone.
  - An unknown cursor is 400 `INVALID_CURSOR`.

## Workouts (spec 09)

- **List.** `GET /api/v1/workouts` returns `{ items }`: at most 200, newest `updatedAt` first. Each item has `id`, `name`, `updatedAt`, `exerciseCount`, `exerciseIds` (distinct), `primaryMuscles` (at most 3, most frequent first) and `thumbnailUrls` (at most 4).
- **Detail.** `GET /api/v1/workouts/{id}` returns `{ id, name, description, updatedAt, exercises }`, in order.
  - Each exercise has `id`, `exerciseId`, `targetSets`, `targetRepsMin`, `targetRepsMax`, `targetWeightKg`, `targetDurationSec`, `targetDistanceM`, `notes` (all nullable).
  - It also embeds `exercise`: `{ id, name, trackingType, laterality, primaryMuscles, thumbnailUrl, isOwn }`.
- **`PUT /api/v1/workouts/{id}`** creates or replaces the workout and its whole exercise list, idempotent by the client id.
  - Body: `{ name (1–80), description?, exercises: [{ id, exerciseId, target…?, notes? }] (1–30) }`.
  - Targets the exercise's tracking type does not allow, an unknown exercise, or another user's or deleted own exercise give 400 `VALIDATION_FAILED`, with the path.
- **`DELETE`** soft deletes and returns 204, also on a repeat.
- **Errors:** `WORKOUT_NOT_FOUND` (404, also for another user's id) and `WORKOUT_LIMIT_REACHED` (422 at 200 workouts).

## Sessions (spec 10)

- **List.** `GET /api/v1/sessions` returns `{ items: [{ id, workoutId, workoutName, scheduledFor, status, startedAt, finishedAt, setCount }], nextCursor }`, newest `startedAt` first, never abandoned. `status` is `in_progress` or `completed`; `exerciseId` keeps sessions with a live set of that exercise; `scheduledFor` keeps sessions linked to that planned date (spec 11). `setCount` is the number of live set logs.
  - Without `limit` and `cursor`, the list has at most 200 items and `nextCursor` is null.
  - With `limit` (1–50, default 20) or `cursor`, the list is paged by `startedAt` and `id`, both descending. `nextCursor` is an opaque string for the next page, or null on the last page. An unknown cursor is 400 (spec 12).
- **Detail.** `GET /api/v1/sessions/{id}` returns the session with `workoutSnapshot`, `exercises` and its live `setLogs`. Abandoned is 404.
- **`PUT /api/v1/sessions/{id}`** creates the session with a client id; a repeat returns the existing row. The optional `scheduledFor` must be one of these, else 400 with path `scheduledFor`:
  - the date of `startedAt` in the profile time zone (spec 11);
  - an earlier date on which the workout occurs in the user's rules, when the start date is in that date's late window (spec 12).
  - Both checks use the start time, not the request time, so a late outbox replay still passes.
- **`PATCH /api/v1/sessions/{id}`** writes `exercises`, `notes`, or `status` (`completed` with `finishedAt`, or `abandoned`, which soft deletes its set logs). Plan and note changes need `in_progress`.
- **`DELETE /api/v1/sessions/{id}`** removes a session of any status from the history. The session becomes `abandoned` and its set logs are soft-deleted, so the next pull removes it from other devices. A repeat is 204. Another user's session is 404. The client sends it only online, after the outbox is empty.
- **`PUT/PATCH/DELETE /api/v1/sets/{id}`**: create or replace (clears `deletedAt`), change values, soft delete (204 on repeat). Values must match the exercise tracking type and the main metric is required.
- **Swaps (spec 18).** An entry of `exercises` can carry `substitutedFromExerciseId` and `substitutedFrom: { id, name }`: both or neither, and the id must be an exercise the user can see (else 400). A swap sends a new entry id, because an entry cannot change its exercise. `PUT /sets/{id}` copies `substitutedFromExerciseId` from the entry; the body does not send it. Set logs in every response carry the field.
- **`GET /api/v1/exercises/{id}/last-performance`** returns `{ item: null | { sessionId, finishedAt, sets }, bests }` from the latest completed session with a live set of the exercise. `bests` is the all-time bests of the exercise (spec 13), or null when `item` is null.
- **Errors:** `SESSION_NOT_FOUND` (404, also for another user's id), `SESSION_NOT_IN_PROGRESS` (409), validation 400.

## Substitutes (spec 18)

- **`GET /api/v1/exercises/{id}/substitutes`** returns `{ items: [{ exercise, score, matchedPrimaryMuscles, gymEquipment }] }`, best first. `exercise` has the shape of a list item of `GET /exercises`, with `section: null`.
- Query: `reason` (`busy`, `missing`, `discomfort`, optional), `exclude` (`GYM_EQUIPMENT` keys, a repeated parameter as `muscle`), `skip` (exercise ids, a repeated parameter, at most 30), `limit` (1–10, default 10).
- Candidates are the system exercises and the user's own exercises. The user's gym profile applies; with no saved gym, all equipment counts as available. The ranking is `rankSubstitutes` in `src/shared/substitution/`, which the client also runs offline.
- Errors: an unknown key, reason or id in the query is 400; an unknown id or another user's own exercise is 404 `EXERCISE_NOT_FOUND`.

## Schedule rules (spec 11)

- **List.** `GET /api/v1/schedule-rules` returns `{ items }`: the user's non-deleted rules, ended ones included, by `startDate`. Each item has `id`, `workoutId`, `startDate`, `endDate` (null = never), `weekdays` (ISO 1–7; empty = one-off), `intervalWeeks` (1–4), `updatedAt` and `workout: { id, name, exerciseCount, deleted }`.
- **`PUT /api/v1/schedule-rules/{id}`** creates with a client id: `{ workoutId, startDate, weekdays, intervalWeeks, endDate, endAfter? }`. `endAfter` (1–100) is stored as the date of that occurrence. 201 on create, 200 with the stored rule on a repeat. Returns `{ items: [rule] }`.
- **`PATCH /api/v1/schedule-rules/{id}`** takes the same fields plus `newId`. A rule that started before today ends yesterday and `newId` is created with the new settings; a future rule changes in place. A repeat with the same `newId` returns the same rules. Returns `{ items }` (the rule, then the split one). An ended rule is 400.
- **`DELETE /api/v1/schedule-rules/{id}`**: a started rule ends yesterday, a future one is soft deleted; repeats and ended rules are 204.
- **Rules:** the start is today or later in the profile time zone; the end is at most 2 years after the start; the workout is the user's, live and not empty; the rule has at least one date. Deleting a workout ends its rules the same way.
- **Errors:** `SCHEDULE_RULE_NOT_FOUND` (404, also for another user's id), `SCHEDULE_OVERLAP` (422, the same workout twice on one date; `details.workoutName`), `SCHEDULE_LIMIT_REACHED` (422 at 100 active rules; `details.max`), validation 400.

## Calendar (spec 12)

- **`GET /api/v1/calendar?from=&to=`** takes two dates, `from ≤ to`, at most 62 days. Other values are 400. It returns `{ today, days: [{ date, occurrences, sessions }] }`, one item per date.
  - An occurrence is `{ ruleId, workoutId, workoutName, status, sessionId, lateWindowEnd }`. `status` is `on_time`, `late`, `missed` or `planned`. `sessionId` is the session that fulfils it, or null. `lateWindowEnd` is the last day to make it up, or null when the window is empty.
  - A session is a completed session that started on that date in the profile time zone: the list item fields plus `kind` (`on_time`, `late` or `extra`).
  - The late window of an occurrence on date D ends on the earlier of the day before the next occurrence of the same workout and D + 7. The first completed session that fulfils an occurrence counts, and others are extra.
  - It runs 3 queries for any range.

## Progress (spec 13)

A counted set is a live set log in a completed session. A set counts for the exercise that the user performed. Dates and the month use the profile time zone.

- **`GET /api/v1/progress/exercises`** returns `{ items: [{ exerciseId, name, trackingType, thumbnailUrl, lastTrainedAt }], month: { workouts, volumeKg } }`.
  - `items` are the exercises with a counted set, the latest `lastTrainedAt` first. A deleted exercise is left out.
  - `month` counts the completed sessions that started in the current month up to today, and their `weight_reps` volume (`Σ weight × reps`).
- **`GET /api/v1/progress/exercises/{id}?range=1m|3m|6m|1y|all`** (default `3m`) returns `{ trackingType, points, records }`.
  - `points`: one item per completed session with a counted set, in the range that ends today, oldest first: `{ sessionId, date, topWeightKg, e1rmKg, volumeKg, reps, durationSec, distanceM }`. A value that does not apply to the tracking type is null.
  - `records`: all-time, by tracking type: `{ type, value, weightKg, reps, sessionId, date }`. `type` is `heaviest_weight`, `best_e1rm`, `most_reps`, `best_volume`, `longest_duration` or `longest_distance`. `weightKg` is the set weight for `most_reps` and `best_e1rm`, and `reps` is the set reps for `best_e1rm`.
  - An exercise with no counted set gives empty lists.
- **Errors:** `EXERCISE_NOT_FOUND` (404, also for another user's own exercise), `PROFILE_NOT_FOUND` (404), an unknown `range` is 400.

## Export file format

`WorkoutExportV1` in `src/shared/schemas/workout-export.ts`:

```json
{
  "schemaVersion": 1,
  "exportedAt": "2026-11-08T10:00:00Z",
  "workout": { "name": "Push Day", "description": null,
    "exercises": [ { "exerciseRef": { "slug": "bench-press" }, "position": 0,
      "targetSets": 4, "targetRepsMin": 6, "targetRepsMax": 8, "targetWeightKg": 80, "restSec": 120 } ] },
  "customExercises": [ { "localRef": "c1", "name": "…", "primaryMuscles": ["chest"], "…": "…" } ]
}
```

`exerciseRef` is either `{ slug }` for a system exercise or `{ localRef }` pointing into `customExercises`. The same schema is the target for AI workout generation (with catalog ids instead of slugs).
