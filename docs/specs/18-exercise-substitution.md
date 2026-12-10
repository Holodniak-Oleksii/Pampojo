# 18. Exercise substitution

## Goal

When equipment is busy or missing, the user gets a fitting replacement in seconds, offline too.

## User stories

- As a lifter, I want to swap Bench Press when the barbell is busy, so that I train the same muscles with what is free.
- As a lifter in a basement, I want swap suggestions with no signal, so that the gym day does not stop.
- As a lifter, I want to keep a swap in my workout, so that I do not swap the same exercise each time.
- As a lifter, I want history to show what I did instead of the plan, so that my records stay honest.

## Scope

### Ranking function

One pure function in `src/shared/substitution/`. The client uses it offline and online. The server uses it in `GET /api/v1/exercises/{id}/substitutes`. Spec 22 takes its top 10.

- **Input:** the planned exercise, the candidate exercises, the reason (optional), the excluded `GYM_EQUIPMENT` items, the gym equipment, and the ids to skip.
- **Gym equipment:** the saved gym profile. If the user has no saved gym, all 38 items count as available.
- **Candidates:** system exercises and the user's own exercises, of any tracking type. A candidate must meet one of these conditions:
  - it shares at least one primary muscle with the planned exercise;
  - it has the same movement pattern, and the pattern is not `isolation`.
- **Exclude:**
  - the planned exercise itself;
  - the exercises already in the session (the ids to skip);
  - deleted exercises;
  - each exercise for which `isAvailableInGym(requirements, gymEquipment − excluded)` is false.
- **Score.** The weights are named constants in the same module:

  | Signal | Points |
  | --- | --- |
  | Each shared primary muscle | +3 |
  | Same movement pattern | +4 (−6 when the reason is Discomfort) |
  | Same mechanic | +2 |
  | Same tracking type | +2 |
  | Difficulty differs by at most 1 | +1 |
  | Each shared secondary muscle | +1 |

- **Order:** score high to low, then `popularity` high to low, then the name in the UI locale.
- **Output:** at most 10 items. Each item has the exercise, the score, the shared primary muscles, and the `gymEquipment` of the exercise.

### Reasons and excluded equipment

- The reason chips are "Equipment busy", "No equipment" and "Discomfort". A reason is optional. Only one reason is on at a time. The app does not store the reason.
- The "Exclude equipment" chips show each distinct item of the planned exercise's `gymEquipment`, in `GYM_EQUIPMENT` order. All chips start off. An exercise with `[]` has no chips, and the row is hidden.
- "Equipment busy" and "No equipment" turn on the chips of items in the `free_weights`, `machines` and `cables` groups. Bench Press gets "Barbell", but not "Flat bench" or "Squat rack". The reason is that a bench or a rack is often still free.
- The user can turn any chip on or off after that. The list updates at once.
- "Discomfort" turns on no chips. It gives −6 points for the same movement pattern, so a different movement for the same muscles ranks first. For Bench Press, the top 3 are Chest Dip, Dumbbell Pullover and Cable Crossover.

### Swap in the session

- Each session exercise with no logged sets gets "Замінити вправу". The control is in the current exercise card and is an icon button in the row of the exercise list. An exercise with a logged set does not show it. The user can add an exercise from the catalog instead (spec 10).
- "Замінити вправу" opens the swap sheet. The sheet shows the reason chips, the "Exclude equipment" chips, and the first 3 suggestions.
- "Показати більше" shows the rest, up to 10 in total. With 3 suggestions or fewer, the button is hidden.
- Each suggestion shows the thumbnail, the name, the shared primary muscles, and the needed gym equipment (alternatives joined by "or", as on the details page of spec 08).
- A tap on a suggestion selects it. The sheet then shows two actions:
  - "Лише сьогодні" works offline and online;
  - "Замінити в тренуванні" needs the network. Offline it uses `OnlineOnly` (spec 17).
- **No suggestions:** the sheet shows "Немає підхожої заміни" and "Обрати з каталогу". This button opens the spec 09 picker in single-select mode. The chosen exercise then gets the same two actions.

### Replace today only

- A new session entry with a new `id` takes the place of the old entry, at the same position. It keeps `plannedSets`, rep targets, duration and distance targets, and notes. It gets the new `exerciseId` and the embedded exercise info. `targetWeightKg` becomes `null`. The new entry becomes the current exercise.
- The new `id` is necessary because the server does not let an entry change its exercise, and the set drafts of the old exercise must not stay.
- The entry records `substitutedFromExerciseId` and `substitutedFrom: { id, name }` of the planned exercise.
- Each set log of the entry records `exerciseId` = the new exercise and `substitutedFromExerciseId` = the planned exercise. The server copies `substitutedFromExerciseId` from the session entry. The set write does not send it.
- The prefill and "Минулого разу" use the new exercise, as for "Додати вправу" in spec 10. Online, the app fetches its last performance. Offline, it uses local completed sessions.
- The workout does not change. `workoutSnapshot` does not change.
- **Swap again:** the user can swap a swapped entry while it has no logged sets. `substitutedFromExerciseId` keeps the first planned exercise. If the user picks the planned exercise again, the entry clears `substitutedFromExerciseId` and `substitutedFrom`.
- The write goes through the session repository and the outbox, as other session edits do.

### Replace in workout

- It does everything that "Лише сьогодні" does. The set logs also record `substitutedFromExerciseId`, because the session plan had the planned exercise.
- It also updates the workout with the REST workout write (spec 09). The first workout exercise with the planned exercise gets the new exercise. Session entries do not point at workout exercises, and the user can reorder the session. Sets, reps, duration, distance and notes stay. The target weight becomes empty.
- If the workout write fails, the session swap stays, and the toast "Не вдалося оновити тренування." shows.
- If the workout no longer has this workout exercise, or the workout is deleted, the app does only the session swap and shows the same toast.

### Display of a swap

- A muted line "замість <planned name>" shows under the exercise name in these places:
  - the current exercise card and the exercise list of the session;
  - the session summary;
  - the session summary that history and the calendar day panel open (spec 12). Spec 12 has no other session details screen.
- The planned name comes from `substitutedFrom.name` of the entry. It does not need the planned exercise on the device.

### Progress and plan

- Progress, records, volume and "last time" count the performed exercise (`set_log.exerciseId`). The planned exercise gets nothing from this session.
- A session with a swap fulfils its plan occurrence as usual (specs 11 and 12).

### Offline catalog

- Dexie keeps the full system catalog, in both locales, with no images. The pull sends all system exercises.
- The local prune (spec 16) no longer deletes unused exercises. Pull tombstones still remove deleted exercises.
- Offline, the library search and the picker search cover the full catalog. Images of exercises that are not in the user's workouts or local sessions show the placeholder (spec 17).
- The "Пошук серед збережених" placeholder and the local count hint of spec 16 stay. The count now includes the full catalog.

## Out of scope

- AI re-ranking, reasons per suggestion and free-text reasons (22).
- A swap of an exercise that has logged sets.
- Storing the reason.
- A change of the gym profile from the swap sheet.
- Swaps in the workout builder outside a session.
- Image caching of the full catalog.

## UX

- **Swap sheet:** a bottom sheet on mobile (390px). On desktop (1440px), a dialog over the session screen. It uses the session dark tokens (spec 10).
- **Order in the sheet:** title, reason chips, the "Exclude equipment" row, suggestions, "Показати більше", then the two actions after a selection.
- **Chips:** toggle buttons with `aria-pressed`, at least 44px tall. Suggestions and actions are at least 48px tall.
- **Loading:** none. The function reads Dexie and returns at once.
- **Offline:** the sheet works the same. "Замінити в тренуванні" shows the spec 17 blocked style.
- **Empty:** see "No suggestions".

## Design

Canvas: <https://claude.ai/artifact/9LCaF9jJXfMr5T8SHeZFVP> (private), inside `docs/tech/VISUAL_LANGUAGE.md`. Every board uses the dark session tokens of spec 10, real catalog photos, uk copy, and suggestions from the ranking rules on the seed catalog.

| Board | Screen and state |
| --- | --- |
| D18.1 | Swap sheet: "Зайнято", "Штанга" excluded, one suggestion selected, both actions (390) |
| D18.2 | Swap sheet just opened: no reason, no exclusion, no selection (390) |
| D18.3 | All 10 suggestions, scrolled, actions fixed at the bottom (390) |
| D18.4 | "Дискомфорт": other movements first (390) |
| D18.5 | No fitting swap: Lat Pulldown, "Немає обладнання", a gym with cables only (390) |
| D18.6 | Offline: "Замінити в тренуванні" blocked, with the toast (390) |
| D18.7 | Session: "Замінити вправу" under the exercise header (390) |
| D18.8 | Exercise list sheet: the swap button per row, a swapped row (390) |
| D18.9 | Session after a swap: the "замість" line and the new "Минулого разу" (390) |
| D18.10 | The workout update failed: the toast (390) |
| D18.11 | Summary with a swapped exercise (390) |
| D18.12 | Catalog picker in single-select mode with the two actions (390) |
| D18.13 | Swap dialog on desktop (1440) |
| D18.14 | Desktop session after a swap (1440) |

### Swap sheet (D18.1–D18.6)

- **Frame:** a bottom sheet on `#2A2724` from 96px under the top edge, with the 8px top radius, a grabber and the floating shadow. A scrim `rgba(12,11,10,0.62)` covers the session.
- **Header:** "Замінити <name>" (20/800, wraps) and a 44px close button.
- **Reason chips:** one row with no label. Toggle buttons, 44px tall, 4px radius, 15/600.
  - Off: a 1px `#4A4541` outline.
  - On: a 1.5px `--accent` outline, a `#353130` fill, an accent check before the label and 15/700.
- **"Виключити обладнання":** a 14/600 secondary label over the chips. An off chip looks as an off reason chip. An on chip has the accent outline, a lucide `ban` icon in the accent and a line-through label.
- **Suggestions:** a list with 1px `#3A3633` dividers, rows at least 76px.
  - A row has a 48px thumbnail, the name (16/700), the shared primary muscles (14, secondary) and "Потрібно: …" (14, secondary).
  - The equipment line uses the details page format of spec 08 with full item names. A long line wraps.
  - The right side has the selection diamond of the spec 09 picker: a `#8C857D` outline, or a light `#F3F1EC` fill with a dark check when selected. A selected row has a `#353130` fill.
  - A missing photo shows the spec 17 placeholder.
- **"Показати більше":** a full-width ghost button with a chevron, in secondary text.
- **Before a choice:** the bottom shows the muted hint "Обери вправу, щоб замінити." (D18.2).
- **After a choice:** a footer fixed to the bottom, over a divider. "Лише сьогодні" is the light primary button (52px). "Замінити в тренуванні" is the outlined button under it. The list scrolls under the footer (D18.3).
- **Empty (D18.5):** under the chips, a 18/800 headline, one sentence and the outlined "Обрати з каталогу" with a search icon.
- **Offline (D18.6):** "Замінити в тренуванні" has the spec 17 blocked style: a 1.5px dashed `#8C857D` outline, secondary text, and `wifi-off` before the label. A tap shows the light toast "Потрібен інтернет" over the footer.

### Catalog picker (D18.12)

- The spec 09 picker in the dark session theme, in single-select mode. The title is "Обрати з каталогу" with a back button to the swap sheet.
- A row uses the single-select diamond of the swap sheet, not the pick number.
- After a choice, it shows the same footer with the two actions.

### Swap controls in the session (D18.7, D18.8)

- **Current exercise:** a 44px outlined button "Замінити вправу" with the lucide `arrow-left-right` icon, under the exercise header, aligned with the name. It is not shown after the first logged set.
- **Exercise list sheet:** rows with no logged sets get a 44px icon button with the same icon before "×". Its label is "Замінити <name>".

### Display of a swap (D18.8, D18.9, D18.11, D18.14)

- "замість <name>" is a 14px secondary line under the exercise name. In the current exercise card it sits between the name and "Минулого разу".
- The summary row and the exercise list row show the same line under the name.

### Workout update error (D18.10)

- The spec 10 sync toast: light `#F3F1EC`, a `--destructive` outline diamond, "Не вдалося оновити тренування." and a close button. The session keeps the swap.

### Desktop (D18.13, D18.14)

- The swap opens as a centered 560px dialog over the three columns, with a 6px radius. The content is the same as on mobile. The two actions sit in one row on the right of the footer, the primary last.
- In the session, "Замінити вправу" sits on the right of the exercise header. The exercise list column shows the swap icon button on each row with no logged sets.

### Differences between the boards and this text

- The boards shorten "Пряма або регульована лавка". The code uses full names, as written above.
- D18.4 shows the ranking with the −6 rule. Other boards show the default ranking.

## Data and API

`docs/tech/DATA_MODEL.md`, `docs/tech/API.md` and `docs/tech/OFFLINE.md` get updates with this spec.

- **`workout_session.exercises[]`:** two new optional fields, `substitutedFromExerciseId` (uuid) and `substitutedFrom: { id, name }`. The change is additive to the jsonb shape and needs no migration. The session schemas accept both fields.
- **`set_log.substitutedFromExerciseId`:** the column exists. The session write sets it.
- **`GET /api/v1/exercises/{id}/substitutes`:**
  - query: `reason` (`busy`, `missing`, `discomfort`, optional), `exclude` (`GYM_EQUIPMENT` keys, a repeated parameter as `muscle` of `GET /exercises`), `skip` (exercise ids, a repeated parameter, at most 30), `limit` (1–10, default 10);
  - returns `{ items: [{ exercise, score, matchedPrimaryMuscles, gymEquipment }] }`; `exercise` has the shape of a list item of `GET /api/v1/exercises`;
  - candidates are system exercises and the current user's own exercises; it uses the user's gym profile;
  - an unknown key or reason returns 400; an unknown or another user's exercise id returns 404.
- **Pull (spec 16):** the exercises step sends all system exercises, not only the working set. ADR 0005 has an amendment for this scope (2026-11-30).
- **Workout write:** the existing `PUT /api/v1/workouts/{id}`. No change to its contract.

## Copy

| Where | en | uk |
| --- | --- | --- |
| Swap control | Swap exercise | Замінити вправу |
| Sheet title | Swap <name> | Замінити <name> |
| Reason chips | Equipment busy / No equipment / Discomfort | Зайнято / Немає обладнання / Дискомфорт |
| Exclude row | Exclude equipment | Виключити обладнання |
| Muscles line | Muscles: <list> | М'язи: <list> |
| Equipment line | Needs: <list> / Nothing special | Потрібно: <list> / Нічого особливого |
| More | Show more | Показати більше |
| Actions | Today only / Replace in workout | Лише сьогодні / Замінити в тренуванні |
| Empty | No fitting swap / Choose from catalog | Немає підхожої заміни / Обрати з каталогу |
| Empty text | Your gym has no equipment for similar exercises. Remove an exclusion or choose an exercise yourself. | Твій зал не має обладнання для схожих вправ. Зніми виключення або обери вправу сам. |
| Hint before a choice | Choose an exercise to swap in. | Обери вправу, щоб замінити. |
| Swap button in the list | Swap <name> | Замінити <name> |
| Picker title | Choose from catalog | Обрати з каталогу |
| Swap line | instead of <name> | замість <name> |
| Workout write error | Couldn't update the workout. | Не вдалося оновити тренування. |

## Acceptance criteria

- [ ] AC1: For Bench Press with "Equipment busy", the "Barbell" chip is on, the top 3 are dumbbell or machine chest presses, and no suggestion needs a barbell.
- [ ] AC2: No suggestion needs gym equipment that the saved gym profile does not have. With no saved gym, all equipment counts as available.
- [ ] AC3: With the network off, the swap sheet shows suggestions from the full system catalog and own exercises in Dexie, and "Лише сьогодні" works.
- [ ] AC4: "Лише сьогодні" leaves the workout unchanged. Each new set log of the entry has `exerciseId` = the new exercise and `substitutedFromExerciseId` = the planned exercise.
- [ ] AC5: "Замінити в тренуванні" changes the first workout exercise with the planned exercise and keeps its sets, reps and notes, with no target weight. Offline the action is blocked with the spec 17 style.
- [ ] AC6: "Замінити вправу" is not shown for an exercise with a logged set. Suggestions never include an exercise that is already in the session.
- [ ] AC7: "Discomfort" turns on no chips. For Bench Press, no suggestion in the top 3 has the `horizontal_push` pattern.
- [ ] AC8: The sheet shows 3 suggestions. "Показати більше" shows up to 10. With no candidates, "Немає підхожої заміни" and "Обрати з каталогу" show, and the picker choice can replace the exercise.
- [ ] AC9: "замість <planned name>" shows in the current exercise card, the exercise list and the summary, also when history opens it.
- [ ] AC10: Progress and records count the performed exercise. The planned exercise gets no data from the session.
- [ ] AC11: A second swap keeps the first planned exercise in `substitutedFromExerciseId`. A swap back to the planned exercise clears it.
- [ ] AC12: `GET /api/v1/exercises/{id}/substitutes` returns the same order as the client function for the same input. It never returns another user's own exercise. An unknown key returns 400.
- [ ] AC13: After a sync, Dexie has every system exercise, and the prune keeps them.
- [ ] AC14: The ranking function has table-driven unit tests for at least 15 exercise and reason cases. The cases include an exercise with `[]`, an empty gym, and each reason.
- [ ] AC15: The swap sheet works at 390px and 1440px with no horizontal scroll.

## Depends on

08, 10, 16, 17.

## Open questions

None.
