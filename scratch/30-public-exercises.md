# 30-public-exercises — technical plan

Spec: `docs/specs/30-public-exercises.md`

## 1. Summary

An own exercise gets a public flag. A public exercise is one shared row: other users find it in the catalog, the picker and the swap suggestions, and use it in workouts and sessions. The author edits it for everyone, except the tracking type. The author cannot unpublish or delete it while another user has it in a workout or a session.

The plan adds two columns to `exercise`, changes the owner foreign key, and adds a trigger on `user`. It replaces the "system or own" rule with three named visibility rules in one server module. Devices keep community exercises in Dexie, so the catalog and swaps work offline.

This plan builds on spec 18 (exercise substitution). Spec 18 code must be in the branch before step 1.

## 2. Acceptance criteria

Terms used below:

- **system exercise**: `owner_id is null and published_at is null`.
- **public exercise**: `is_public = true`.
- **community exercise** for user U: a public exercise with `owner_id` not equal to U. An orphan public exercise (`owner_id is null`, `published_at` not null) is a community exercise for every user.
- **in use by others** for exercise E with author A: a user other than A has E in a non-deleted workout, or in a session (entries, workout snapshot, set logs).

Criteria:

- AC1: User A creates an exercise with "Public exercise" on and confirms the publish dialog. User B sees it in `GET /exercises`, in the search, and with `?community=1`. The catalog card shows the "Community" badge.
- AC2: User A sees the exercise with `?mine=1`, with the "Mine" and "Public" badges. With `?community=1` user A does not get it.
- AC3: "Cancel" in the publish dialog sends no request and keeps every form value.
- AC4: For user B, the details page of A's public exercise shows A's avatar (emoji and colour) and "By {display name}", and only the "Duplicate as my own" action. After A changes the display name, B sees the new name after the next sync pull or online read.
- AC5: User B adds A's public exercise to a workout (`PUT /workouts/{id}`), starts a session, and logs sets. The writes succeed. Records and progress (`GET /progress/exercises`) include the exercise.
- AC6: A changes the name, muscles, text and photos. B sees the new values in `GET /exercises`, `GET /exercises/{id}`, the workout and the history.
- AC7: While `is_public` is true, the form shows the tracking type as read-only with the locked hint. A `PATCH` with a different `trackingType` returns 422 `EXERCISE_TRACKING_LOCKED`. A `PATCH` with the same value succeeds.
- AC8: `PATCH`, `DELETE`, `PUT .../frames/{frameId}` and `DELETE .../frames/{frameId}` by B on A's public exercise return 403 `EXERCISE_READ_ONLY`. The same calls on A's private exercise return 404.
- AC9: If the exercise is not in use by others, A can send `isPublic: false`. After that, B does not get it in `GET /exercises` (any filter), in `GET /exercises/{id}/substitutes`, or in the next sync pull as a listed exercise.
- AC10: If the exercise is in use by others:
  - the form shows the checkbox as checked and disabled, with "Other people use this exercise";
  - the details page shows "Delete" as disabled, with the same hint;
  - `PATCH` with `isPublic: false` and `DELETE` return 409 `EXERCISE_IN_USE`.
- AC11: A's own workouts and sessions with the exercise do not make it in use by others.
- AC12: B has the exercise in a workout or a session, and A unpublished it before B's use (the offline case). B still gets it from `GET /exercises/{id}`, and B's workout, history and details page show it. The catalog of B does not list it.
- AC13: B's device adds A's public exercise to a session offline. A unpublishes it. B's device then pushes the session and the sets. The push succeeds. After that, A's `DELETE` returns 409 `EXERCISE_IN_USE`.
- AC14: Offline, B's catalog, the picker and the swap suggestions show community exercises from Dexie. After A unpublishes an exercise that B does not use, B's next pull removes it from B's device lists.
- AC15: `rankSubstitutes` and the gym filter (`gym=1` on the server, `isAvailableInGym` on the device) treat a community exercise like a system exercise.
- AC16: "Duplicate as my own" on a community exercise creates a private exercise with `sourceExerciseId` set to the community exercise and with its own copies of the photos. The community exercise does not change.
- AC17: A public exercise with only a `uk` translation shows its Ukrainian text in an `en` UI, and the reverse.
- AC18: The form, the publish dialog, the catalog chips, the badges and the details page work at 390px and at 1440px with no horizontal scroll.

## 3. Data

### `exercise` table

Changes in `src/server/db/schema/exercise.ts`:

| Column | Type | Notes |
| --- | --- | --- |
| `isPublic` | `boolean('is_public').notNull().default(false)` | The current state of the checkbox |
| `publishedAt` | `timestamp('published_at', { withTimezone: true })` | The time of the first publish. It is never cleared |

- Change `ownerId` to `.references(() => user.id, { onDelete: 'set null' })`.
- Add the check `exercise_public_published`: `not is_public or published_at is not null`.
- Add the partial index `exercise_public_idx` on `(id)` where `is_public and deleted_at is null`.

The reason for `published_at`: a reference to an exercise that was public once must stay valid after an unpublish (AC12, AC13). It also tells an orphan public exercise from a system exercise after the author's account is deleted.

### Migrations

1. Run `pnpm db:generate`. Review the SQL. It must contain only the two columns, the check, the index and the changed foreign key. Existing rows get `is_public = false` and `published_at = null`. No backfill is necessary.
2. Run `pnpm drizzle-kit generate --custom --name=user_delete_private_exercises`. Write this SQL in the new file:

```sql
create or replace function delete_private_exercises_of_user() returns trigger
language plpgsql as $$
begin
  delete from exercise where owner_id = old.id and published_at is null;
  return old;
end $$;

create trigger user_delete_private_exercises
  before delete on "user"
  for each row execute function delete_private_exercises_of_user();
```

The trigger keeps the current behaviour for private exercises: they go with the account. Exercises with `published_at` get `owner_id = null` through the foreign key and stay.

### Zod schemas (`src/shared/schemas/exercise.ts`)

- `listExercisesQuerySchema`: add `community: z.enum(['1']).optional()`.
- New `exerciseAuthorSchema`:

```ts
export const exerciseAuthorSchema = z.discriminatedUnion('deleted', [
  z.object({
    deleted: z.literal(false),
    displayName: z.string(),
    avatarEmoji: avatarEmojiSchema,
    avatarColor: avatarColorSchema,
  }),
  z.object({ deleted: z.literal(true) }),
]);
```

Import `avatarEmojiSchema` and `avatarColorSchema` from `./profile`.

- `exerciseListItemSchema`: add `isPublic: z.boolean()`.
- `exerciseSchema`: add `isPublic: z.boolean()`, `author: exerciseAuthorSchema.nullable()` and `inUse: z.boolean()`.
  - `author` is null for a system exercise and for the user's own exercise.
  - `inUse` is true only for the user's own exercise that is in use by others. Else it is false.
- `exerciseFieldsSchema` (create body and form): add `isPublic: z.boolean().default(false)`.
- `updateExerciseInputSchema`: `isPublic` is optional through `.partial()`. Add `isPublic: z.boolean()` to `exerciseFieldShape`.

### Sync schema (`src/shared/schemas/sync.ts`)

`syncExerciseSchema` gets:

- `isPublic: z.boolean()`;
- `isListed: z.boolean()`: the exercise shows in the catalog, the picker and the swap suggestions of this user;
- `author: exerciseAuthorSchema.nullable()`, with the same rule as `exerciseSchema`.

### Dexie (`src/services/local-db/db.ts`)

- `LocalExercise` gets `isPublic?: boolean`, `isListed?: boolean` and `author?: ExerciseAuthor | null`. They are optional because rows from before this spec do not have them.
- Readers use `isListed !== false`, `isPublic ?? false` and `author ?? null`.
- No new Dexie version: the new fields have no index.

### Constants

- `src/constants/sync.ts`: `SYNC_DOWNLOAD_VERSION` goes from 2 to 3.

## 4. API

All changes are to existing routes. `docs/tech/API.md` gets the same changes.

| Route | Change |
| --- | --- |
| `GET /api/v1/exercises` | Lists system, own and public exercises. `community=1` keeps only community exercises. Items have `isPublic`. |
| `GET /api/v1/exercises/{id}` | Returns a listed exercise, or a former public exercise to a user who uses it. The response has `isPublic`, `author` and `inUse`. |
| `PUT /api/v1/exercises/{id}` | The body accepts `isPublic`. With `true`, the server sets `published_at`. |
| `PATCH /api/v1/exercises/{id}` | The body accepts `isPublic`. See the rules below. |
| `DELETE /api/v1/exercises/{id}` | 409 `EXERCISE_IN_USE` if the exercise is in use by others. |
| `PUT`/`DELETE /api/v1/exercises/{id}/frames/{frameId}` | 403 `EXERCISE_READ_ONLY` for a community exercise. |
| `GET /api/v1/exercises/{id}/substitutes` | Candidates are the listed exercises. |
| `GET /api/v1/sync/pull` | Exercises get `isPublic`, `isListed` and `author`. See section 5. |

`PATCH` rules, in this order, inside one transaction with the row locked:

1. If the row is not the caller's, apply the read rules: 403 `EXERCISE_READ_ONLY` for a system or community exercise, 404 for any other row.
2. If the row has `is_public = true` and the body has a `trackingType` that is not equal to the stored one, return 422 `EXERCISE_TRACKING_LOCKED`.
3. If the body has `isPublic: false`, the row has `is_public = true`, and the exercise is in use by others, return 409 `EXERCISE_IN_USE`.
4. Write the fields. For `isPublic: true`, write `is_public = true` and `published_at = coalesce(published_at, now())`. For `isPublic: false`, write `is_public = false`.

New error codes:

- `src/server/exercises/errors.ts`: `IN_USE: 'EXERCISE_IN_USE'` and `TRACKING_LOCKED: 'EXERCISE_TRACKING_LOCKED'`.
- `src/server/http/errors.ts`: map `EXERCISE_IN_USE` to 409 and `EXERCISE_TRACKING_LOCKED` to 422.

Idempotency does not change. A replay of the same `PUT` or `PATCH` writes the same values. `published_at` keeps the first value because of `coalesce`.

## 5. Server

### Visibility rules: `src/server/exercises/visibility.ts` (new)

One module holds every SQL rule for exercise visibility. Each function returns an `SQL` fragment for the alias `e`.

- `isSystemSql()`: `e.owner_id is null and e.published_at is null`.
- `listedSql(userId)`: `e.deleted_at is null and (e.is_public or e.owner_id = userId or (e.owner_id is null and e.published_at is null))`.
- `referenceableSql(userId)`: `e.deleted_at is null and (e.owner_id is null or e.owner_id = userId or e.published_at is not null)`.
- `usedBySql(userId)`: the user has `e.id` in one of these:
  - a `workout_exercise` of a non-deleted `workout` with `owner_id = userId`;
  - a `workout_session` with `user_id = userId` where `exercises @> jsonb_build_array(jsonb_build_object('exerciseId', e.id))`, or the same for `substitutedFromExerciseId`, or `workout_snapshot -> 'exercises'` contains it;
  - a `set_log` of such a session with `exercise_id = e.id` or `substituted_from_exercise_id = e.id`.
- `usedByOthersSql(authorId)`: the same three checks with `<> authorId` in place of `= userId`.
- `readableSql(userId)`: `listedSql(userId) or (referenceableSql(userId) and usedBySql(userId))`.

Cast `e.id` to text in the `jsonb_build_object` calls, because the session JSON stores ids as strings.

### Queries: `src/server/exercises/queries.ts`

- Delete `visibleTo`. Use the rules from `visibility.ts`.
- `listExerciseRows`:
  - use `listedSql(userId)`;
  - add `community: boolean` to the input, with the filter `(not community or (e.is_public and e.owner_id is distinct from userId))`;
  - select `e.is_public`.
- `findExerciseRow`:
  - use `readableSql(userId)`;
  - select `e.is_public`, `e.published_at`, and `${usedByOthersSql(userId)} as in_use`;
  - `left join profile p on p.user_id = e.owner_id` and select `p.display_name`, `p.avatar_emoji`, `p.avatar_color`.
- `listSubstitutionRows`: use `listedSql(userId)`, plus `or (e.id = plannedId and readableSql(userId))`. Add `plannedId` to the input, so a swap from an unlisted exercise still finds its planned row.
- `LockedExercise` and `lockExerciseRow`: also select `tracking_type`, `is_public` and `published_at`.
- Replace `findSystemExerciseMedia(tx, id)` with `findDuplicateSourceMedia(tx, userId, id)`. It returns the media of a row where `listedSql(userId)` is true and `owner_id is distinct from userId`.
- New `isUsedByOthers(tx, exerciseId, authorId): Promise<boolean>`. It uses `usedByOthersSql`.
- `ExerciseColumns` (for `updateExerciseColumns`): add `isPublic` and `publishedAt`. Write `publishedAt` with `sql\`coalesce(published_at, now())\``.

### Services

`src/server/exercises/service.ts`:

- `listExercises`: pass `community: query.community === '1'`. Map `isPublic: row.is_public`.
- `findExercise`: map `isPublic`, `inUse` (`row.owner_id === userId && row.in_use`), and `author` with `toAuthor(row, userId)`:
  - `null` if `published_at` is null or `owner_id === userId`;
  - `{ deleted: true }` if `owner_id` is null, or the profile columns are null;
  - else `{ deleted: false, displayName, avatarEmoji, avatarColor }`.
- Put `toAuthor` in `src/server/exercises/author.ts`, because the sync pull uses it too.

`src/server/exercises/write-service.ts`:

- Replace `assertOwn` with `assertWritable(row, userId)`:
  - missing or deleted row: 404 `EXERCISE_NOT_FOUND`;
  - `owner_id === userId`: return the row;
  - system row, or a row with `is_public = true`, or an orphan (`owner_id` null and `published_at` not null): 403 `EXERCISE_READ_ONLY`;
  - any other row: 404 `EXERCISE_NOT_FOUND`.
- `writeFields` gets the `PATCH` rules 2–4 from section 4. Rule 3 calls `isUsedByOthers`.
- `createOwnExercise`: write `isPublic` and, if true, `publishedAt: new Date()`. A replay through `writeFields` uses `coalesce`, so the first time stays.
- `createOwnExercise` with `sourceExerciseId`: use `findDuplicateSourceMedia`. Copy each frame from its bucket: a frame with an `id` is in `EXERCISE_USER_MEDIA_BUCKET`, a frame without an `id` is in `EXERCISE_MEDIA_BUCKET`.
- `deleteOwnExercise`: after `assertWritable`, if `isUsedByOthers` is true, throw 409 `EXERCISE_IN_USE`. The rest does not change.

`src/server/exercises/media.ts`:

- In `resolveFrames`, choose the bucket by frame, not by owner. A frame with an `id` is a private frame and gets a signed URL. A frame without an `id` gets the public URL. The reason: an orphan public exercise has `owner_id = null` but private frames.
- Every user who can read the exercise gets the signed URLs (lead's decision). No file moves on publish or unpublish.

`src/server/exercises/substitution-service.ts`: pass `plannedId` to `listSubstitutionRows`. Map `isPublic` on each item.

### References from workouts and sessions

- `src/server/workouts/queries.ts` `findVisibleExercises`:
  - use `referenceableSql(userId)` through `sql` in `.where()`;
  - add `.for('share')`, so a concurrent `DELETE` of the exercise waits for this write.
- `src/server/sessions/service.ts` uses `findVisibleExercises` already. No other change.
- `src/server/sync/push.ts` calls the same services. Check it during implementation. It must not have a second "system or own" check.
- `src/server/progress/queries.ts` line 38: use `referenceableSql(userId)` in place of `(e.owner_id is null or e.owner_id = userId) and e.deleted_at is null`.

### Sync pull

`src/server/sync/pull-queries.ts` `pullExercises`:

- Full download (`range.low === null`): `readableSql(userId)`.
- Incremental pull: rows where `(e.owner_id is null or e.owner_id = userId or e.published_at is not null)` and `changed`. `changed` gets one more case: the author's profile changed in the range (`exists (select 1 from profile p where p.user_id = e.owner_id and inRange(p.updated_at))`). This case is for AC4.
- Select `e.is_public`, `e.published_at`, `${listedSql(userId)} as is_listed`, `${usedBySql(userId)} as used`, and the profile columns through `left join profile p`.

`src/server/sync/pull.ts` `toSyncExercises`:

- Map `isPublic`, `isListed`, and `author` through `toAuthor`.
- If a row is not listed and not used by the user, send it as a tombstone: `deletedAt = deleted_at ?? updated_at`. This is the removal of AC14.

`src/services/sync/apply.ts`: delete the local row for a tombstone when `exercise.isOwn || exercise.isPublic`. The current code deletes only own tombstones. A community tombstone must not stay as a hidden row.

### Test cleanup

- `e2e/helpers/db.ts` and `src/test/db.ts` (`deleteUsersByEmail`): delete the exercises of the test users before the users. Without this, a public test exercise stays as an orphan in the shared database.

## 6. Client

There is no `/design` pass for this spec (lead's decision). Use the existing components and tokens. Follow `docs/tech/VISUAL_LANGUAGE.md`.

### Catalog filters

- `src/features/exercises/types.ts` `CatalogFilters`: add `community: boolean`.
- `src/features/exercises/hooks/useCatalogParams.ts`:
  - read and write `community=1`;
  - `toggleCommunity()` sets `community` and clears `mine`;
  - `toggleMine()` sets `mine` and clears `community`;
  - `clear` and `resetFilters` set `community: false`.
- `src/api/exercises.ts` `fetchExercises`: send `community=1` when it is on.

### Catalog screen (`ExerciseCatalog.tsx`)

- Add a "Community" chip after the "Mine" chip in `scopeChips`. It uses `chipClass(filters.community)` and `aria-pressed`.
- Count `community` in the active filter count and in `hasFilters`.
- Community empty state: if `items.length === 0 && filters.community && !narrowed && !filters.gym`, show `EmptyState` with the `Users` icon from `lucide-react`, the title and the description. It has no action.

### Badges (`ExerciseListItem.tsx`)

- `isOwn`: the "Mine" badge, as now. If `isPublic` is also true, add a "Public" badge after it.
- `!isOwn && isPublic`: a "Community" badge.
- All badges use the current "Mine" badge classes. Wrap the badges in `flex flex-wrap gap-1`, so two badges do not overflow at 390px.

### Local catalog and swaps

- `src/services/local-db/exercises.ts`:
  - `toListItem`: add `isPublic: exercise.isPublic ?? false`;
  - `searchLocalExercises`: keep only `exercise.isListed !== false`. Add `(!filters.community || ((exercise.isPublic ?? false) && exercise.isOwn === 0))`;
  - `getLocalExercise`: add `isPublic`, `author: row.author ?? null` and `inUse: false`;
  - `putLocalExerciseResponse`: write `isPublic`, `isListed: true` and `author` from the response.
- `src/services/local-db/substitutes.ts`: the planned lookup uses every live row. The candidates are only rows with `isListed !== false`.

### Details page (`ExerciseDetails.tsx`)

- Author line under the `h1`, if `exercise.author` is not null:
  - `deleted: false`: `EmojiAvatar` with `size="sm"`, then the text "By {{name}}" in `text-muted-foreground`;
  - `deleted: true`: only the text "Deleted user".
  - The line is `flex items-center gap-2`.
- Actions: a community exercise has only "Duplicate as my own". This is the current `!isOwn` branch. No change.
- Own exercise: read `inUse` from the server. Add `useExerciseUsageQuery(id, enabled)` to `src/api/exercises.ts`. It calls `fetchExercise(id)` and selects `data?.inUse ?? false`. Enable it if `exercise.isOwn` and the device is online.
- Pass `inUse` to `DeleteExerciseDialog`.

### Delete dialog (`DeleteExerciseDialog.tsx`)

- New prop `inUse: boolean`.
- If `inUse`, render the "Delete" button as `disabled`, with `aria-describedby` that points to a hint under it: `<p className="text-sm text-muted-foreground">` with "Other people use this exercise".
- In `confirm()`, if the error is `ApiError` with code `EXERCISE_IN_USE`, close the dialog and show the toast "Other people use this exercise".

### Form (`ExerciseForm.tsx`, `save.ts`)

- `FormValues` and `initialValues`: add `isPublic`. Create and duplicate start with `false`. Edit starts with `exercise.isPublic`.
- Edit mode: read `inUse` with `useExerciseUsageQuery(id, mode === 'edit' && online)`.
- Checkbox field:
  - place it as the last field of the fields column, after "Common mistakes" and before the Save block, on mobile and on desktop;
  - use `Checkbox` from `src/components/ui/checkbox.tsx` with a `label` and the hint under it (`text-sm text-muted-foreground`);
  - if `inUse` and the stored value is public, the checkbox is checked and disabled, and the hint is "Other people use this exercise".
- Tracking select: if `mode === 'edit' && exercise.isPublic`, render it as `disabled`, with the locked hint under it. `selectField` gets an optional `disabled` and `hint`.
- Publish dialog: in `submit`, after validation, if `values.isPublic && !initialIsPublic`, open a `ConfirmDialog` and stop. "Publish" runs the save. "Cancel" closes the dialog and changes nothing. Use `stacked` on mobile, as other dialogs in the form do.
- `save.ts`: send `isPublic` in the create body and in the first `PATCH` of the edit flow.
- Toast after save: "Exercise published" if the exercise became public in this save, else "Exercise saved".
- Errors in `submit`:
  - `EXERCISE_IN_USE`: set the checkbox to `true`, mark it disabled, and show the in-use hint under it. Keep every other value.
  - `EXERCISE_TRACKING_LOCKED`: show the locked hint under the tracking select.
- The `ExercisePicker` (spec 09) and "Choose from catalog" (spec 18) use the same list data. Community exercises show there with no other change.

### Offline

- Publish, unpublish and edit stay online-only through the current form rules (spec 17).
- The catalog, the picker and the swap suggestions read Dexie offline. Community rows are there after the download version 3.

### Layout

- 390px: the checkbox row, the badges and the author line wrap. Nothing has a fixed width.
- 1440px: the checkbox is in the right fields column. The author line is under the title, left-aligned.

## 7. Copy

Add each key to `src/i18n/locales/en.json` and `uk.json`. Keys are the English text, as in the current catalogs. Run `pnpm i18n:check`.

| Key | en | uk |
| --- | --- | --- |
| `Public exercise` | Public exercise | Публічна вправа |
| `Everyone can find and use it. They see the name, the text, the photos and your name.` | (same) | Усі зможуть знайти її й користуватися нею. Вони побачать назву, текст, фото й твоє ім'я. |
| `Publish this exercise?` | (same) | Опублікувати вправу? |
| `Everyone will see it in the catalog with your name and avatar. When someone uses it, you can't make it private or delete it.` | (same) | Усі побачать її в каталозі з твоїм ім'ям і аватаром. Коли хтось почне нею користуватися, ти не зможеш зробити її приватною чи видалити. |
| `Publish` | Publish | Опублікувати |
| `Exercise published` | Exercise published | Вправу опубліковано |
| `You can't change tracking for a public exercise.` | (same) | Тип запису публічної вправи змінити не можна. |
| `Other people use this exercise` | (same) | Цією вправою користуються інші |
| `Community` | Community | Спільнота |
| `Public_badge` | Public | Публічна |
| `By {{name}}` | By {{name}} | Автор: {{name}} |
| `Deleted user` | Deleted user | Видалений користувач |
| `No community exercises yet` | (same) | Вправ спільноти ще немає |
| `Exercises that other people publish will appear here.` | (same) | Тут з'являться вправи, які опублікують інші. |

## 8. Steps

0. Merge `feat/18-exercise-substitution` (or `main` after spec 18 is merged) into this branch. Run `pnpm typecheck`.
1. Schema and migrations. Change `src/server/db/schema/exercise.ts`. Run `pnpm db:generate` and review the SQL. Add the custom trigger migration. Run `pnpm db:migrate`.
2. Test cleanup. Change `e2e/helpers/db.ts` and `src/test/db.ts` to delete the exercises of test users first.
3. Visibility rules. Create `src/server/exercises/visibility.ts` and `src/server/exercises/author.ts`.
4. Shared schemas. Change `src/shared/schemas/exercise.ts` and `src/shared/schemas/sync.ts`. Fix the type errors in mocks (`src/test/mocks.ts`) and in the mappers with default values.
5. Read path. Change `queries.ts`, `service.ts`, `media.ts`, `substitution-service.ts`, `workouts/queries.ts` and `progress/queries.ts`.
6. Write path. Change `write-service.ts`, `errors.ts` and `src/server/http/errors.ts`.
7. Sync. Change `pull-queries.ts`, `pull.ts`, `src/services/sync/apply.ts` and `src/constants/sync.ts`.
8. Local data. Change `src/services/local-db/db.ts`, `exercises.ts` and `substitutes.ts`.
9. Catalog. Change `types.ts`, `useCatalogParams.ts`, `src/api/exercises.ts`, `ExerciseCatalog.tsx` and `ExerciseListItem.tsx`.
10. Details and delete. Add `useExerciseUsageQuery`. Change `ExerciseDetails.tsx` and `DeleteExerciseDialog.tsx`.
11. Form. Change `ExerciseForm.tsx` and `save.ts`.
12. Copy. Change `en.json` and `uk.json`. Run `pnpm i18n:check`.
13. Docs. Update `docs/tech/DATA_MODEL.md` (columns, foreign key, trigger, visibility rules), `docs/tech/API.md` (section 4) and `docs/tech/OFFLINE.md` (community rows in Dexie, `isListed`, tombstones).
14. Tests from section 9. Run `pnpm lint`, `pnpm typecheck` and the touched test files.

## 9. Tests

| AC | Test |
| --- | --- |
| AC1 | `src/server/exercises/__tests__/public.test.ts`: B lists, searches and filters `community=1`. `ExerciseListItem.test.tsx`: "Community" badge. `e2e/30-public-exercises.spec.ts`: A publishes, B finds it. |
| AC2 | `public.test.ts`: A with `mine=1` and `community=1`. `ExerciseListItem.test.tsx`: "Mine" and "Public" badges. |
| AC3 | `ExerciseForm.test.tsx`: "Cancel" in the dialog sends no request and keeps the values. |
| AC4 | `ExerciseDetails.test.tsx`: author line with avatar and name, only "Duplicate as my own". `src/server/sync/__tests__/pull.test.ts`: a profile change resends the exercise with the new name. |
| AC5 | `public.test.ts`: B puts a workout and a session with the exercise, logs a set, and gets it in progress exercises. `e2e/30-public-exercises.spec.ts`: B adds it to a workout. |
| AC6 | `public.test.ts`: A patches the name and muscles, B reads the new values. |
| AC7 | `public.test.ts`: 422 for a new tracking type, 200 for the same one. `ExerciseForm.test.tsx`: the select is disabled with the hint. |
| AC8 | `src/app/api/v1/exercises/__tests__/write-route.test.ts`: B's `PATCH`, `DELETE` and frame calls get 403 on a public row and 404 on a private row. |
| AC9 | `public.test.ts`: unpublish, then B's list, substitutes and full pull do not list it. |
| AC10 | `public.test.ts`: 409 for unpublish and delete when B uses it. `ExerciseForm.test.tsx`: disabled checkbox with the hint. `ExerciseDetails.test.tsx`: disabled "Delete" with the hint. |
| AC11 | `public.test.ts`: A's own workout and session do not block unpublish. |
| AC12 | `public.test.ts`: B uses it after the unpublish, `GET /exercises/{id}` returns it, B's list does not. |
| AC13 | `src/server/sync/__tests__/push.test.ts`: a session push that references an unpublished exercise succeeds, then A's delete gets 409. |
| AC14 | `pull.test.ts`: full download has community rows. Incremental pull sends a tombstone for an unpublished, unused row, and `isListed: false` for a used one. `src/services/local-db/__tests__/community.test.tsx`: offline search shows listed community rows and hides unlisted ones. `src/services/sync/__tests__/apply.test.tsx`: a community tombstone deletes the row. |
| AC15 | `src/services/local-db/__tests__/community.test.tsx`: `localSubstitutes` ranks a community row and skips an unlisted one. `public.test.ts`: `gym=1` hides a community row that needs missing equipment. |
| AC16 | `src/server/exercises/__tests__/write.test.ts`: duplicate of a community exercise copies the private frames, sets `sourceExerciseId`, and the source does not change. |
| AC17 | `public.test.ts`: a `uk`-only public exercise read with locale `en` has the Ukrainian name. |
| AC18 | `e2e/30-public-exercises.spec.ts` on the `mobile` and `desktop` projects: no horizontal scroll on the form, the catalog and the details page. |
| Trigger | `public.test.ts`: delete user A. A's public exercise stays with `owner_id = null` and B reads `author: { deleted: true }`. A's private exercise is gone. |
| Idempotency | `write-route.test.ts`: the same `PUT` with `isPublic: true` twice gives one row and the first `published_at`. |
| Schemas | `src/shared/schemas/__tests__/exercise.test.ts`: `isPublic` defaults to `false` on create and stays absent on `PATCH`. |

## 10. Risks and open questions

- **Spec 18 is not in `main`.** Step 0 merges it. If spec 18 changes during its review, merge it again before step 7.
- **Signed URLs in Dexie expire after 1 hour.** Community photos then show the placeholder until the next pull. Own exercises have the same behaviour now. Spec 17 does not cache images. Accept this.
- **The "in use" check scans JSON in sessions.** It runs only on unpublish, delete and the details read of an own exercise. The `user_id` filter comes first. If it gets slow, add a GIN index on `workout_session.exercises` in a later change.
- **Private exercise in use (offline case).** The tracking type lock applies only while the exercise is public, as the spec says. After an offline conflict, the author can change the tracking type of a private exercise that another user has. The chance is very small. Record it if the review finds it important.
- **A deleted exercise and an offline push.** If A deletes an unused exercise while B's device adds it offline, B's push fails with "Unknown exercise", as for any deleted exercise now. The spec covers only unpublish.
- **Profile missing.** The app requires onboarding before the library, so an author always has a profile. `toAuthor` returns `{ deleted: true }` if the profile is missing.
- **Data visibility rule.** This spec makes exercises the first user data that other users can read. Propose an ADR to the lead before `/implement`.
- No open question blocks the implementation.

## 11. Implementation notes

- Step 0 merged `feat/18-exercise-substitution` into this branch. The only conflict was in `DECISIONS.md`. Both entries stay.
- The lead approved `pnpm db:migrate` on the shared database. Migrations `0009_organic_morlun` (columns, check, index, foreign key) and `0010_user_delete_private_exercises` (trigger) ran.
- `updateExerciseColumns` takes `publish: true` in place of a `publishedAt` value. It writes `coalesce(published_at, now())`, so the caller cannot overwrite the first publish time.
- `findVisibleExercises` is raw SQL now, because `referenceableSql` is a fragment for the alias `e`. It keeps `for share of e`.
- `apply.ts` deletes a tombstone when `isOwn` or `author !== null`, not `isPublic`. The reason: an unpublished exercise comes with `isPublic: false`, but it keeps its author.
- `putLocalExerciseResponse` keeps `isListed` of the stored row, with `true` as the default.
- The publish dialog uses `ConfirmDialog` with no `stacked` prop, as the other form dialog does.
- The author line puts the text in a `span`, so the text is one element next to the avatar.
- Server tests for AC1–AC17 are in one file, `src/server/exercises/__tests__/public.test.ts`. It also has the pull tests for AC4 and AC14, the trigger test and the duplicate test (AC16). `pull.test.ts`, `push.test.ts`, `write.test.ts` and `apply.test.tsx` did not change. The device tests are in `src/services/local-db/__tests__/community.test.tsx`.
- AC13 is tested with `putSession` after the unpublish, not through the sync push. The push calls the same service.
- The catalog test "gym chip after Mine" now expects the order Mine, Community, gym.

## 12. Review — 2026-12-10

**Verdict:** Pass with notes

| AC | Result | Evidence |
| --- | --- | --- |
| AC1 | Pass | `e2e/30-public-exercises.spec.ts`; `ExerciseCatalog.test.tsx` (Community chip, `community=1`); `ExerciseListItem.test.tsx`; `ExerciseForm.test.tsx`; `review/30/AC1-*-dialog.png`, `AC1-*-published-toast.png`, `AC1-*-community-chip.png`, `AC1-*-search.png` |
| AC2 | Pass | `public.test.ts`; `ExerciseListItem.test.tsx`; `AC2-*-mine-badges.png`, `AC2-*-community-author-empty.png` |
| AC3 | Pass | `ExerciseForm.test.tsx` (Cancel saves nothing); `AC3-*-after-cancel.png` |
| AC4 | Pass | `ExerciseDetails.test.tsx`; `public.test.ts` (pull after a profile update); walk: the new display name shows after a reload; `AC4-*-details-community.png` |
| AC5 | Pass | `public.test.ts`; walk: `PUT /workouts` with the community exercise returns 200 |
| AC6 | Pass | `public.test.ts`; walk: the other user sees the renamed exercise |
| AC7 | Pass | `ExerciseForm.test.tsx`; `write-route.test.ts` (422); walk: an edit of a public exercise saves with the locked select; `AC7-*-tracking-locked.png` |
| AC8 | Pass | `public.test.ts`; `write-route.test.ts`; walk: `PATCH` and `DELETE` return 403 |
| AC9 | Pass | `public.test.ts`; `AC9-*-after-unpublish.png` |
| AC10 | Pass | `public.test.ts`; `write-route.test.ts` (409); `ExerciseForm.test.tsx`; `ExerciseDetails.test.tsx`; `AC10-*-details-delete-disabled.png`, `AC10-*-form-checkbox-disabled.png` |
| AC11 | Pass | `public.test.ts` |
| AC12 | Pass | `public.test.ts`. See finding 2 for "Duplicate as my own" in this state. |
| AC13 | Pass | `public.test.ts` (`putSession` after the unpublish, then delete returns 409) |
| AC14 | Pass | `community.test.tsx`; `public.test.ts` (tombstone in the pull); `AC14-*-offline-community.png` |
| AC15 | Pass | `public.test.ts` (swaps, gym filter); `community.test.tsx` (`localSubstitutes`) |
| AC16 | Pass | `public.test.ts` (copy from `exercise-user-media`, `sourceExerciseId` set) |
| AC17 | Pass | `public.test.ts` |
| AC18 | Pass | walk at 390×844 and 1440×900: no horizontal scroll on the form, the catalog and the details page; `AC18-*-form-checkbox.png`, `AC18-mobile-filter-sheet-chips.png` |

### Findings

1. [major] Any user can reference an exercise that was public once, also after the unpublish — `src/server/exercises/visibility.ts:18`. The rule accepts every row with `published_at`, not only rows the device knew. A user who kept the id can add it to a workout through the API. After that, the user reads the author's later private edits, and the author can never delete the exercise. The spec allows this only for the offline conflict. `DECISIONS.md` accepts the rule, but the lead must confirm this side effect.
2. [minor] "Duplicate as my own" fails for an exercise that is no longer public — `src/server/exercises/queries.ts:235`, `src/features/exercises/ExerciseDetails/ExerciseDetails.tsx:70`. The details page shows the action for every exercise that is not own. The server accepts only a listed source, so the save returns 404 and the form shows a general error.
3. [minor] The in-use check scans session JSON with no index — `src/server/exercises/queries.ts:149`, `src/server/exercises/visibility.ts:22`. Every `GET /exercises/{id}` of an own exercise runs it, also for a private exercise. The client also sends this read for every own exercise on the details page and in the edit form (`ExerciseDetails.tsx:42`). The cost grows with the `workout_session` table.
4. [minor] The tracking type is not locked for a private exercise that other users still use — `src/server/exercises/write-service.ts:90`. This happens after the offline conflict (AC13). The author can change the tracking type and break the sets of other users. The plan lists this as a risk.
5. [minor] The real Community empty state ("No community exercises yet") was not walked in the UI. The shared database has community exercises, so the walk got "No exercises found" (`AC1-*-community-empty.png`). `ExerciseCatalog.test.tsx` covers the copy.

### Checks

- lint: 0 errors (14 warnings, all in `.claude/worktrees/`).
- typecheck: 0 errors. `i18n:check`: complete.
- tests: `pnpm test` — 159 files, 1033 tests passed.
- e2e: `30-public-exercises` passed on mobile and desktop. `06-exercise-catalog` and `07-custom-exercises` passed. One `06` test ("not-found state", desktop) timed out on the first run, while the dev server compiled. It passed on the next run.

### Out of scope

- The dev server logs a `generateMetadata` error on `/library/exercises/[id]` (uncached data). The Next.js overlay shows "1 Issue" on that page. The code is older than spec 30.
- The offline catalog hint says "exercises from your workouts and history". The device keeps the full catalog and the community exercises now (specs 18 and 30).
- Signed photo URLs in Dexie expire after 1 hour (plan risk).
- An ADR for the new visibility rule is still not written. The lead did not answer this question.

### Fixes after the review — 2026-12-10

- Finding 1: the lead keeps the rule as an accepted risk (`DECISIONS.md`).
- Finding 2: `findDuplicateSourceMedia` accepts every exercise of another user that the user can read (`readableSql`), so a user can duplicate an exercise that they use after an unpublish.
- Finding 3: `in_use` and `isUsedByOthers` skip the scan for an exercise that was never public (`published_at is null`). No index was added, because an index needs a migration.
- Finding 4: `writeFields` throws `EXERCISE_TRACKING_LOCKED` also for a private exercise that other users use. The form locks the tracking select with the hint "Other people use this exercise".
- New tests: two in `public.test.ts`, one in `ExerciseForm.test.tsx`.

