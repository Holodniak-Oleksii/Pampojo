# 18-exercise-substitution — technical plan

Spec: `docs/specs/18-exercise-substitution.md`

## 1. Summary

A user in a session can swap an exercise that has no logged sets. A swap sheet ranks replacements with one pure function, `rankSubstitutes`, in `src/shared/substitution/`. The client runs it over Dexie, so the sheet works offline. The server runs the same function in `GET /api/v1/exercises/{id}/substitutes` for spec 22.

The swap puts a new session entry at the same position. The entry stores the planned exercise in `substitutedFromExerciseId` and `substitutedFrom`. `putSet` copies `substitutedFromExerciseId` to each set log. "Replace in workout" also changes the workout through the existing `PUT /api/v1/workouts/{id}`.

Dexie gets the full system catalog. The pull sends all system exercises, the prune keeps them, and `SYNC_DOWNLOAD_VERSION` goes from 1 to 2, so every device downloads once more.

The UI follows the canvas <https://claude.ai/artifact/9LCaF9jJXfMr5T8SHeZFVP>, boards D18.1–D18.14. Section 6 describes every board, so you do not need the canvas.

## 2. Acceptance criteria

- AC1: For Bench Press (`barbell-bench-press`) with the reason "Equipment busy", the "Barbell" exclude chip is on. The top 3 suggestions are Dumbbell Bench Press, Incline Dumbbell Press and Machine Chest Press. No suggestion has `barbell` in any requirement group that `barbell` alone meets.
- AC2: No suggestion fails `isAvailableInGym(requirements, gym − excluded)`. With no saved gym, all 38 `GYM_EQUIPMENT` items count as the gym.
- AC3: With the network off, the swap sheet shows suggestions from Dexie (the full system catalog and the own exercises), and "Лише сьогодні" works.
- AC4: "Лише сьогодні" does not change the workout. Each new set log of the new entry has `exerciseId` = the new exercise and `substitutedFromExerciseId` = the planned exercise, on the device and on the server.
- AC5: Online, "Замінити в тренуванні" changes the first workout exercise whose `exerciseId` is the planned exercise. The new workout exercise keeps its id, sets, reps, duration, distance and notes, and has `targetWeightKg: null`. Offline, the button has the spec 17 blocked style and a tap shows "Потрібен інтернет".
- AC6: An entry with a logged set shows no "Замінити вправу" in the card and no swap button in the list. No suggestion is an exercise that is already in the session.
- AC7: "Discomfort" turns on no chip. For Bench Press, no suggestion in the top 3 has the `horizontal_push` pattern.
- AC8: The sheet shows 3 suggestions. "Показати більше" shows up to 10 and then hides. With no candidates, the sheet shows "Немає підхожої заміни", the text and "Обрати з каталогу". A choice in that picker can replace the exercise with both actions.
- AC9: The line "замість <planned name>" shows in the current exercise card, the exercise list (mobile sheet and desktop column) and the summary. History and the calendar open the same summary.
- AC10: Progress, records, volume and "last time" count `set_log.exerciseId`. The planned exercise gets no data from the session. This needs no change in the progress code. A test proves it.
- AC11: A second swap of a swapped entry keeps the first planned exercise in `substitutedFromExerciseId`. A swap back to the planned exercise clears `substitutedFromExerciseId` and `substitutedFrom`.
- AC12: `GET /api/v1/exercises/{id}/substitutes` returns the same ids in the same order as `rankSubstitutes` for the same input. It never returns another user's own exercise. An unknown gym key or reason returns 400. An unknown id, or another user's own exercise id, returns 404.
- AC13: After a sync, Dexie has every live system exercise. `pruneLocal` deletes no exercise.
- AC14: `rankSubstitutes` has table-driven unit tests with at least 15 cases. The cases include an exercise with `[]`, an empty gym, and each reason.
- AC15: The swap sheet, the picker and the session work at 390px and 1440px with no horizontal scroll.

## 3. Data

No migration. `set_log.substituted_from_exercise_id` exists (`src/server/db/schema/session.ts`).

### Zod schemas

`src/shared/schemas/session.ts`:

- Add to `sessionExerciseSchema`, before `.strict()`:
  - `substitutedFromExerciseId: z.uuid().nullable().optional()`;
  - `substitutedFrom: z.object({ id: z.uuid(), name: z.string().min(1).max(200) }).strict().nullable().optional()`.
- Add a refine to `sessionExerciseSchema`: both fields are null or missing, or both are set and `substitutedFrom.id === substitutedFromExerciseId`. Path `['substitutedFrom']`, error "Substitution fields do not match".
- Add a refine: `substitutedFromExerciseId !== exerciseId`. Path `['substitutedFromExerciseId']`.
- Add to `setLogSchema`: `substitutedFromExerciseId: z.uuid().nullable().default(null)`. The default lets older cached responses parse.
- `putSetInputSchema` and `patchSetInputSchema` do not change.

`src/shared/schemas/substitution.ts` (new):

```ts
export const SUBSTITUTION_REASON = { BUSY: 'busy', MISSING: 'missing', DISCOMFORT: 'discomfort' } as const;
export const substitutionReasonSchema = enumOf(SUBSTITUTION_REASON);

export const substitutesQuerySchema = z.object({
  reason: substitutionReasonSchema.optional(),
  exclude: repeatable(gymEquipmentSchema, GYM_EQUIPMENT_KEYS.length).default([]),
  skip: repeatable(z.uuid(), SESSION_EXERCISES_MAX).default([]),
  limit: z.coerce.number().int().min(1).max(SUBSTITUTES_MAX).default(SUBSTITUTES_MAX),
}).strict();

export const substituteItemSchema = z.object({
  exercise: exerciseListItemSchema,
  score: z.number(),
  matchedPrimaryMuscles: z.array(muscleGroupSchema),
  gymEquipment: z.array(z.array(gymEquipmentSchema)),
});
export const substitutesResponseSchema = z.object({ items: z.array(substituteItemSchema) });
```

- `repeatable` is the helper in `src/shared/schemas/utils.ts` that `GET /exercises` uses for `muscle`. So `exclude` and `skip` are repeated query parameters (`?exclude=barbell&exclude=flat_bench`), not comma lists. This keeps one query style in the API. Record it under Implementation notes and in `docs/tech/API.md`.
- Put `SUBSTITUTION_REASON` in `src/constants/substitution.ts` with `SUBSTITUTES_MAX = 10` and `SUBSTITUTES_FIRST = 3`, if the constants rule of the repo puts enums there. Follow the pattern of `SESSION_STATUS`.

### Dexie

- No new table and no new Dexie version. `LocalSetLog` extends the set log type, so it gets `substitutedFromExerciseId`. Rows that exist on a device have no field. Read them as `null` (`set.substitutedFromExerciseId ?? null`).
- `src/constants/sync.ts`: `SYNC_DOWNLOAD_VERSION = 2`. `needsDownload` in `src/services/sync/download.ts` then starts one full download on each device. A device with sessions or an outbox runs it in the background (spec 16 behaviour).

### Docs

Update these with the code (step 12):

- `docs/tech/DATA_MODEL.md`: the `exercises` jsonb of `workout_session` gets `substitutedFromExerciseId` and `substitutedFrom: { id, name }`. `set_log.substitutedFromExerciseId` says that the server copies it from the entry.
- `docs/tech/API.md`: the substitutes endpoint, and the new field in set log responses.
- `docs/tech/OFFLINE.md`: the "What is local" row for exercises says the full system catalog and all own exercises. The sentence "The rest of the system catalog is online only" goes away.

## 4. API

### `GET /api/v1/exercises/{id}/substitutes` (new)

- Route file: `src/app/api/v1/exercises/[id]/substitutes/route.ts`.
- `withHandler({ auth: 'required', params: exerciseIdParamsSchema, query: substitutesQuerySchema })`. It calls one service function and returns `json(result)`. The locale comes from the request, as in `src/app/api/v1/exercises/[id]/route.ts`.
- Response 200: `{ items: [{ exercise, score, matchedPrimaryMuscles, gymEquipment }] }`, in rank order, at most `limit` items. `exercise` is an `ExerciseListItem` with `section: null`.
- 400 `VALIDATION_FAILED`: an unknown gym key, an unknown reason, a bad uuid in `skip`, more than 30 `skip` values, or `limit` out of 1–10.
- 404 `EXERCISE_NOT_FOUND`: the id is unknown, deleted, or another user's own exercise.
- Read only, so no idempotency work. `Cache-Control: private, no-store` comes from `withHandler`.

### Changed responses

- Set logs in `GET /api/v1/sessions/{id}`, `PUT /api/v1/sets/{id}`, `PATCH /api/v1/sets/{id}` and the pull get `substitutedFromExerciseId` (uuid or null). Additive.
- Session `exercises[]` in every session response and in the pull can carry the two new fields. Additive.

### Changed rules

- `PUT /api/v1/sessions/{id}` and `PATCH /api/v1/sessions/{id}` accept the two new entry fields. The server checks that `substitutedFromExerciseId` is an exercise visible to the user. An unknown id returns 400 `VALIDATION_FAILED` with the path `['exercises', index, 'substitutedFromExerciseId']`.
- The rule "a session exercise cannot change its exercise" stays. A swap sends a new entry id, so it does not hit this rule.
- `PUT /api/v1/sets/{id}` writes `substituted_from_exercise_id` from the session entry. The body does not change.

## 5. Server

Every query in this section filters by the acting user. A row of another user is "not found".

### Ranking (shared)

`src/shared/substitution/`:

- `constants.ts`: `SCORE = { primaryMuscle: 3, samePattern: 4, samePatternDiscomfort: -6, sameMechanic: 2, sameTrackingType: 2, closeDifficulty: 1, secondaryMuscle: 1 }`, `PREFILL_GROUPS = ['free_weights', 'machines', 'cables']`.
- `rank.ts`:

```ts
export interface SubstitutionExercise {
  id: string;
  name: string;            // in the UI locale; only the tie order uses it
  primaryMuscles: readonly MuscleGroup[];
  secondaryMuscles: readonly MuscleGroup[];
  movementPattern: MovementPattern | null;
  mechanic: Mechanic | null;
  trackingType: TrackingType;
  difficulty: Difficulty | null;
  popularity: number | null;
  gymEquipment: readonly (readonly GymEquipment[])[];
}

export interface RankInput {
  planned: SubstitutionExercise;
  candidates: readonly SubstitutionExercise[];
  reason: SubstitutionReason | null;
  excluded: readonly GymEquipment[];
  gymEquipment: readonly GymEquipment[] | null; // null = no saved gym = all items
  skipIds: readonly string[];
  locale: string;
  limit?: number;          // default SUBSTITUTES_MAX
}

export interface RankedSubstitute {
  exercise: SubstitutionExercise;
  score: number;
  matchedPrimaryMuscles: MuscleGroup[];
}

export function rankSubstitutes(input: RankInput): RankedSubstitute[];
export function excludeChoices(requirements): GymEquipment[];      // distinct items, GYM_EQUIPMENT order
export function prefilledExclusions(requirements, reason): GymEquipment[];
```

- **Candidate rule.** Skip the planned id, every id in `skipIds`, and every id twice. Keep a candidate when it shares a primary muscle, or when it has the same non-null `movementPattern` and that pattern is not `isolation`.
- **Gym rule.** `available = (gymEquipment ?? GYM_EQUIPMENT_KEYS) − excluded`. Keep a candidate only when `isAvailableInGym(candidate.gymEquipment, available)` is true. Reuse `src/shared/gym.ts`.
- **Score.** Add the `SCORE` values:
  - `primaryMuscle` for each shared primary muscle;
  - `samePattern` when both patterns are equal and not null, or `samePatternDiscomfort` instead when the reason is `discomfort`;
  - `sameMechanic` when both mechanics are equal and not null;
  - `sameTrackingType` when the tracking types are equal;
  - `closeDifficulty` when both difficulties are not null and differ by at most 1;
  - `secondaryMuscle` for each shared secondary muscle.
- **Order.** Score high to low, then `popularity` high to low (null last), then `name.localeCompare(other, locale)`, then `id`.
- **Output.** The first `limit` items. `matchedPrimaryMuscles` keeps the order of the candidate's `primaryMuscles`.
- `excludeChoices` flattens the groups and returns the items in `GYM_EQUIPMENT_KEYS` order.
- `prefilledExclusions` returns `[]` for no reason and for `discomfort`. For `busy` and `missing`, it returns the `excludeChoices` items whose group in `GYM_EQUIPMENT` is in `PREFILL_GROUPS`. Use the group data that `src/constants/gym.ts` already has.
- `index.ts` exports the three functions, the types and the constants.

### Sessions

`src/server/sessions/service.ts`:

- `assertVisibleExercises` (PUT) and `assertNewExercises` (PATCH): add each non-null `substitutedFromExerciseId` to the ids that `findVisibleExercises` checks. Throw `invalid(['exercises', index, 'substitutedFromExerciseId'], 'Unknown exercise')` for an id that is not visible. In `assertNewExercises`, check this only for entries that are new or whose `substitutedFromExerciseId` changed.
- `putSet`: find the entry with `trackingTypeOf`'s lookup. Pass `substitutedFromExerciseId: entry.substitutedFromExerciseId ?? null` to `upsertSetLog`. Change `trackingTypeOf` to return the entry, or add a small `entryOf` helper next to it.
- `upsertSetLog` in `src/server/sessions/queries.ts`: accept and write `substitutedFromExerciseId`, also on conflict.
- `toSetLog`: map `row.substitutedFromExerciseId ?? null`.

### Sync pull

`src/server/sync/pull-queries.ts`:

- `pullExercises`, full download (`range.low === null`): `(e.owner_id is null and e.deleted_at is null) or (own and e.deleted_at is null)`.
- `pullExercises`, incremental: `(visible and changed)`. Keep the translation check of `changed`. `referencedExercises` and `newlyReferencedExercises` are no longer used by exercises. Delete them only if nothing else calls them.
- `countFull` uses the same phase function, so the download totals follow.
- The set log pull query (near line 339) selects `l.substituted_from_exercise_id`. `src/server/sync/pull.ts` maps it to `substitutedFromExerciseId` in `changes.setLogs`.
- `syncSetLogSchema` extends `setLogSchema`, so it gets the field.

### Substitutes

- `src/server/exercises/queries.ts`: add `listSubstitutionRows(db, { userId, locale })`. One query: every exercise visible to the user (`visibleTo`) with `id`, `coalesce(tr.name, tf.name) as name` (use `translationJoins`), `primary_muscles`, `secondary_muscles`, `movement_pattern`, `mechanic`, `tracking_type`, `difficulty`, `popularity`, `gym_equipment`, `equipment`, `media`, `owner_id`, `laterality`. About 210 system rows plus own rows. One query, no N+1.
- `src/server/exercises/substitution-service.ts` (new, `import 'server-only'`):

```ts
export async function listSubstitutes(
  userId: string, locale: Locale, id: string, query: SubstitutesQuery, db = getDb(),
): Promise<SubstitutesResponse>
```

  1. Load the rows with `listSubstitutionRows`. If the planned id is not in them, throw `DomainError(EXERCISE_ERROR.NOT_FOUND)`.
  2. Read the gym with `findGym(userId, db)` from `src/server/gym/service.ts`. `null` means no saved gym.
  3. Map the rows to `SubstitutionExercise` with `only` / `orNull` / `knownTrackingType` and the `requirements` helper. Move `requirements` from `service.ts` to an exported helper if you need it.
  4. Call `rankSubstitutes` with `reason: query.reason ?? null`, `excluded: query.exclude`, `skipIds: query.skip` and `limit: query.limit`.
  5. Call `resolveFrames` once for the result rows. Build each `ExerciseListItem` as `listExercises` does, with `section: null` and `isOwn: row.owner_id === userId`.

## 6. Client

### Shared parts

- **Ranking over Dexie.** `src/services/local-db/substitutes.ts`:
  - `toSubstitutionExercise(row: LocalExercise, lang)` maps a Dexie row. The name comes from `localExerciseName`.
  - `localSubstitutes(db, { plannedId, reason, excluded, skipIds }, lang)` reads `db.exercises` (live rows only) and the gym with `getLocalGym`. `undefined` and `null` both mean "no saved gym". It returns `{ planned, items }`. `items` are `{ item: ExerciseListItem, matchedPrimaryMuscles }`, built with the same `toListItem` as `searchLocalExercises`. Export `toListItem` from `exercises.ts` for this. `planned` is null when the planned exercise is not in Dexie, and then `items` is `[]`.
  - Export both from `src/services/local-db/index.ts`.
- **Hook.** `useLocalSubstitutes(userId, input)` in `src/services/local-db/hooks.ts`, with `useLiveQuery`, and with the input fields as dependencies.
- **Swap helper.** In `src/features/session/utils.ts`:

```ts
export function swappedEntry(
  old: SessionExercise, item: ExerciseListItem, newId = () => crypto.randomUUID(),
): SessionExercise
```

  - The result has a new `id`, `exerciseId: item.id`, and `exercise` built as `entryFromCatalog` does.
  - It keeps `plannedSets`, `targetSets`, `targetRepsMin`, `targetRepsMax`, `targetDurationSec`, `targetDistanceM` and `notes` of `old`. `targetWeightKg` is `null`.
  - The original is `old.substitutedFrom ?? { id: old.exerciseId, name: old.exercise.name }`.
  - If `item.id === original.id`, both substitution fields are `null`. Else `substitutedFromExerciseId: original.id` and `substitutedFrom: original`.
- **Workout input helper.** In `src/features/session/utils.ts`:

```ts
export function workoutWithReplacement(
  workout: Workout, plannedId: string, newExerciseId: string,
): PutWorkoutInput | null
```

  - It finds the first `workout.exercises` item with `exerciseId === plannedId`. If none exists, it returns `null`.
  - It maps every item to the `workoutExerciseInputSchema` shape (id, exerciseId, the targets, notes). The matched item gets `exerciseId: newExerciseId` and `targetWeightKg: null`. Other items are unchanged.
  - `name` and `description` come from the workout.

### Repository

`src/services/local-db/session-repository.ts`:

- New `swapEntry(sessionId, oldEntryId, next: SessionExercise)`. One `write`:
  1. Read the session.
  2. If the old entry has a live set log, throw an error. The UI never offers this.
  3. Replace the old entry with `next` at the same index.
  4. Set `currentEntryId` to `next.id` when the old entry was current.
  5. Remove the drafts whose key starts with `${oldEntryId}:`.
  6. Call `patch(sessionId, { exercises }, { exercises, currentEntryId, drafts })`.
- `logSet`: the local set gets `substitutedFromExerciseId: entry.substitutedFromExerciseId ?? null`. The outbox body (`PutSetInput`) does not change.
- `importRemote` and the pull apply code keep the field as the server sends it.

### Prune

`src/services/sync/prune.ts`: delete the block that removes unused exercises (from `const used` to `bulkDelete(unused)`). Keep the session part. Update the comment: the device keeps all exercises, and pull tombstones remove deleted ones.

### Swap sheet (D18.1–D18.6, D18.13)

New feature folder `src/features/session/SwapSheet/`: `SwapSheet.tsx`, `SwapSuggestions.tsx`, `SwapActions.tsx`, `index.ts`, `__tests__/SwapSheet.test.tsx`.

```ts
export interface SwapSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: LocalSession;
  entry: SessionExercise;          // the entry to swap
  onDone: (next: SessionExercise) => void; // after a swap, to warm "last time" and pages
}
```

- **State:** `reason: SubstitutionReason | null`, `excluded: GymEquipment[]`, `selectedId: string | null`, `expanded: boolean`, `pickerOpen: boolean`, `pickedFromCatalog: ExerciseListItem | null`. Reset all of them when the sheet opens for a new entry.
- **Planned exercise:** `entry.substitutedFrom?.id ?? entry.exerciseId` is the exercise to rank against. Then a second swap ranks against the first plan. `skipIds` are the `exerciseId` values of the other session entries. The current entry's exercise is not skipped, because it is not the planned one after a swap. Skip it only when it is the planned exercise.
- **Requirements for the chips** come from the planned exercise's Dexie row (`gymEquipment`).
- **Reason tap:** a tap on the reason that is on turns it off. A tap on another reason turns it on and sets `excluded = prefilledExclusions(requirements, reason)`. A reason off sets `excluded = []`. Then the user can toggle any chip.
- **Frame, mobile (< `lg`):** the existing `Sheet` with `side="bottom"`, `bg-card`, top 96px from the top edge (`h-[calc(100dvh-96px)]`), the grabber, and the 8px top radius. The scrim is `rgba(12,11,10,0.62)`. Use the session dark tokens (`bg-card` is `#2A2724` in the session).
- **Frame, desktop (`lg`+, D18.13):** the existing `Dialog`, 560px wide, about 760px high (max `calc(100dvh-140px)`), 6px radius, the floating shadow. The same content.
- **Header:** `SheetTitle` / `DialogTitle` "Замінити {{name}}" (20/800, 22 on desktop, wraps), and the close button (44px, secondary text).
- **Reason chips:** a `role="group"` with `aria-label` "Причина" and no visible label. Each chip is a `button` with `aria-pressed`, 44px tall, 4px radius, padding 14px.
  - Off: a 1px `--border-strong` outline (`#4A4541` in the session), transparent, 15/600.
  - On: a 1.5px `--accent` outline, `--input-surface` fill (`#353130`), a lucide `Check` (18px, accent, stroke 2.4) before the label, 15/700.
- **Exclude row:** hidden when `excludeChoices` is empty. A 14/600 secondary label "Виключити обладнання" with an id, and a `role="group"` with `aria-labelledby`. Off chips look like off reason chips. An on chip has the accent outline, the input fill, a lucide `Ban` (18px, accent) and a line-through label (`decoration-muted-foreground`). Labels come from `useGymEquipmentLabels`.
- **Suggestions (`SwapSuggestions`):** a `ul` with `role="listbox"` and `aria-label` "Пропозиції", with a top divider and row dividers in `--border`.
  - Show `items.slice(0, expanded ? 10 : 3)`.
  - Each row is an `li` with `role="option"`, `aria-selected`, at least 76px high, padding 12px 16px (24px on desktop). A click or Enter / Space selects it.
  - The row holds `ExerciseImage` (48px, 3px radius, `compact`), the name (16/700), the muscles (14, secondary, from `useExerciseLabels`, joined with ", "), and "Потрібно: {{list}}" (14, secondary).
  - The list joins the groups with " · ". Each group uses `formatRequirementGroup(group, labels, t('or'))` from `src/features/gym/utils.ts`, with full names. `[]` shows "Потрібно: Нічого особливого".
  - On desktop the muscles and the equipment line are one line joined with " · " (D18.13).
  - The right side has a 44px box with the diamond. Not selected: 20px rotated square, 1.5px `--planned` outline. Selected: a 22px light `--foreground` fill with a dark `Check` inside, counter-rotated. A selected row has the `--input-surface` fill.
- **"Показати більше":** a full-width ghost button, 48px, secondary text 15/700, with `ChevronDown`. Show it only when `!expanded && items.length > 3`.
- **Before a choice:** the bottom of the sheet shows the centered muted hint "Обери вправу, щоб замінити." (14).
- **After a choice (`SwapActions`):** a footer fixed to the bottom with a top divider, padding 12px 16px and the safe area. The list scrolls above it.
  - Mobile: two full-width 52px buttons in a column. "Лише сьогодні" is the light primary (`bg-foreground text-background`, 16/800). "Замінити в тренуванні" is outlined (16/700).
  - Desktop: one row on the right, the outlined button first and the primary last, both 48px.
  - "Замінити в тренуванні" is wrapped in `OnlineOnly` with `kind="label"`, with `WifiOff` before the label when offline. Online with no `session.workoutId`, hide this button.
- **Empty (D18.5):** when `items` is empty, the area under the chips shows a top divider, then "Немає підхожої заміни" (18/800), the sentence (15/400, secondary, max 320px wide), and an outlined 48px "Обрати з каталогу" with a lucide `Search` icon. The button opens the picker (single mode). The empty state also shows when `planned` is null.
- **Offline (D18.6):** no other change. The ranking reads Dexie.

### Catalog picker in single mode (D18.12)

`src/features/workouts/ExercisePicker/ExercisePicker.tsx`, additive props:

```ts
selection?: 'multi' | 'single';   // default 'multi'
title?: string;                    // default t('Add exercises')
footer?: (picked: ExerciseListItem | null) => ReactNode; // single mode only
```

- In single mode a tap on a row's diamond selects that one item and clears the others. The diamond uses the swap sheet style (light fill and check, no number). `room` is not used.
- In single mode, the footer renders `footer(picked)` in place of the "Add N exercises" button.
- The swap sheet passes `title={t('Choose from catalog')}` and a footer with `SwapActions` for the picked item. The picker opens over the swap sheet with `className="text-foreground"` as in `SessionView`.
- A pick from the picker uses the same `swappedEntry` path. The skip rule is the same: if the picked item is already in the session, `SwapActions` is disabled. Show no message, because the sheet already offers other choices.

### Swap actions

In `SwapSheet`, with `swap(item: ExerciseListItem, inWorkout: boolean)`:

1. `const next = swappedEntry(entry, item)`.
2. `await repository.swapEntry(session.id, entry.id, next)`.
3. `void prefetchLastPerformance(db, [item.id])` and `void warmPages(exerciseDetailPaths([item.id]))`, as `SessionView` does for an added exercise.
4. Close the sheet and call `onDone(next)`.
5. If `inWorkout`, call `replaceInWorkout(session.workoutId, plannedId, item.id)` from a new hook `src/features/session/hooks/useReplaceInWorkout.ts`:
   - `fetchWorkout(workoutId)` from `src/api/workouts.ts`. `null` means deleted.
   - `workoutWithReplacement(workout, plannedId, item.id)`. `null` means no match.
   - `usePutWorkoutMutation().mutateAsync({ id: workoutId, input })`.
   - On `null` or any error, show the toast "Не вдалося оновити тренування." The session swap stays. Do not retry.
   - The toast uses `toast()` from `sonner` with the same look as the sync failure toast of spec 10 (light toast, a `--destructive` outline diamond, a close button). Check `src/services/sync/useSyncRunner.ts` for the existing call shape, and reuse its options.

### Session screen changes

- `src/features/session/ActiveSession/ExerciseHeader.tsx` (D18.7, D18.9, D18.14):
  - New props `substitutedFromName: string | null`, `canSwap: boolean`, `onSwap: () => void`.
  - Under the name, before "Минулого разу", show "замість {{name}}" (14/400, secondary) when the name is not null.
  - Under the header link, show the 44px outlined button "Замінити вправу" with lucide `ArrowLeftRight` (18px), 15/700. On mobile it sits 68px from the left edge, so it lines up with the name. On desktop (`lg`) it sits on the right side of the header row. Show it only when `canSwap`.
- `src/features/session/ActiveSession/SessionExerciseList.tsx` (D18.8, D18.14):
  - New prop `onSwap: (entryId: string) => void`.
  - A row with `logged === 0` gets a 44px icon button with `ArrowLeftRight` (20px), `aria-label` "Замінити {{name}}", before the "×" button.
  - Under the name, show "замість {{name}}" (14, secondary) when the entry has `substitutedFrom`. "Зараз" stays for the current row on mobile and goes under that line.
- `src/features/session/ActiveSession/SessionView.tsx`:
  - New state `swapEntryId: string | null`.
  - Pass `canSwap={loggedCount(current, setLogs) === 0}`, `onSwap={() => setSwapEntryId(current.id)}` and `substitutedFromName={current.substitutedFrom?.name ?? null}` to `ExerciseHeader`.
  - Pass `onSwap={(id) => { setListOpen(false); setSwapEntryId(id); }}` to `SessionExerciseList`.
  - Render `SwapSheet` for the entry with `swapEntryId`.
- `src/features/session/ActiveSession/SessionSummary.tsx` (D18.11): each exercise row with `substitutedFrom` shows "замість {{name}}" under the name (14, secondary).

### Layout checks

- 390px: the sheet fills the width, chips wrap, and long names and equipment lines wrap. No element is wider than the screen.
- 1440px: the dialog is 560px and centered. The three session columns do not change.

## 7. Copy

Add each key to `src/i18n/locales/en.json` and `uk.json`. Run the catalog check (`src/i18n/check-catalogs.ts`).

| Key (en) | uk |
| --- | --- |
| Swap exercise | Замінити вправу |
| Swap {{name}} | Замінити {{name}} |
| Reason | Причина |
| Equipment busy | Зайнято |
| No equipment | Немає обладнання |
| Discomfort | Дискомфорт |
| Exclude equipment | Виключити обладнання |
| Suggestions | Пропозиції |
| Needs: {{list}} | Потрібно: {{list}} |
| Show more (`context: 'swap'`, key `Show more_swap`) | Показати більше |
| Choose an exercise to swap in. | Обери вправу, щоб замінити. |
| Today only | Лише сьогодні |
| Replace in workout | Замінити в тренуванні |
| No fitting swap | Немає підхожої заміни |
| Your gym has no equipment for similar exercises. Remove an exclusion or choose an exercise yourself. | Твій зал не має обладнання для схожих вправ. Зніми виключення або обери вправу сам. |
| Choose from catalog | Обрати з каталогу |
| instead of {{name}} | замість {{name}} |
| Couldn't update the workout. | Не вдалося оновити тренування. |

- "Needs internet" / "Потрібен інтернет", "Nothing special" / "Нічого особливого" and "or" / "або" exist. Reuse them.
- "Show more" exists as "Показати ще" in another screen. The swap sheet uses the `swap` context, so both texts stay.
- If a key exists with another meaning, add an i18next `context`, as `SessionView` does for `Finish`.

## 8. Steps

Each step ends with `pnpm typecheck` passing.

1. **Ranking.** Create `src/constants/substitution.ts`, `src/shared/substitution/{constants,rank,index}.ts`. Write `src/shared/substitution/__tests__/rank.test.ts`.
2. **Schemas.** Change `src/shared/schemas/session.ts` (entry fields, refines, `setLogSchema`). Create `src/shared/schemas/substitution.ts`. Extend `src/shared/schemas/__tests__` with the entry refine cases.
3. **Server sessions.** Change `src/server/sessions/service.ts` and `queries.ts` (visible check, `putSet`, `upsertSetLog`, `toSetLog`). Add tests in `src/server/sessions/__tests__/`.
4. **Server pull.** Change `src/server/sync/pull-queries.ts` and `pull.ts` (exercise filter, set log column). Add tests in `src/server/sync/__tests__/`.
5. **Substitutes endpoint.** Add `listSubstitutionRows` to `src/server/exercises/queries.ts`. Create `src/server/exercises/substitution-service.ts` and `src/app/api/v1/exercises/[id]/substitutes/route.ts`. Add `src/server/exercises/__tests__/substitution-service.test.ts` and a handler test.
6. **Device data.** Set `SYNC_DOWNLOAD_VERSION = 2`. Remove the exercise prune in `src/services/sync/prune.ts`. Add `src/services/local-db/substitutes.ts`, export `toListItem`, and add `useLocalSubstitutes`. Add `swapEntry` and the `logSet` field to `session-repository.ts`.
7. **Helpers.** Add `swappedEntry` and `workoutWithReplacement` to `src/features/session/utils.ts`, with tests in `src/features/session/__tests__/utils.test.ts`.
8. **Picker.** Add `selection`, `title` and `footer` to `ExercisePicker`. Extend its test.
9. **Swap sheet.** Create `src/features/session/SwapSheet/` and `src/features/session/hooks/useReplaceInWorkout.ts`. Add the copy keys.
10. **Session screen.** Change `ExerciseHeader`, `SessionExerciseList`, `SessionView` and `SessionSummary`.
11. **E2E.** Create `e2e/18-exercise-substitution.spec.ts`.
12. **Docs.** Update `docs/tech/DATA_MODEL.md`, `docs/tech/API.md` and `docs/tech/OFFLINE.md` (section 3).
13. Run `pnpm lint`, `pnpm typecheck` and the test files you touched.

## 9. Tests

`rank.test.ts` loads `src/server/db/seed/exercises.json` and maps each seed row to `SubstitutionExercise` (English name). The real catalog makes the cases meaningful. Use `it.each` over a table of `{ slug, reason, excluded?, gym?, skip?, expect }`.

Required rows (at least 15):

1. `barbell-bench-press`, busy: prefill `['barbell']`; top 3 = `dumbbell-bench-press`, `incline-dumbbell-press`, `machine-chest-press`.
2. `barbell-bench-press`, busy: no result needs a barbell with no alternative.
3. `barbell-bench-press`, no reason: `push-up` is not in the top 3 (tracking type bonus).
4. `barbell-bench-press`, discomfort: prefill `[]`; no `horizontal_push` in the top 3.
5. `barbell-bench-press`, missing: the same prefill as busy.
6. `barbell-back-squat`, busy: top 3 = `dumbbell-squat`, `smith-machine-squat`, `leg-press` (check against the seed when you write it).
7. `barbell-back-squat`, discomfort: the top 3 are lunges (`lunge` pattern).
8. `lat-pulldown`, missing, gym `['pulldown_row_station', 'cable_station']`: `[]`.
9. `lat-pulldown`, busy, no gym: the prefill has `pulldown_row_station` and `cable_station`; `kneeling-high-pulley-row` stays, because `cable_crossover` still meets its group.
10. `push-up` (`[]` requirements), busy: prefill `[]`, the exclude choices are `[]`.
11. Any planned exercise with an empty gym (`[]`): only results with `gymEquipment: []`.
12. `gymEquipment: null` gives the same result as all 38 items.
13. `skipIds` with `dumbbell-bench-press`: it is not in the result.
14. `limit` 10: at most 10 results; `limit` 3: 3.
15. Tie order: two equal fixtures with the same score order by popularity, then by name.
16. `triceps-pushdown`, busy, gym `['cable_station', 'dumbbells']`: no cable result.
17. Candidate rule: an `isolation` pattern alone does not make a candidate (fixture).
18. Null `movementPattern`, `mechanic` and `difficulty` give no points and no error (fixture).

| AC | Test |
| --- | --- |
| AC1 | `src/shared/substitution/__tests__/rank.test.ts` rows 1–2; `SwapSheet.test.tsx` "busy turns on Barbell and lists dumbbell and machine presses"; `e2e/18-exercise-substitution.spec.ts` |
| AC2 | `rank.test.ts` rows 8, 11, 12, 16; `src/services/local-db/__tests__/substitutes.test.ts` "reads the local gym, and no gym means all items" |
| AC3 | `e2e/18-exercise-substitution.spec.ts` "offline swap for today" (`context.setOffline(true)`); `substitutes.test.ts` "ranks system and own exercises from Dexie" |
| AC4 | `src/services/local-db/__tests__/session-repository.test.tsx` "swapEntry puts a new entry and logSet records substitutedFromExerciseId"; `src/server/sessions/__tests__/service.test.ts` "putSet copies substitutedFromExerciseId from the entry"; e2e checks that the workout page still shows the planned exercise |
| AC5 | `src/features/session/__tests__/utils.test.ts` "workoutWithReplacement changes the first match and clears the weight, null without a match"; `SwapSheet.test.tsx` "replace in workout calls putWorkout"; "offline shows the blocked button and the toast"; "a failed workout write shows the toast and keeps the swap" |
| AC6 | `SessionView` test in `src/features/session/ActiveSession/__tests__/` "no swap control after a logged set"; `rank.test.ts` row 13; `SwapSheet.test.tsx` "skips exercises already in the session" |
| AC7 | `rank.test.ts` rows 4, 7; `SwapSheet.test.tsx` "discomfort turns on no chip" |
| AC8 | `SwapSheet.test.tsx` "3 suggestions, then up to 10"; "empty state opens the picker, and a picked exercise swaps"; `ExercisePicker.test.tsx` "single mode keeps one pick and renders the footer" |
| AC9 | `SessionView` test "shows the instead-of line in the card and the list"; `SessionSummary` test "shows the instead-of line" |
| AC10 | `src/server/progress/__tests__/` "a swapped set counts for the performed exercise only" (a completed session with `substitutedFromExerciseId`; the planned exercise has no point) |
| AC11 | `utils.test.ts` "swappedEntry keeps the first plan, and a swap back clears it"; `src/shared/schemas/__tests__/session.test.ts` "rejects mismatched substitution fields" |
| AC12 | `src/server/exercises/__tests__/substitution-service.test.ts` "same order as rankSubstitutes", "hides another user's own exercise", "404 for another user's exercise"; `src/app/api/v1/exercises/__tests__/substitutes.test.ts` "400 for an unknown gym key and reason" |
| AC13 | `src/server/sync/__tests__/pull.test.ts` "full download sends every live system exercise, incremental sends changed ones"; `src/services/sync/__tests__/prune.test.ts` "keeps every exercise" |
| AC14 | `rank.test.ts`, 18 rows |
| AC15 | `e2e/18-exercise-substitution.spec.ts` on the `mobile` and `desktop` projects: open the sheet, swap, and check `document.documentElement.scrollWidth <= innerWidth` |

## 10. Risks and open questions

- **One more full download.** `SYNC_DOWNLOAD_VERSION = 2` makes every device download again. A device with data runs it in the background (spec 16). A new device in a basement with no network cannot get the catalog, as before.
- **Dexie size.** About 210 system exercises in two locales with descriptions and instructions. This is a few hundred KB of text. Images are not cached (spec 17 rule stays).
- **Existing set logs on devices** have no `substitutedFromExerciseId`. Read them as `null`.
- **Old clients** that run before the update send entries without the new fields. The server accepts that.
- **A swapped entry and an old client.** A device that runs the old code parses session responses with a strict schema and the new fields. Zod strict on the old client rejects the entry. The update ships client and server together, and the service worker loads the new client at the next launch. A device that stays on the old build until then can fail one pull page. Accept this. Note it in the PR description.
- **"Replace in workout" with two entries of the planned exercise** changes only the first. This is the lead's decision.
- **AI re-ranking and reasons** are spec 22. `listSubstitutes` returns the top 10 that spec 22 needs.
- No open question blocks the implementation.

## 11. Implementation notes

- `setLogSchema.substitutedFromExerciseId` is `.nullable().optional()`, not `.default(null)`. With a default, `LocalSetLog` rows from before this spec did not fit the `SetLog` helpers. The client reads a missing value as `null`.
- The swap sheet skips every exercise of the session, also the current entry's exercise. The planned exercise is also skipped, as `rankSubstitutes` always skips it. Thus a swap back to the planned exercise goes through "Choose from catalog". AC11 is tested on `swappedEntry`.
- `ExerciseHeader` shows "Swap exercise" under the header card on mobile and on desktop. The header is a full-width link card, so a button on its right side would sit inside the link.
- The "Couldn't update the workout." toast is a plain `toast()`, as the sync failure toast in `useSyncRunner` is. It has no diamond icon.
- `SwapActions` has a `framed` prop. The catalog picker footer has its own divider and padding, so the actions render there with no frame.
- The AC10 test is in `src/server/sessions/__tests__/service.test.ts` ("swaps (spec 18)"), because the session fixtures are there. It calls the progress service.
- Two pull tests changed: the full download now counts every live system exercise, and the test "sends an exercise that a changed workout starts to reference" became "sends only changed system exercises in an incremental pull".
- `referencedExercises` and `newlyReferencedExercises` in `pull-queries.ts` had no other caller and are deleted.
- The e2e test for "Replace in workout" waits for the sync pull and the empty outbox before it closes the page. Without this, the user cleanup in `afterAll` met a deadlock with the server writes.
- The copy key "Show more" exists with "Показати ще", so the sheet uses the `swap` context (`Show more_swap`).
