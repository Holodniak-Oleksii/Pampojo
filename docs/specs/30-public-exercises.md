# 30. Public exercises

## Goal

A user can publish an own exercise, so that every other user can find it and use it like a catalog exercise. Users add to the catalog what it does not have. The author keeps control of the text and photos, but cannot break the workouts and history of other users.

## User stories

- As a user, I want to make my exercise public, so that other people can use it too.
- As a user, I want to find exercises that other people published, so that I do not create the same exercise again.
- As a user, I want to know who made a community exercise, so that I can tell two exercises with the same name apart.
- As a user, I want an exercise that I use to stay in my workouts and history, also when its author changes their mind.

## Scope

### Names

- A **public exercise** is an own exercise with the public flag on.
- A **community exercise** is a public exercise of another user. The current user sees it in the catalog.
- **In use** means that another user has the exercise in a non-deleted workout or in a session. The author's own workouts and sessions do not count.

### Publish

- The exercise form (spec 07) gets a "Public exercise" checkbox as its last field. It is off by default, on create and on duplicate.
- A hint under the checkbox tells the user what other people will see.
- When the user saves with the checkbox newly on, a confirmation dialog opens before the save. "Publish" saves. "Cancel" returns to the form with no save.
- The exercise is public at once after the save. There is no review.
- The text stays in one translation row, in the author's language. Every user sees it in that language, in every UI locale. This is the spec 07 rule.
- The 300 own exercises limit (spec 07) counts public exercises too.
- Names do not need to be unique among public exercises. A public exercise can have the same name as a system exercise or another public exercise.
- Publish, unpublish and edit are online-only actions (spec 17).

### Author edits

- The author can edit every field of a public exercise, except the tracking type.
- While the exercise is public, the form shows the tracking type as read-only with a hint. The API rejects a change with 422 `EXERCISE_TRACKING_LOCKED`.
- Every user sees the edits of the author, also in workouts and history that already use the exercise.

### Unpublish and delete

- If the exercise is not in use, the author can clear the checkbox or delete the exercise. Spec 07 rules apply.
- If the exercise is in use, the author cannot clear the checkbox and cannot delete the exercise:
  - the form shows the checkbox as disabled, with the hint "Other people use this exercise";
  - the details page shows "Delete" as disabled, with the same hint;
  - the API returns 409 `EXERCISE_IN_USE` for unpublish and for delete.
- The author does not see who uses the exercise or how many people use it.

### Community exercises for other users

Other users see a community exercise in these places:

- the catalog and the search (spec 06), with its muscle sections and filters;
- the exercise picker of the workout builder (spec 09) and "Choose from catalog" in a session (spec 18);
- the swap suggestions (spec 18), with the same ranking rules as a system exercise;
- the gym profile filter (spec 08), through its `gymEquipment`.

A community exercise has:

- a "Community" badge on cards and rows;
- an author line on the details page: the avatar emoji with its colour and the display name from the author's profile (spec 04). It always shows the current profile values;
- "Duplicate as my own", as on a system exercise (spec 07). The copy is private and has `sourceExerciseId` set to the community exercise;
- no Edit and no Delete. The API returns 403 `EXERCISE_READ_ONLY` for `PATCH` and `DELETE` by a user who is not the author.

### Catalog chips

- A "Community" chip comes after the "Mine" chip. It shows only community exercises, and it combines with the other filters (AND). In the URL it is `?community=1`.
- "Mine" and "Community" are exclusive. A tap on one clears the other.
- The author sees their own public exercises under "Mine", with the "Mine" badge and a "Public" badge.
- With "Community" on and no community exercises: an empty state.

### Exercise that is no longer public

- An exercise that is not public is not in the catalog, the search, the picker or the swap suggestions of other users.
- A user who has the exercise in a workout or a session still sees it there and on its details page. Its sets, records and progress stay.
- Offline conflict: a device can add a community exercise to a session offline while the author unpublishes it. The server accepts the session entry and its sets. The exercise is then in use. It stays private, and the author cannot delete it.

### Author account deleted

- Account deletion is not built yet (spec 04). This rule is for that spec.
- When the author's account is deleted, a public exercise stays. Its author line shows "Deleted user". No user can edit, unpublish or delete it.
- The exercise must not become a system exercise. A private exercise is deleted with the account, as now.

### Offline

- The device keeps every community exercise in Dexie, together with the system catalog (spec 18 decision). The catalog, the picker and the swap suggestions show community exercises offline.
- When an exercise stops being public, the next pull removes it from devices that do not use it. A device that uses it keeps it.
- Photos of community exercises follow the spec 17 rule: the device does not cache images.

## Out of scope

- Review or moderation before an exercise becomes public, and a "Report" action. A later spec owns this. Until then the lead removes abuse in the database by hand.
- Translation of a public exercise into the other language.
- A count or a list of the people who use an exercise.
- Likes, ratings or popularity of community exercises.
- An author profile page or a list of all exercises of one author.
- Account deletion itself (a later spec, see spec 04).

## UX

- **Form:** the checkbox is the last field, after "Common mistakes" and before the Save buttons, on mobile and on desktop.
- **Publish dialog:** title, text and two buttons, "Publish" and "Cancel", in the shared confirmation dialog.
- **Saving:** the spec 07 states apply. The saved toast for a newly public exercise is "Exercise published".
- **Locked tracking type:** a read-only control with the hint under it.
- **In use:** the disabled checkbox and the disabled "Delete" button use the spec 17 pattern for a disabled control with a hint.
- **Details page of a community exercise:** the author line is under the title. "Duplicate as my own" is the only action.
- **Community empty state:** a title and one line, no button.
- **Error:** if the server returns `EXERCISE_IN_USE` on save, the form shows the in-use hint under the checkbox and keeps the user's other changes.

## Design

No `/design` pass (lead's decision). The UI uses existing components and tokens:

- the checkbox is the shadcn `Checkbox` with a label and a muted hint;
- the publish dialog is the shared `ConfirmDialog`;
- the "Community" chip and the badges use the current "Mine" chip and badge styles;
- the author line uses `EmojiAvatar` at the small size;
- the community empty state uses `EmptyState`.

## Data and API

`docs/tech/DATA_MODEL.md`, `docs/tech/API.md` and `docs/tech/OFFLINE.md` get updates with this spec. The scratch plan gives the exact columns and the migration.

- **`exercise`** gets a public flag. A system exercise stays "no owner and not an orphan". An orphaned public exercise of a deleted account must not match the system rule. The `ownerId` foreign key must keep public exercises when the account is deleted.
- **Visibility rule.** A user can read an exercise if one of these is true:
  - it is a system exercise;
  - the user owns it;
  - it is public;
  - the user has it in a workout or a session.
- **Write rule.** Only the owner can change an exercise. Every other write is 403 or 404 as in spec 07.
- **References.** A workout exercise or a session entry can point at an exercise that the user can read. This replaces the "system or own" rule for these writes.
- **API:**
  - `PUT` and `PATCH /api/v1/exercises/{id}` accept the public flag.
  - `GET /api/v1/exercises` returns community exercises, with the author's display name and avatar. It accepts `community=1`.
  - `GET /api/v1/exercises/{id}` returns a community exercise, or a former one to a user who uses it.
  - The frame endpoints stay owner-only for writes. Reads return photo URLs that every user who can read the exercise can open.
- **Errors:**
  - 409 `EXERCISE_IN_USE` for unpublish or delete of an exercise in use;
  - 422 `EXERCISE_TRACKING_LOCKED` for a tracking type change on a public exercise;
  - 403 `EXERCISE_READ_ONLY` for a write to a community exercise.
- **Sync (spec 16):** the full download and the incremental pull send community exercises like system exercises. An exercise that stops being public gets a removal for devices that do not use it. `SYNC_DOWNLOAD_VERSION` goes up by one, so each device downloads the catalog again.

## Copy

| Where | en | uk |
| --- | --- | --- |
| Checkbox | Public exercise | Публічна вправа |
| Checkbox hint | Everyone can find and use it. They see the name, the text, the photos and your name. | Усі зможуть знайти її й користуватися нею. Вони побачать назву, текст, фото й твоє ім'я. |
| Publish dialog | Publish this exercise? / Everyone will see it in the catalog with your name and avatar. When someone uses it, you can't make it private or delete it. / Publish / Cancel | Опублікувати вправу? / Усі побачать її в каталозі з твоїм ім'ям і аватаром. Коли хтось почне нею користуватися, ти не зможеш зробити її приватною чи видалити. / Опублікувати / Скасувати |
| Published toast | Exercise published | Вправу опубліковано |
| Locked tracking hint | You can't change tracking for a public exercise. | Тип запису публічної вправи змінити не можна. |
| In-use hint | Other people use this exercise | Цією вправою користуються інші |
| Chip / badge | Community | Спільнота |
| Own public badge | Public | Публічна |
| Author line | By {{name}} | Автор: {{name}} |
| Deleted author | Deleted user | Видалений користувач |
| Community empty state | No community exercises yet / Exercises that other people publish will appear here. | Вправ спільноти ще немає / Тут з'являться вправи, які опублікують інші. |

## Acceptance criteria

- [ ] AC1: A user creates an exercise with "Public exercise" on and confirms the dialog. Another user finds it in the catalog, in the search and under "Community", with the "Community" badge.
- [ ] AC2: The author sees the exercise under "Mine" with the "Mine" and "Public" badges, and not under "Community".
- [ ] AC3: "Cancel" in the publish dialog saves nothing and keeps the form values.
- [ ] AC4: The details page of a community exercise shows the author's avatar and display name, and only "Duplicate as my own". After the author changes their display name, the new name shows.
- [ ] AC5: Another user adds the community exercise to a workout, starts a session and logs sets. The sets, records and progress work as for a system exercise.
- [ ] AC6: The author edits the name, muscles, text and photos. Other users see the changes in the catalog, in their workout and in their history.
- [ ] AC7: While the exercise is public, the form shows the tracking type as read-only, and a `PATCH` with a new tracking type returns 422 `EXERCISE_TRACKING_LOCKED`.
- [ ] AC8: `PATCH` and `DELETE` on a community exercise by another user return 403 `EXERCISE_READ_ONLY`.
- [ ] AC9: If the exercise is not in use, the author can clear the checkbox. After that, other users do not see it in the catalog, the search, the picker or the swap suggestions.
- [ ] AC10: If the exercise is in a workout or a session of another user:
  - the checkbox and "Delete" are disabled with "Other people use this exercise";
  - unpublish and delete through the API return 409 `EXERCISE_IN_USE`.
- [ ] AC11: The author's own workouts and sessions do not make the exercise in use.
- [ ] AC12: A user who uses an exercise that is no longer public still sees it in their workout, their history and on its details page.
- [ ] AC13: A session entry for a community exercise that the author unpublished while the device was offline syncs with no error. After the sync the author cannot delete the exercise.
- [ ] AC14: Offline, a community exercise shows in the catalog, the picker and the swap suggestions. A device that does not use an unpublished exercise removes it on the next pull.
- [ ] AC15: The swap suggestions (spec 18) and the gym profile filter (spec 08) treat a community exercise like a system exercise.
- [ ] AC16: "Duplicate as my own" on a community exercise creates a private copy with `sourceExerciseId` set and its own photos.
- [ ] AC17: A public exercise in Ukrainian shows its Ukrainian text in the English UI too.
- [ ] AC18: The form, the dialog, the chips and the details page work at 390px and 1440px with no horizontal scroll.

## Depends on

07, 08, 16, 17, 18.

## Open questions

None.
