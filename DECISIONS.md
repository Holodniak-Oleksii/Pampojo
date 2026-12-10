# Decisions log

Answers the lead has given. Agents read this before asking a question and append to it after one is answered.

Format: `## YYYY-MM-DD — short title`, then **Context**, **Decision**, **Why** in one line each. Newest at the bottom. Architecture-level decisions also get an ADR in `docs/adr/`.

## 2026-11-08 — Platform

**Context:** Must run on Android, iPhone and laptop, and work in a basement gym.
**Decision:** One PWA, mobile-first, offline-first. Capacitor wrapper only if store presence or native notifications become necessary.
**Why:** One codebase, no store review, offline works on both platforms. See ADR 0001.

## 2026-11-08 — Stack

**Context:** Lead is a React + TypeScript developer; free tiers only at the start.
**Decision:** Next.js (App Router) for UI and API, Supabase Postgres + Storage, Better Auth (email + Google), Drizzle, Zod, Dexie, Tailwind + shadcn/ui, Vercel.
**Why:** One language end to end, shared Zod schemas, own backend logic, no paid auth. See ADRs 0002–0004.

## 2026-11-08 — Domain model

**Context:** Self-trainers first, trainers later.
**Decision:** Exercise → Workout (a reusable set of exercises) → Plan (calendar with recurring rules) → Session (what actually happened). No trainer role in the MVP; anyone can share a workout.
**Why:** Matches how people train alone and keeps the trainer mode an add-on. See ADR 0007.

## 2026-11-08 — Sharing

**Decision:** Share by token link (expiry, revoke) or JSON file. Import creates a copy, custom exercises are copied with it, history and measurements are never shared.

## 2026-11-08 — Offline behaviour

**Decision:** Online/offline pill with pending-changes count. Offline allows viewing, running sessions, logging sets and measurements. Offline blocks creating/editing workouts and plans, AI, sharing, importing by link and account changes. Logout is blocked while the outbox is not empty. See `docs/tech/OFFLINE.md`.

## 2026-11-08 — Delivery order

**Decision:** Foundation and manual features first, then offline and sharing, AI last, trainer mode after that.

## 2026-11-08 — Workflow

**Decision:** Specs in `docs/specs`, skills `/drill`, `/scratch`, `/implement`, `/review`. No status headers in specs; history is tracked through git. Review covers code and UI through Playwright against the spec's acceptance criteria.

## 2026-11-08 — One database

**Context:** Spec 00; free Supabase tier, solo project before launch.
**Decision:** One Supabase project `Pampojo` for local, previews, CI tests and production. Tests run in rolled-back transactions and never truncate. Separate databases are revisited before public launch.
**Why:** Simplest setup to run and pay for; supersedes the earlier two-project plan from the same day.

## 2026-11-08 — Migrations and deploy order

**Context:** One shared database; Vercel auto-deploy would race with migrations (spec 00).
**Decision:** PR CI runs `db:migrate` before tests. On `main`, a workflow runs `db:migrate`, then `vercel deploy --prod`; Vercel's automatic production deploy is off, previews stay automatic. Migrations are additive only; drops and renames go in a later migration after the code stops using them.
**Why:** PR migrations reach the production database before merge, so they must not break running code; code never deploys ahead of its schema.

## 2026-11-08 — Postgres driver

**Context:** Drizzle client for Supabase on serverless (spec 00).
**Decision:** `postgres` (postgres.js) with `prepare: false` on the transaction pooler URL; migrations use the session pooler URL (the direct connection is IPv6-only on the free tier).
**Why:** Drizzle's recommended driver for Supabase; works with the transaction pooler.

## 2026-11-08 — Health endpoint failure

**Context:** Keepalive must notice a paused or unreachable database (spec 00).
**Decision:** `GET /api/v1/health` returns 503 `{ ok: false, db: false }` when `select 1` fails, with no error details.
**Why:** A failed status turns the scheduled job red and GitHub sends a notification.

## 2026-11-08 — Node version

**Context:** Spec 00 pins Node LTS.
**Decision:** Node 26 (current LTS and Vercel's default at `/scratch` time), pinned in `.nvmrc`, `engines` and `engine-strict`.
**Why:** Newest supported runtime without pinning to a version Vercel cannot run.

## 2026-11-08 — shadcn/ui primitives

**Context:** shadcn CLI v4 asks for a primitives library at `init` (spec 00).
**Decision:** Radix (`radix-nova` style, neutral base color).
**Why:** Classic shadcn base with the most examples and blocks, well-tested accessibility.

## 2026-11-08 — UI languages

**Context:** Spec 01; the roadmap had Ukrainian as "later".
**Decision:** English and Ukrainian from day one. Every spec's Copy gives `en` and `uk`; the agent proposes Ukrainian, the lead reviews it. `pnpm i18n:check` fails CI on a missing or empty `uk` key.
**Why:** The lead wants both languages at launch; adding them per spec is cheaper than a later pass.

## 2026-11-08 — Locale resolution

**Context:** Spec 01; routes, PWA caching and SEO depend on it.
**Decision:** No locale in URLs. The `lang` cookie wins; otherwise `Accept-Language` picks `uk` when preferred over English, else `en`. `LanguageSwitcher` writes the cookie.
**Why:** Same URLs for both languages keep routing and the service worker cache simple; landing SEO in one language is acceptable.

## 2026-11-08 — Font

**Context:** Plus Jakarta Sans on Google Fonts has no basic Cyrillic (spec 01).
**Decision:** Nunito for both languages, weights 400/600/800, subsets latin and cyrillic.
**Why:** One rounded, friendly font that renders Ukrainian; lead's choice.

## 2026-11-08 — Avatar palette

**Context:** Spec 01 builds `EmojiAvatar`; spec 04 stores the choice.
**Decision:** 24 emoji (animals, fruit, sport) with kebab-case ids and 8 warm pastel backgrounds `--avatar-1…8`; the list is in spec 01.
**Why:** A 6×4 grid fits a phone; ids keep stored values stable if an emoji changes.

## 2026-11-08 — Contrast scope

**Context:** Computed contrast: muted text on background 3.98:1, destructive text 3.5:1 (spec 01).
**Decision:** WCAG AA is required only for text on `--accent` and `--accent-soft` (charcoal on peach, 6.98:1). Other tokens stay as documented.
**Why:** Lead's choice to keep the documented palette.

## 2026-11-08 — Dev UI page

**Context:** `/dev/ui` must not ship to users, but Vercel previews are production builds (spec 01).
**Decision:** `/dev/ui` returns 404 only when `VERCEL_ENV === 'production'`; it works locally and on previews.
**Why:** Previews are where `/review` checks the components.

## 2026-11-08 — Status pill copy

**Context:** Spec 01 builds `StatusPill` (visual only).
**Decision:** `Online` / `Offline`, plus ` · {count} pending` (`· {count} в черзі`) when count > 0; screen readers get a full plural sentence.
**Why:** Short enough for the mobile top bar.

## 2026-11-08 — Locale routing under Cache Components

**Context:** Reading the `lang` cookie in the root layout makes every page dynamic and blocking in Next 16 with Cache Components (scratch 01).
**Decision:** `src/proxy.ts` resolves the locale and rewrites internally to a hidden `[lang]` root segment; all page routes live under `src/app/[lang]/`, the locale is read with `next/root-params`. URLs stay unprefixed.
**Why:** Keeps pages statically prerendered per locale, as Next.js documents for i18n.

## 2026-11-08 — Language switch reloads

**Context:** Changing the hidden `[lang]` root segment always forces a full page load (scratch 01).
**Decision:** `LanguageSwitcher` sets the cookie and reloads the same URL.
**Why:** Language changes are rare; a reload keeps server-rendered text and `<html lang>` consistent.

## 2026-11-08 — Landing visuals

**Context:** Spec 02; the wireframe has a phone photo with dumbbells and 3D clay icons.
**Decision:** Hero phone mockup and showcase charts are built in code (tokens, components, static SVG); features and steps use lucide icons on accent-soft tiles. No raster images.
**Why:** Crisp at any size, translatable, light for Lighthouse; 3D art can come later.

## 2026-11-08 — Signed-in redirect from the landing

**Context:** Spec 02 AC2 needs sessions (spec 03); a server check would make the landing dynamic.
**Decision:** Spec 03 redirects `/` → `/today` in `src/proxy.ts` based on the session cookie.
**Why:** Keeps the landing static and puts the behavior where sessions exist.

## 2026-11-08 — Landing footer

**Context:** Spec 02 footer columns; no legal texts or resources yet.
**Decision:** Columns Product (anchors) and Legal (`/privacy`, `/terms` placeholder pages "Coming soon."). No Resources column.
**Why:** No empty links; real legal pages replace the placeholders before launch.

## 2026-11-08 — Lighthouse in CI

**Context:** Spec 02 requires Lighthouse ≥ 90 on mobile.
**Decision:** `@lhci/cli` job in the PR workflow, mobile preset, 3 runs on `/`, median performance and accessibility ≥ 0.9 or the PR fails.
**Why:** Lead's choice: catch regressions automatically rather than at review.

## 2026-11-08 — Font changed to Manrope

**Context:** Nunito looked too soft; the lead asked for a sharper font with Cyrillic, preferably Plus Jakarta Sans.
**Decision:** Manrope 400/600/800 (latin + cyrillic) replaces Nunito everywhere, including the OG image. Plus Jakarta Sans still has no basic Cyrillic on Google Fonts (checked in Chromium).
**Why:** Closest geometric match to Jakarta with full Ukrainian support. Supersedes the "Font" entry above.

## 2026-11-08 — Wordmark

**Context:** Lead iterated on the wordmark: first a charcoal dumbbell inside the P, then a dark badge around the whole word (rejected as crooked).
**Decision:** The "P" is the app icon (charcoal rounded square, orange P, dumbbell cut-out); "ampojo" stays charcoal on the page. The icon's P aligns with the x-height and baseline, and the square ends at the descenders. Used in the header (mobile and desktop) and footer.
**Why:** Ties the wordmark to the app icon and reads cleanly on cream.

## 2026-11-08 — Account emails postponed

**Context:** Spec 03; sending email to real users needs a provider and an own domain the lead does not have yet.
**Decision:** Password reset, email verification and Google linking move to a new spec 27, planned in M4 before sharing (19). Spec 03 ships email + password and Google without them.
**Why:** Unblocks auth now; email delivery is set up once, with a domain.

## 2026-11-08 — No Google account linking (until 27)

**Context:** Without email verification, auto-linking Google to an existing password account allows account pre-hijacking.
**Decision:** No linking. Google sign-in with an email that has a password account fails with "registered with a password"; email sign-up with a Google account's email fails with "already exists".
**Why:** Safe by default; spec 27 enables linking for verified emails.

## 2026-11-08 — Post-auth landing before onboarding exists

**Context:** `/onboarding` and the onboarding flag arrive in spec 04, `/today` in 05.
**Decision:** Spec 03 adds a protected `/today` placeholder (signed-in email + Log out) and sends every successful auth there; spec 04 adds the onboarding redirect, spec 05 replaces the page.
**Why:** Everything in 03 is testable without pulling in 04.

## 2026-11-08 — Auth rate limiting

**Context:** Better Auth's default in-memory limiter is ineffective on serverless.
**Decision:** Database storage (`rate_limit` table); sign-in and sign-up 10 requests / 60 s per IP.
**Why:** No new service; works across Vercel instances.

## 2026-11-08 — Google sign-in on previews

**Context:** Google OAuth needs exact redirect URIs; every preview has a new domain.
**Decision:** Google sign-in only on localhost and production; previews hide the Google buttons.
**Why:** No per-preview OAuth setup; email + password covers preview testing.

## 2026-11-08 — Session lifetime

**Context:** Spec 03 AC requires staying signed in on the phone for at least 30 days.
**Decision:** Database sessions, 30-day sliding expiry refreshed at most daily; HTTP-only, `SameSite=Lax`, `Secure` in production.
**Why:** Meets the requirement with Better Auth defaults adjusted, decided during drill.

## 2026-11-09 — Auth form validation and layout

**Context:** After the spec 03 review, the lead looked at the sign-up form.
**Decision:** Field errors appear only after the first submit, then update as the user types (no on-blur errors). No "At least 8 characters" hint on sign-up. The password field's placeholder is `••••••••` on both pages (not translated). On desktop the auth page fits one screen without scrolling.
**Why:** Early errors and the duplicated hint made the form noisy; the lead's call.

## 2026-11-09 — Onboarding fields are required

**Context:** Spec 04; skippable fields would leave BMI and future norms without data.
**Decision:** Name, avatar, sex, birth date, height and weight are all required. Sex is `male` / `female`. A user without a `profile` row has not finished onboarding.
**Why:** The flow is three short steps; complete profiles keep later features simple.

## 2026-11-09 — Minimum age 16

**Context:** Spec 04 stores body data; the EU digital consent age is 13–16 by country.
**Decision:** Age must be 16–100. Under 16 is a field error; the account is not blocked.
**Why:** Safe for every EU country without parental consent.

## 2026-11-09 — Birth date instead of birth year

**Context:** Spec 04; the data model had `birthYear`.
**Decision:** Onboarding asks for the date of birth (three numeric fields DD / MM / YYYY in both languages); `profile.birthDate date` replaces `birthYear`. Age is computed in full years on today's date.
**Why:** Lead wants the profile to show the exact current age.

## 2026-11-09 — Onboarding draft and finish

**Context:** Spec 04 AC2 needs values to survive a reload mid-onboarding.
**Decision:** The draft lives in `localStorage` per user, cleared on finish and log out. Finish is one idempotent `PUT /api/v1/me/profile` that creates the profile and first weight and sets `onboardingCompletedAt`; a repeat changes nothing. Edits use `PATCH` with only changed fields; `GET` / `PATCH` return 404 `PROFILE_NOT_FOUND` before onboarding.
**Why:** No half-filled profiles in the database; one request to make safe.

## 2026-11-09 — Onboarding avatar and name

**Context:** Spec 04 step 1.
**Decision:** A random emoji and color are pre-selected and can be changed. Name 1–40 characters, trimmed, prefilled only for Google sign-ups; saving it also updates `user.name`.
**Why:** Lead's choice for the avatar; the email local part looks odd as a name.

## 2026-11-09 — Weight edits in the profile

**Context:** Spec 04 Edit profile; weight lives in `body_measurement`.
**Decision:** Changing the weight writes today's weight measurement (profile time zone): update it if one exists today, else insert. Older ones stay as history.
**Why:** Keeps a history for spec 14 without duplicate rows per day.

## 2026-11-09 — Units and precision

**Context:** Spec 04 metric/imperial input.
**Decision:** The step 3 toggle sets `profile.unitSystem`; the same toggle is in Edit profile. Height in whole cm or ft + in, weight with one decimal; stored in cm and kg rounded to 0.1.
**Why:** Enough precision for a weight trend; no separate Settings block yet.

## 2026-11-09 — Language is not stored

**Context:** `DATA_MODEL.md` had `profile.locale`, while the language lives in the `lang` cookie.
**Decision:** No language column. The cookie stays the only source.
**Why:** Lead: the language is a client-side preference only.

## 2026-11-09 — Log out and profile entry before the app shell

**Context:** Spec 04 ships `/profile` before spec 05 adds navigation.
**Decision:** The `/today` placeholder links to `/profile` instead of showing Log out. The onboarding header has a small Log out button.
**Why:** Profile is reachable, and a user in the wrong account is not stuck in onboarding.

## 2026-11-09 — TanStack Query arrives with spec 04

**Context:** Scratch 04; ADR 0006 and `state-and-data.md` prescribe TanStack Query and `src/api/http.ts`, neither existed yet.
**Decision:** Spec 04 adds `@tanstack/react-query`, `src/api/http.ts`, `src/api/query-client.ts` and the provider; `/profile` uses `useProfileQuery` with server-loaded initial data.
**Why:** Follows the guide from the first screen with server data; specs 05 and 06 build on it.

## 2026-11-10 — No query pipelining on the transaction pooler

**Context:** Review of spec 04; with about 6+ parallel requests, postgres.js pipelined queries onto busy connections and the Supabase transaction pooler stalled them forever (backends stuck in `ClientRead`).
**Decision:** The app's Drizzle client sets `max_pipeline: 1` (one query in flight per connection), keeping `prepare: false` and `max: 5`.
**Why:** Fixes the hang without a new pooler or a bigger pool; a full queue now waits instead of stalling. Approved by the lead.

## 2026-11-10 — Reaching Today from the navigation

**Context:** Spec 05; the bottom bar has Calendar, Library, Start, Progress, Profile and no Today, yet Today is the post-auth home.
**Decision:** The bottom bar stays as in `SCREENS.md`. On mobile the app icon in the top bar links to `/today`; on desktop the sidebar wordmark links there and Today is also a sidebar item.
**Why:** Keeps five slots with a central Start; Today stays one tap away.

## 2026-11-10 — Icon-only bottom bar

**Context:** Spec 05 bottom bar labels.
**Decision:** Mobile bottom bar shows icons only; names are accessible names. The desktop sidebar shows icons with labels.
**Why:** Lead's choice: cleaner bar, Ukrainian labels would not fit.

## 2026-11-10 — Library routes in the shell

**Context:** Spec 05 placeholder Library; `SCREENS.md` has `/library/workouts` and `/library/exercises`.
**Decision:** `/library` redirects to `/library/workouts`. Both sub-routes exist from spec 05 with link tabs Workouts / Exercises and empty states; specs 06 and 09 fill them.
**Why:** Routes and tabs are fixed once; later specs only replace content.

## 2026-11-10 — Time-of-day greeting

**Context:** Spec 05 Today greeting.
**Decision:** "Good morning / afternoon / evening, {name}" by the device clock (05–11, 12–17, 18–04), computed on the client after hydration.
**Why:** Friendlier than a static "Hi"; the device clock avoids server time zone mismatches.

## 2026-11-10 — Top bar and page titles

**Context:** Spec 05 top bar vs the pages' own `PageHeader`.
**Decision:** A small top bar (title + `StatusPill`) on every `(app)` screen; pages keep their large `h1` in the content.
**Why:** Lead's choice.

## 2026-11-10 — Language switch for signed-in users

**Context:** The `LanguageSwitcher` lives only on the landing, which signed-in users never see.
**Decision:** Spec 05 adds a Language row with the existing switcher to `/profile`. Still cookie only.
**Why:** Signed-in users could not change the language at all.

## 2026-11-10 — Choose workout sheet

**Context:** Spec 05 Start button before specs 09–11 exist.
**Decision:** Bottom sheet on mobile, right side sheet on desktop (like Edit profile). It shows only the empty state; "Create workout" closes it and goes to `/library/workouts`.
**Why:** One sheet pattern across the app; later specs add the list and the resume / planned branches.

## 2026-11-10 — Shell loading state

**Context:** Scratch 05; the `(app)` gate renders `null` while it checks the session and onboarding (noted in the spec 04 review).
**Decision:** The shell stays inside the gate, as spec 05 says. The gate's `Suspense` fallback becomes a static shell skeleton with the same geometry; navigation shows only for a verified user.
**Why:** Lead's choice over rendering the navigation before the gate.

## 2026-11-10 — Narrow pages align with the top bar

**Context:** Spec 05 review: on desktop the top-bar title sat about 150px left of the `h1` on the 600px `/today` and `/profile`.
**Decision:** Narrow pages keep 600px and sit at the left edge of the 960px content column instead of being centered.
**Why:** The lead asked to fix the offset; the spec still allows pages narrower than 960px.

## 2026-11-10 — Exercise dataset

**Context:** Spec 06 seed source.
**Decision:** free-exercise-db (Unlicense), about 200 gym strength exercises with both frames. The agent writes the missing fields (description, mistakes, aliases, pattern, laterality, popularity); image origin is checked before seeding.
**Why:** Public domain with images and no attribution; wger is CC-BY-SA with per-image licenses.

## 2026-11-10 — Catalog content in two languages

**Context:** Spec 06; the UI is `en` + `uk` from day one.
**Decision:** All exercise text is in both languages, in a new `exercise_translation` table keyed by `(exerciseId, locale)`. Search covers both languages. Own exercises have one row shown in every locale.
**Why:** A Ukrainian UI with English instructions would be half-translated; a table adds languages without schema changes.

## 2026-11-10 — Muscle taxonomy

**Context:** Spec 06 chips and sections; specs 18 and 25 need fine-grained muscles.
**Decision:** The 17 free-exercise-db muscles are stored and shown as they are, in a fixed top-to-bottom order.
**Why:** Lead's choice; one list for storage and UI.

## 2026-11-10 — Catalog filters

**Context:** Spec 06 AC3.
**Decision:** Muscle chips and equipment are multi-select. Muscles match primary muscles only; OR inside a filter, AND between filters and search. Filters live in the URL.
**Why:** "Chest + triceps" is a common query; secondary muscles would flood results.

## 2026-11-10 — Catalog order

**Context:** Spec 06 list order.
**Decision:** Without search: sections by first primary muscle, popularity inside (new `exercise.popularity`). With search: flat, by relevance. Infinite scroll by 30 with a "Show more" fallback.
**Why:** Lead's choice; browsing by body part, staples first.

## 2026-11-10 — Exercise frames

**Context:** Spec 06 details; the dataset has start and end photos.
**Decision:** Details alternate the two frames every second; reduced motion keeps the start frame and a tap switches. The list shows the first frame.
**Why:** Lead's choice; reads as movement without video.

## 2026-11-10 — Profile-not-found log noise

**Context:** CI logs showed `PROFILE_NOT_FOUND` server errors: the page renders in parallel with the redirecting `(app)` gate.
**Decision:** Fixed in spec 06: `/today` and `/profile` redirect to `/onboarding` when the profile is missing.
**Why:** Keeps server error logs meaningful.

## 2026-11-10 — Exercise media pipeline

**Context:** Scratch 06; free-exercise-db frames are JPG, the catalog needs WebP in two sizes.
**Decision:** Media lives in the public Storage bucket `exercise-media`, never in git. `pnpm db:seed:media` downloads the originals from a pinned free-exercise-db commit, converts them with `sharp` (new devDependency) and uploads through the Storage REST API with `fetch`.
**Why:** No binaries in the repo and no Supabase SDK; sharp runs only in the script.

## 2026-11-10 — Storage env

**Context:** Scratch 06 media URLs and uploads.
**Decision:** `SUPABASE_URL` (not secret; Vercel, CI, `.env.local`) builds public media URLs on the server; without it images fall back to the placeholder. `SUPABASE_SERVICE_ROLE_KEY` is only in the lead's `.env.local` for the media script.
**Why:** The service key never reaches the app or Vercel.

## 2026-11-10 — Search normalization in code

**Context:** Scratch 06 AC2, case- and diacritic-insensitive search.
**Decision:** `normalizeSearch()` (lowercase, NFD, marks stripped) for the query and for stored `exercise_translation.searchName` / `searchAliases`. No Postgres extension.
**Why:** The same function will serve custom exercises (07) and offline search in Dexie (16).

## 2026-11-10 — Catalog seed in CI

**Context:** One shared database; e2e needs the catalog.
**Decision:** `pnpm db:seed` (rows only) runs after `pnpm db:migrate` in `ci.yml` and `main.yml`. Media is uploaded by the lead by hand.
**Why:** Idempotent, so the catalog always matches the repo.

## 2026-11-10 — Catalog photos with unclear rights

**Context:** Implement 06, step 2: free-exercise-db data is Unlicense, but its photos come from wrkout/exercises.json, whose author says they were scraped and he does not own the copyright (part traced to bodybuilding.com).
**Decision:** Use the photos anyway, as planned. Exercise text is our own; only metadata comes from the dataset. The risk is recorded in `src/server/db/seed/README.md`.
**Why:** Lead's choice after the risk was raised; revisit before public launch.

## 2026-11-10 — Content column next to the sidebar

**Context:** Spec 06 review; at 1440px the centered 960px column left a wide gap after the sidebar.
**Decision:** From `lg` the content column (and the top bar) starts right after the sidebar with a 32px gutter and fills the rest of the screen, with no max width. The catalog grid has 3 columns from `xl` and 4 from `2xl`. Below `lg` nothing changes. Supersedes "centered, max 960px" in spec 05.
**Why:** Lead's choice: less empty space, room for three catalog cards per row.

## 2026-11-10 — Softer catalog cards

**Context:** Spec 06 review; 32px card radius and the 24px-based `rounded-2xl` turned rows into pills and thumbnails into circles.
**Decision:** Catalog cards, the details page, `EmptyState`, Profile rows and the Today skeleton use 20px; thumbnails 12px; fixed values. On mobile each muscle section is one card with dividers instead of separate pills.
**Why:** Lead did not like the rounding.

## 2026-11-10 — Today and Profile use the full column

**Context:** After the column moved next to the sidebar, the 600px Today and Profile pages left the right half of wide screens empty.
**Decision:** Today and Profile fill the content column (up to 1120px). From `lg` the Profile rows sit in two columns and the action buttons stay within 600px. Supersedes "Narrow pages align with the top bar".
**Why:** Lead's choice; the later Today widgets (specs 11–12) will need the width anyway.

## 2026-11-10 — Taller mobile bottom bar

**Context:** The Start button almost touched the edges of the 64px bar.
**Decision:** The bar is 76px tall with at least 8px bottom padding (more with the safe-area inset); content bottom padding grows to 6.5rem.
**Why:** Lead asked for more vertical space.

## 2026-11-10 — Catalog cards animate on hover

**Context:** Spec 06 review; the lead wanted the details page frame animation on catalog cards too.
**Decision:** Hover or keyboard focus on a card alternates its frames every second; leaving resets to the start frame; reduced motion disables it. List items in `GET /api/v1/exercises` gain an additive `frames` array (same shape as details).
**Why:** Lead's request; an additive field does not break clients.

## 2026-11-11 — Deleting own exercises

**Context:** Spec 07 open question; workouts (09) and sessions (10) will reference own exercises.
**Decision:** Delete asks for confirmation, listing the workouts and history sessions that use the exercise with links; after confirming it is removed everywhere, including history. The exercise row is soft deleted for sync; 09 and 10 add the lists and the removal.
**Why:** Lead's choice: a deleted exercise should not linger anywhere.

## 2026-11-11 — Own exercise photos

**Context:** Spec 07 photo upload; catalog exercises have 2 animated frames.
**Decision:** Up to 4 frames (2 slots by default), reorderable, cycling in order every second; JPEG/PNG/WebP, original at most 5 MB; the browser scales to 1600px before upload; the server stores WebP 160/800px in the private bucket `exercise-user-media` and returns 1-hour signed URLs.
**Why:** Lead's choice; the browser step keeps requests under Vercel's 4.5 MB body limit.

## 2026-11-11 — Server Storage key

**Context:** Spec 07 uploads run on the server; "Storage env" kept the secret key local only.
**Decision:** A dedicated Supabase secret key (`SUPABASE_SERVICE_ROLE_KEY`) is set as a secret in Vercel (Production, Preview) and GitHub Actions, read only under `src/server`. Supersedes the "never in Vercel" part of "Storage env".
**Why:** The server must write user photos; a separate key can be revoked on its own.

## 2026-11-11 — Own exercises in the catalog

**Context:** Spec 07 catalog integration.
**Decision:** Own exercises sort together with system ones (no popularity, so after them in a section) with a "Mine" badge; a "Mine" chip first in the row filters to own ones (`?mine=1`, AND with other filters).
**Why:** Lead's choice.

## 2026-11-11 — Own exercise rules

**Context:** Spec 07 limits and form.
**Decision:** The form is a full page (`/library/exercises/new`, `/[id]/edit`). Names are unique per user ignoring case and diacritics (409); at most 300 own exercises; text is kept in one language; system exercises are read-only (403); offline, all changes are disabled with "Needs internet".
**Why:** Lead confirmed the proposed defaults.

## 2026-11-11 — sharp at runtime

**Context:** Scratch 07; the server converts user photos during the upload request.
**Decision:** `sharp` moves from devDependencies to dependencies.
**Why:** Same library as the seed; Vercel's Node runtime needs it installed.

## 2026-11-11 — Discard-changes prompt

**Context:** Scratch 07 AC13; the App Router cannot intercept browser Back or shell navigation.
**Decision:** The "Discard changes?" dialog appears on the form's Cancel button and its back link; reload or tab close uses the browser's `beforeunload` prompt. Browser Back and shell navigation leave without asking.
**Why:** Lead's choice; no shell changes.

## 2026-11-11 — Exercise form polish

**Context:** Spec 07 review; the lead walked the form.
**Decision:** Steps and photo frames reorder by dragging a six-dot handle (press and hold ~200ms; arrow keys on a focused handle); no up/down buttons. Common mistakes are one text field, one mistake per line (stored as the same list, up to 5). A new frame is inserted between the start and the end slot. Selects use an inset chevron; confirm dialogs stack or share the width so long labels fit.
**Why:** Lead's feedback; no new dependency, the drag hook is our own.

## 2026-11-12 — Granular gym equipment

**Context:** Spec 08; exercises had only 9 coarse `EQUIPMENT` values, with no benches, racks or individual machines.
**Decision:** A separate `GYM_EQUIPMENT` list of 38 items in 5 groups (free weights, benches and racks, machines, cables, other). There is no cardio group, and bodyweight is always available. The coarse `equipment` stays for the catalog filter and badges. The agent tags all seed exercises and the lead reviews the tags.
**Why:** Lead's choice: precise enough for substitution and AI generation, not just home vs commercial gym.

## 2026-11-12 — Exercise gym requirements

**Context:** Spec 08; some exercises take either of two items (Goblet Squat: dumbbells or kettlebells).
**Decision:** `exercise.gymEquipment jsonb string[][]`: every group must be met, any item inside a group counts. `[]` means always available. One shared function, `isAvailableInGym`.
**Why:** A plain AND list would hide exercises from gyms that have only the alternative.

## 2026-11-12 — Gym page saving

**Context:** Spec 08 `/profile/gym`.
**Decision:** The first visit has every item on and a "Save my gym" button. After that every toggle autosaves: a debounced PUT of the whole list, reverted with a toast on failure. An empty selection is allowed. Each group has one lucide icon on its header; chips are text only.
**Why:** Lead's choice of autosave and preselection. The one-time button lets a full-gym user save without toggling.

## 2026-11-12 — Gym filter and nudge

**Context:** Spec 08 catalog filter and the "Set up your gym" card.
**Decision:** The "Available in my gym" chip comes after "Mine" (`?gym=1`, AND). It is off by default and hidden until the gym is saved. The nudge card on Today and Profile cannot be dismissed and disappears after the first save.
**Why:** Lead's choice; a filter that is on by default would hide exercises without explanation.

## 2026-11-12 — Gym equipment for own exercises

**Context:** Spec 08; the gym filter needs requirements for own exercises too.
**Decision:** The spec 07 form gets an optional "Gym equipment needed" chip picker, where ticked items are all required. Empty, including older own exercises, means always available. Duplicate keeps the system alternatives.
**Why:** Lead's choice; deriving requirements from the coarse `machine` value is impossible.

## 2026-11-13 — Visual language refresh

**Context:** The spec 01 look (cream, peach, soft pill cards, icon bubbles) read as generated. Directions were compared on a Design canvas.
**Decision:**
- Character comes from content and hierarchy, with the diamond as the brand sign.
- "Warm stone" palette, sharp corners (cards 6px, controls 4px), lists instead of stacked cards.
- A hexagonal bottom nav with a cut-out Play diamond.
- Manrope stays. No display numerals.
- Full rules and tokens are in `docs/tech/VISUAL_LANGUAGE.md`; it supersedes the spec 01 palette and shape rules.
**Why:** The lead rejected "Training floor" (bright accent, big condensed numbers) and picked the warm, sharp variant, the "Warm stone" palette and Manrope from side-by-side mockups.

## 2026-11-13 — Muscle family colours

**Context:** Visual refresh D3; statuses and muscles were all shades of peach.
**Decision:** 17 muscle groups fold into 6 families, each with a muted colour. The colour always sits next to its label: in filter chips, section headings and charts, never in exercise rows. Day and set statuses differ by diamond shape (fill or outline).
**Why:** The lead chose muted muscle colours over shape-only.

## 2026-11-13 — Custom icons and motion

**Context:** Visual refresh D8 and D11.
**Decision:**
- Lucide plus five custom diamond icons: workout, set done, record, rest, my gym. No icons on tinted circles.
- Motion only answers an action: press 120ms, sheet 240ms, and one signature "click" when a set is done. Everything is off under reduced motion.
**Why:** The lead approved the icon set and the motion demo.

## 2026-11-13 — Offline presentation and dark session

**Context:** Visual refresh D10 and D15.
**Decision:**
- Offline shows a dark status pill with a pending count. It opens a sync sheet, and a quiet strip explains that training works.
- The active session screen (spec 10) follows the system dark theme; the rest of the app stays light.
**Why:** Offline is the product's core promise and must be visible without alarming. Gyms are often dark.

## 2026-11-13 — Copy rules

**Context:** Visual refresh D14.
**Decision:**
- Ukrainian uses «підходи» for sets.
- No bullet or middle-dot separators in meta lines.
- The landing CTA is «Записуй наступне тренування тут»; the footer and OG tagline is «Журнал тренувань, який працює без мережі».
- The details "Gym equipment" row lists one requirement per line; this changes spec 08.
- Draft strings from the mockups are confirmed in the specs that own their screens.
**Why:** The lead's choices; template slogans and separators read as generated.

## 2026-11-13 — Design step in the workflow

**Context:** The lead wants every feature's screens designed before planning.
**Decision:** The new step 2 is `/design <spec>`, between `/drill` and `/scratch`.
- It uses the `frontend-design` skill inside `VISUAL_LANGUAGE.md` and mocks up every screen and state on a Design canvas at 390 and 1440.
- It writes a `## Design` section into the spec.
- `/scratch` refuses a spec with UI and no Design section, and `/review` compares the UI against the design.
**Why:** The lead's request; it catches a generated-looking UI before code exists.

## 2026-11-13 — Visual refresh delivery and brand colour

**Context:** Open questions from the visual language document.
**Decision:**
- Spec `28-visual-refresh` ships the refresh. It is numbered 28 because 09–27 are taken, and it sits after 08 in the roadmap.
- The logo moves to the new accent `#EC8447` and charcoal `#24221F`.
- Day statuses: done late is an accent outline diamond, missed is a destructive outline diamond.
**Why:** Lead's answers; one palette for the logo and the UI.

## 2026-11-13 — Document title separator

**Context:** Spec 28 removes "·" from UI strings; every browser tab title is "Page · Pampojo".
**Decision:** Document titles use "Page | Pampojo" in every locale; the catalog test allows no "·" or "•" anywhere.
**Why:** Lead's choice.

## 2026-11-14 — One visible title per screen

**Context:** Spec 28 review; the top bar section label and the page heading repeated the same word ("Прогрес" twice).
**Decision:**
- On phones the top bar shows the section label, and section-root pages (Calendar, Progress, Library, Profile) keep their `h1` for screen readers only.
- On desktop the top bar label is hidden, since the sidebar shows the section, and the `h1` is visible.
- Sub-pages (My gym, exercise details) keep their own visible `h1`.
- This changes the spec 05 rule that the breakpoint switches only the navigation.
**Why:** Lead's feedback: duplicated titles add nothing.

## 2026-11-14 — Accent confirmed as #EC8447

**Context:** Spec 28 review. The menu board ("Ж. Гострий") was drawn with the older `#F59A62`.
**Decision:** `--accent` and the logo orange stay `#EC8447`, with the full "Warm stone" palette (`#ECE9E4`, `#F8F7F4`, `#24221F`, `#5C5751`). The board's colour is not the reference.
**Why:** Lead's choice.

## 2026-11-14 — Empty states show steps, not placeholders

**Context:** Spec 28 review; the Today "ghost" rows read as a loading skeleton, and the full-width button on desktop looked oversized.
**Decision:**
- The Today empty state lists three numbered steps with diamond markers, then "Create your first workout" and a quiet "Browse exercises" link.
- Buttons fill the width only below `sm`.
- `GhostList` is removed. This replaces the D9 ghost rule.
**Why:** Lead's feedback and choice.

## 2026-11-14 — My gym save button is not sticky

**Context:** Spec 28 review; the sticky "Save my gym" bar from spec 08 floated over the equipment list above the bottom nav.
**Decision:** The button sits at the end of the page on every width.
**Why:** Lead's call: a fixed button adds nothing here.

## 2026-11-14 — Mobile catalog filters in a sheet

**Context:** Spec 28 review; on phones the scrolling chip row, the equipment menu and the "Create exercise" button stacked above the list.
**Decision:**
- Below `lg`, a filter icon button next to the search, the same size and surface, shows the active count. It opens a bottom sheet with "Mine", "Available in my gym", the muscle chips and the equipment list. Taps apply at once; "Reset" clears the filters but keeps the search; "Show exercises" closes the sheet.
- "Create exercise" becomes an accent "+" icon button opposite the Library tabs on the Exercises tab.
- Desktop keeps the side column.
- This changes the spec 06–08 mobile layout.
**Why:** Lead's request.

## 2026-11-14 — No dark variants in shared primitives

**Context:** shadcn primitives (input, checkbox, tabs, field, dropdown) had `dark:` classes, so with a dark OS theme the search input turned grey in a light-only app.
**Decision:** Remove the `dark:` classes. The session screen's dark theme (spec 10) will get its own tokens.
**Why:** The app is light; the system dark theme must not leak into single controls.

## 2026-11-14 — Workout targets are optional

**Context:** Spec 09 open questions on default targets and weight.
**Decision:**
- Every target is optional, and an exercise may have only a note.
- On add, the defaults follow the tracking type: `weight_reps` 3 × 8–12 with 90 s rest, `reps` 3 × 10–15 with 60 s, `time` 3 × 30 s with 60 s, `distance` 1 set with 60 s.
- Weight is an optional absolute number, never prefilled. "Same as last time" is not a mode; the session shows history (spec 10).
- `targetSets` and `restSec` become nullable, and `targetDistanceM` is added.
**Why:** Lead's choice: exercises are counted in reps, time or distance, and not every one needs a target.

## 2026-11-14 — Workout builder rules

**Context:** Spec 09 drill.
**Decision:**
- Create is a client draft (new UUID) until Save, and Save is one `PUT` of the whole workout. The last save wins, with no conflict check. `PATCH` is dropped from the API.
- Limits: name 1–80 (not unique), description 500, note 300, 1–30 exercises (repeats allowed), 200 workouts.
- Drag and drop uses `@dnd-kit/core` and `@dnd-kit/sortable`.
- On mobile, targets edit in an expanding row, and the picker is a full-screen multi-select sheet.
- Duplicate makes "<name> (копія)" and opens it. Delete is soft, with a confirmation.
- The list shows the name, the exercise count and up to 3 primary muscles, newest first, with no search.
- A workout emptied by an own exercise deletion stays with "0 вправ".
- Today with workouts but no plan marks the first two steps done and links to "Твої тренування".
**Why:** Lead's answers in the spec 09 drill.

## 2026-11-14 — No estimated workout duration

**Context:** Spec 09 asked for Σ (sets × (work + rest)).
**Decision:** No duration estimate in specs 09–12. The session timer (10) measures real time, and progress (13) may report it.
**Why:** Lead's call: an estimate adds nothing next to the measured time.

## 2026-11-14 — Workout editor design

**Context:** `/design 09` on the canvas `Bjxi1PbaFZvPq1eeUGfjEp`.
**Decision:**
- Tapping an exercise row opens a sheet with its targets (bottom on mobile, side on desktop), not an expanding row.
- Rows have no chevron and no move buttons; reordering is by drag only, with `@dnd-kit` keyboard dragging for accessibility.
- The name field is a standard input.
- The mobile Workouts tab gets the accent "+" opposite the tabs, like the Exercises tab.
- Picker picks are numbered dark diamonds.
- The drop position is an accent line with a diamond.
- The new copy is as on the canvas.
This supersedes the expanding row in "Workout builder rules".
**Why:** Lead's feedback on the mockups.

## 2026-11-14 — No rest target in workouts

**Context:** `/design 09`; the lead saw no use for a per-exercise rest field.
**Decision:** `workout_exercise.restSec` is removed, and the editor has no rest field. Spec 10 decides how the rest timer gets its length. This supersedes the rest defaults and the nullable `restSec` in "Workout targets are optional".
**Why:** Lead's call.

## 2026-11-14 — Workout builder plan choices

**Context:** `/scratch 09`.
**Decision:**
- `GET /api/v1/exercises` list items gain `trackingType` and `laterality`, an additive change, so the editor can prefill targets.
- The own exercise delete dialog finds the workouts that use it from `GET /api/v1/workouts` items, which carry `exerciseIds`. There is no usage endpoint.
- After a successful save, the editor goes to `/library/workouts` with the toast "Тренування збережено".
- The workout limit error is `WORKOUT_LIMIT_REACHED` 422, matching `EXERCISE_LIMIT_REACHED`.
**Why:** Lead's answers. The error code follows the existing convention.

## 2026-11-15 — Sessions are local first from spec 10

**Context:** `/drill 10`; ADR 0005 had sessions call the API directly until spec 16.
**Decision:** Sessions and set logs live in a per-user Dexie database with an outbox from spec 10. The outbox replays the idempotent REST `PUT`/`PATCH`/`DELETE` calls in order under a Web Lock; `/sync/push`, pull and other entities stay in 16. Starting offline works only from the TanStack Query cache until 16. ADR 0005 gets an amendment.
**Why:** Lead's choice: a session in a basement gym must not lose sets, even before spec 16.

## 2026-11-15 — Log out clears local session data

**Context:** `/drill 10`; sessions now stay in the browser, and a phone can be shared.
**Decision:** Log out sends the outbox first, warns if entries remain ("Вийти" / "Скасувати"), then deletes the local database. Spec 17 replaces the warning with the full guard.
**Why:** Lead's choice: no one else's training data on a shared device.

## 2026-11-15 — Session plan and set prefill

**Context:** `/drill 10`.
**Decision:**
- `workout_session.exercises jsonb` holds the session plan (order, added exercises, planned sets); `workoutSnapshot` never changes. `set_log` gets `sessionExerciseId` and drops `exercisePosition`.
- Set rows prefill from the same set of the last completed session, then from targets (reps from the range minimum); otherwise empty.
- The check needs reps, duration or distance; weight may be empty (`null`). Tapping a logged set's check unlogs it.
- Exercises can be added from the 09 picker and removed when they have no logged sets. No empty sessions.
- `time` and `distance` sets are entered by hand.
- Limits match the builder: 30 exercises, 20 sets, weight 0–500 kg step 0.25, reps 1–100; session note 1000.
**Why:** Lead's answers.

## 2026-11-15 — Rest timer

**Context:** `/drill 10`; workouts have no rest target.
**Decision:** The timer starts on every logged set at 90 s, or the length last set with −15/+15 for that exercise on this device (`localStorage`). At zero, while visible: a vibration where supported and a quiet sound, which a session menu toggle turns off; then it counts up.
**Why:** Lead's choice.

## 2026-11-15 — Starting and forgotten sessions

**Context:** `/drill 10`.
**Decision:** Start from the Start sheet list, "Почати" in the workout card menu and in the saved editor. While a session is in progress, every Start opens it and the sheet shows only "Продовжити". A session in progress for more than 12 hours prompts "Завершити" (`finishedAt` = last set time) or "Видалити"; nothing happens automatically.
**Why:** Lead's answers.

## 2026-11-15 — Session design

**Context:** `/design 10` on the canvas `Mz5pBtc95Bq5uMFr6BtoWc`.
**Decision:**
- "Згорнути" leaves the session running and goes to `/today`. A dark session bar above the bottom nav (top of the sidebar on desktop) shows the rest or elapsed time and returns with "Повернутися".
- A strip of exercise diamonds with "Вправа N з M" opens the exercise list sheet. A "Далі" row shows the next exercise.
- Set checks are diamonds: logged accent-filled, current light outline, disabled dashed. Logged fields turn transparent and stay editable.
- The rest timer is a draining ring: in a bar docked to the bottom on mobile, in a right-column panel on desktop. Past zero it reads "+0:12" and "Час на підхід N".
- The summary adds a row per exercise ("N × heaviest weight") under the four numbers.
- While a session runs, the Start sheet shows "Тренування триває" with the progress, "Продовжити <name>" and a hint.
- New dark session values for the planned and disabled outlines, the strong divider, the placeholder and destructive text are in `VISUAL_LANGUAGE.md`.
- The new copy is as on the canvas.
**Why:** Lead's answers on the mockups.

## 2026-11-15 — Session plan choices

**Context:** `/scratch 10`.
**Decision:**
- `dexie` and `dexie-react-hooks` are added. IndexedDB tests run in the Vitest browser project, with no `fake-indexeddb`.
- `GET /api/v1/sessions` takes `status` and `exerciseId` filters. The own exercise delete dialog lists completed sessions with `?status=completed&exerciseId=`. There is no usage endpoint.
**Why:** Lead's answers. Dexie is already in the stack, and the list filter is reused by spec 12.

## 2026-11-15 — App-wide theme switch

**Context:** `/review 10`; only the session screen followed the system theme, and the rest of the app stayed light.
**Decision:** The whole app gets a dark theme. A Profile setting offers "Як у системі / Світла / Темна" and is stored on the device (`localStorage`). This needs a new spec (drill → design for every screen). It supersedes "the rest of the app stays light" in "Offline presentation and dark session" once that spec ships.
**Why:** Lead's request. A device setting works offline and needs no migration.

## 2026-11-15 — Dark theme scope (spec 29)

**Context:** `/drill 29`.
**Decision:**
- The dark theme extends the dark session tokens to every token; `/design 29` fills the gaps.
- The default is "Як у системі". Every screen follows the setting, the landing included; the OG image stays light.
- The session follows the app theme; the session-only system rule from spec 10 goes away.
- The setting is in the Profile ("Тема") and in the landing footer next to the language switcher.
- Spec 29 comes right after spec 10, before 11.
**Why:** Lead's answers. An early dark theme means specs 11 and later are designed in both themes from the start.

## 2026-11-15 — Dark theme design (spec 29)

**Context:** `/design 29` on the canvas `7doeoVV5yXb83acZcKGPLj`.
**Decision:**
- Only Today and Profile are drawn. Every other screen follows the dark token table in spec 29, and `/review 29` checks each screen against it.
- The bottom nav panel in dark uses the card colour `#2A2724`.
- The Profile "Тема" row is a full-width segmented control with icons.
- In dark, the session bar is a raised `#353130` with a `#4A4541` border.
- Primary buttons are light on dark in the dark theme.
**Why:** Lead's answers. The lead said the other screens follow the same style and need no drawing.

## 2026-11-15 — Dark theme buttons

**Context:** `/implement 29`. The lead saw near-white primary buttons on the dark page.
**Decision:** In the dark theme, primary buttons (and other `--primary` surfaces) are raised dark `#4A4541` with `#F3F1EC` text. The session bar button uses its own `--session-button` tokens with the same values. This supersedes "Primary buttons are light on dark" in "Dark theme design (spec 29)".
**Why:** Lead's call: white buttons glared in the dark theme.

## 2026-11-15 — Calendar plan rules (spec 11)

**Context:** `/drill 11`.
**Decision:**
- Editing a rule that already started splits it: the old rule ends yesterday, and a new one starts today. Future rules change in place. Delete and workout delete end started rules yesterday and soft delete future ones.
- Any number of different workouts per day, but the same workout cannot be planned twice on one date (422 `SCHEDULE_OVERLAP`).
- "Почати" exists only for today's occurrences. Starting a workout planned today from anywhere sets `scheduledFor = today` when today's occurrence has no session yet.
- "After N times" (1–100) is converted to `endDate`. "Every N weeks" is 1–4, counted from the start week. The calendar starts on Monday in both languages.
- A start date is today or later, an end at most 2 years after the start, and at most 100 active rules.
- Today shows "Виконано" for a planned workout done today, and the next planned workout when today has none. The Start sheet gets a "Сьогодні за планом" section.
**Why:** Lead's answers. The past stays honest for adherence (spec 12).

## 2026-11-15 — Calendar plan design (spec 11)

**Context:** `/design 11`.
**Decision:**
- Mobile calendar: month grid with outline diamond markers, the day panel under it, an accent "+" next to the month. Desktop: names in the cells, a 340px day panel, and "Запланувати на цей день" there only.
- The rule form is a bottom sheet on mobile and a 480px right side sheet on desktop. "Після N" shows the computed last date.
- The calendar day panel shows "Виконано" instead of "Почати" for today's done workouts, as Today does. Other statuses stay in spec 12.
- The Start sheet's "Сьогодні за планом" card is ringed in accent.
- New copy as on the canvas: rule summaries, "Зміни діють з сьогодні…", "Переглянути підсумок", the Today next-workout card, the offline line.
**Why:** Lead approved the canvas.

## 2026-11-15 — Calendar plan API details (spec 11)

**Context:** `/scratch 11`.
**Decision:**
- `scheduledFor` on `PUT /sessions` must equal the date of `startedAt` in the profile time zone, not the server's today.
- `Session` and session list items expose `scheduledFor`, and `GET /sessions` takes `?scheduledFor=`. The client merges it with local Dexie sessions.
- Ended rules are read-only: no row menu, `PATCH` 400, `DELETE` a 204 no-op.
**Why:** An offline start replayed after midnight must not be dropped. "Done" must show on every device. The past is never rewritten.

## 2026-11-15 — PWA shell (spec 15)

**Context:** `/drill 15`.
**Decision:**
- The service worker uses Serwist, recorded in ADR 0008 after its Turbopack integration is checked in `/scratch`.
- App pages are network-first, with visited pages cached for offline and an `/offline` fallback for the rest. The page cache is deleted on logout.
- Updates are silent: the new worker takes over on the next launch, with no prompt and no reload during use.
- Install UI is a Today card on phones (hidden for 7 days after closing) and a Profile row, for the Chrome prompt and an iOS guide. Nothing shows when installed.
- The manifest uses the light background #ECE9E4 for background and theme. There are no iOS startup images.
- The Lighthouse PWA check is replaced by e2e installability checks on a production build. The lead checks real devices on a Vercel preview.
**Why:** Lead's answers. Offline-first needs the app pages to open in the gym, a shared device must not show another user's pages, and a workout must never be interrupted by an update.

## 2026-11-15 — PWA shell design (spec 15)

**Context:** `/design 15`.
**Decision:**
- The Today install card is one compact row: app icon, title, action, close, with no description. The description moved to the iPhone guide intro.
- The iPhone guide is a bottom sheet on phones and a 440px dialog from `lg`. Its steps are numbered diamonds with Safari glyph tiles.
- The Profile install row comes after the theme fieldset.
- The offline fallback has no app shell: a brand header and a centered card with a dashed planned diamond.
**Why:** Lead approved the canvas, and asked for a more compact card.

## 2026-11-15 — Serwist through the Turbopack route (spec 15)

**Context:** `/scratch 15`. A spike built `@serwist/turbopack` 9.5 under `cacheComponents` and served `/serwist/sw.js`.
**Decision:**
- Use `@serwist/turbopack`, `serwist` and `esbuild` as dev dependencies (ADR 0008).
- The worker has its own runtime caching (pages network-first, API and auth network-only), with `skipWaiting: false` and `clientsClaim: true`.
- Registration has `reloadOnOnline` off.
- Playwright blocks service workers except in the PWA suite.
**Why:** The lead chose Serwist. The defaults would reload the page when the connection returns, and would change every other e2e suite on the CI production server.

## 2026-11-16 — Service worker built at build time (spec 15)

**Context:** `https://pampojo.vercel.app/serwist/sw.js` answered 500. The Turbopack route was not prerendered under `cacheComponents`, and the Vercel function lacked `esbuild`, the worker source and `.next/static`.
**Decision:** Use Serwist's configurator mode: `serwist.config.js` and `next build && serwist build`, writing `public/sw.js` (gitignored, served at `/sw.js`). `@serwist/turbopack` is replaced by `@serwist/next` and `@serwist/cli`. ADR 0008 is amended.
**Why:** The lead asked to fix the service worker. A static file works on every host.

## 2026-11-16 — Vercel functions in London

**Context:** Production functions ran in `iad1` (Washington) while the database is in `eu-west-2` (London). Every query crossed the Atlantic, and API calls with transactions took 1–3 s.
**Decision:** `vercel.json` sets `"regions": ["lhr1"]`, next to the database.
**Why:** Lead's approval. Several sequential queries per request make the round trip the main cost.

## 2026-11-17 — Simplified Technical English

**Context:** The lead asked for a permanent rule that keeps all English text simple, like ASD-STE100.
**Decision:**
- The `ste` skill holds the rules: words, noun clusters, verbs, sentence length, instructions, descriptions and a list of words to replace.
- `CLAUDE.md` has a short "Writing style" section, and every workflow skill links to `ste`.
- The rules apply to new English text only. Old text changes only when someone edits it.
**Why:** `CLAUDE.md` is always in context, so the core rules are always active. The skill gives the details when an agent writes text.

## 2026-11-17 — History and adherence rules (spec 12)

**Context:** `/drill 12`.
**Decision:**
- Adherence counts only planned occurrences. Extra sessions show in the calendar but do not change the score.
- Due occurrences are the ones before today plus today's done ones.
- The late window of an occurrence ends the day before the next occurrence of the same workout, at most 7 days after it.
- A late session stores the missed date in `scheduledFor`. The server accepts a past date in the late window, so there is no migration.
- The user makes up a missed workout from a dialog on start or with "Відпрацювати" in the day panel.
- There is no skip of a single occurrence.
- A past day lists session rows that open the spec 10 summary.
- The history list shows completed sessions only, 20 per page with a cursor.
- `GET /api/v1/calendar` returns statuses from a shared pure function. The client applies the same function to unsynced local sessions.
- Today shows adherence as a diamond row and numbers, not `SegmentedGauge` (`DESIGN_SYSTEM.md`).
**Why:** Lead's answers. The score must stay honest and must not drop before today's workout.

## 2026-11-17 — The drill skill is now grilling

**Context:** The lead asked to rename the first workflow skill.
**Decision:** `/drill` is now `/grilling` (`.claude/skills/grilling/`). Workflow docs, skills and future specs use the new name. Older log entries and finished specs and plans keep "drill".
**Why:** Lead's request. The old entries are history.

## 2026-11-17 — History and adherence design (spec 12)

**Context:** `/design 12` on the spec 11 canvas `KE2i97nBoPYQjQjF6b6RMB`, new rows.
**Decision:**
- An extra session has a filled muted diamond. `DESIGN_SYSTEM.md` lists it.
- The month summary is also the legend: the adherence percent, one diamond per due occurrence, and the counts with their markers.
- A missed occurrence in its late window shows "Можна відпрацювати до …" and a primary "Відпрацювати".
- The "Місяць / Список" toggle is a full-width segmented control above the month on mobile, and next to the title on desktop.
- The desktop history list is a table.
- Today adds "Цей тиждень", "Дотримання плану" and "Останнє тренування" cards under the spec 11 cards.
- The new copy is as on the canvas and in the spec's Copy section.
**Why:** The lead approved the canvas.

## 2026-11-17 — History plan choices (spec 12)

**Context:** `/scratch 12`.
**Decision:**
- The client always computes the statuses with the shared `computeCalendar()`, from the cached rules, the calendar response sessions and the local Dexie sessions. The server statuses serve API callers and tests.
- Calendar response sessions carry `setCount` and `kind` (`on_time`, `late`, `extra`), an addition to the spec shape.
- Without loaded calendar data (offline, cold), past occurrences show as planned and the summary is hidden, never a false "missed".
- The make-up dialog is a React context provider in the app shell, because the repo has no Zustand. No new dependency.
- The history cursor is base64url of `{ startedAt, id }`, ordered `started_at desc, id desc`.
**Why:** Unsynced sessions must count at once (AC11), and the plan must not add a dependency.

## 2026-11-17 — Strength records and metrics (spec 13)

**Context:** `/grilling 13`; "most reps at a weight" had more than one meaning, and `reps`, `time` and `distance` had no records.
**Decision:**
- `weight_reps` has 4 fixed records: heaviest weight, best estimated 1RM, most reps in one set (with its weight), best session volume.
- `reps`, `time` and `distance` have one chart metric and one record each: most reps, longest duration, longest distance.
- Unilateral volume counts as logged, with no doubling, the same as the spec 10 summary.
**Why:** Lead's choice. A fixed list is easy to compare and to show as new in the summary.

## 2026-11-17 — New records in the session summary (spec 13)

**Context:** `/grilling 13`; sessions can finish offline, and the first session of an exercise makes every value a record.
**Decision:**
- The first session of an exercise sets a baseline and shows no new records.
- At session start, the client stores the current bests of each exercise in Dexie next to `lastPerformance`. `last-performance` gains a `bests` field.
- The summary compares with the stored bests, so it works offline.
**Why:** Lead's choice. The row then means real progress, and it works without network.

## 2026-11-17 — Progress screen choices (spec 13)

**Context:** `/grilling 13`.
**Decision:**
- The selector lists only trained exercises, the most recent first. With no history, the whole page shows the empty state with "Почати тренування".
- "Workouts this month" and "volume this month" stay as two plain numbers, not cards.
- Offline, views opened before come from the query cache. Other views show "Потрібен інтернет".
- A record row links to its session summary.
- The lead approved the uk copy in the spec's Copy section.
**Why:** Lead's choices.

## 2026-11-17 — Progress design (spec 13)

**Context:** `/design 13`; the lead approved the `PMain` board and asked to plan without more boards.
**Decision:**
- `/progress` stacks the month numbers, the exercise selector, the metric switch, the chart card with the range inside it, and the records card.
- The chart is an accent line with outline diamond points and a filled accent diamond on the last point.
- The other states, desktop and the summary records row follow the text in the spec's Design section, with patterns from specs 10–12.
- The lead approved the new copy on the board: "Рекорди", "Вага", "Обʼєм", "… зараз", "за …", "Востаннє …", "Змінити".
**Why:** Lead's choice; the other states reuse agreed patterns.

## 2026-11-17 — Progress plan choices (spec 13)

**Context:** `/scratch 13`.
**Decision:**
- Add `recharts` and the shadcn `chart` component, as `ARCHITECTURE.md` plans. `/progress` loads the chart with a dynamic import.
- At finish, the device computes the new records once and saves them on the local session row. A summary with no saved list (another device, cleared local data) hides the "Нові рекорди" row. There is no server endpoint for it.
- Copy for the other tracking types: "Найбільше повторень" / "Повторення", "Найдовший час" / "Час", "Найбільша дистанція" / "Дистанція".
- The exercise details page shows a secondary "Переглянути прогрес" link when the exercise has history.
**Why:** Lead's choices.

## 2026-11-17 — Record types with no baseline value (spec 13)

**Context:** `/review 13`; an exercise can have history but no value for one record type, for example only bodyweight sets and no "Heaviest weight".
**Decision:** Keep the current rule. The first value of a record type counts as a new record when the exercise already has history. Only the first session of an exercise is a baseline.
**Why:** Lead's choice.

## 2026-11-18 — Measurement rules (spec 14)

**Context:** `/grilling 14`.
**Decision:**
- The list shows all 9 types, with "—" for a type with no measurement. One measurement per type per day: a second save replaces the value.
- Limits: weight 30–300 kg / 67–661 lb, girths 10–250 cm / 4–98 in, body fat 2–75 %, step 0.1. No future dates.
- Any measurement can be deleted, also the last weight. The change arrow and sign use a neutral colour.
- The add sheet has one date and one field per type, and saves only the filled fields.
- The weight mini chart shows 90 days, hidden with fewer than 2 points. The history chart uses the spec 13 range control, default 3M.
**Why:** Lead's choices.

## 2026-11-18 — BMI categories (spec 14)

**Context:** `/grilling 14`; onboarding allows users from 16.
**Decision:** 4 WHO adult categories for every age, on a 15–40 scale. The "rough indicator for adults" note covers users under 18.
**Why:** Lead's choice.

## 2026-11-18 — Measurement API and unique day (spec 14)

**Context:** `/grilling 14`.
**Decision:**
- `GET /api/v1/measurements` returns all of the user's measurements. The client computes the latest values, the changes, the BMI and the charts.
- `PUT /{id}` with a client id. If the type already has a measurement on that day, the server updates that row and returns it.
- A partial unique index on `(userId, type, measuredOn) WHERE deletedAt IS NULL`. The migration first soft deletes older duplicates.
- Offline before spec 16: cached views only. Add, edit and delete are disabled with "Потрібен інтернет".
**Why:** Lead's choices. The data is small, and one list suits spec 16 sync.

## 2026-11-18 — Body diagram for measurements (spec 14)

**Context:** `/grilling 14`; the lead asked to show the measurements on a body figure by sex.
**Decision:** A front SVG silhouette, male or female from `profile.sex`, shows the girths. `/design 14` replaced the numbered lines and the list with value labels on the figure (see "Measurements design (spec 14)").
**Why:** Lead's choice.

## 2026-11-18 — Exercise details from a session (spec 14)

**Context:** `/grilling 14`; the lead added this to spec 14.
**Decision:**
- A tap on the current exercise's thumbnail or name in the session opens `/library/exercises/[id]`. A tap on a list sheet row still makes it current.
- The details page does not change. The session bar is the way back.
- The client prefetches the details of the session exercises at start and on add, for offline use.
**Why:** Lead's choices.

## 2026-11-18 — Mobile fixes in spec 14

**Context:** The lead reported two bugs and asked to fix them in spec 14.
**Decision:**
- The Today planned card shows as many thumbnails as fit in one row. The last tile shows "+N" for the rest.
- On mobile, the exercise picker sheet has a fixed full-viewport height. With the keyboard open, the search field and the results stay above the keyboard.
**Why:** Lead's request.

## 2026-11-18 — Measurements design (spec 14)

**Context:** `/design 14` on the canvas `6m4uBWRvjVfxt8DptQ8Pzc`.
**Decision:**
- The figures come from source images that the lead supplied. The agent traced them into `docs/wireframes/14-body-male.svg` and `14-body-female.svg`.
- Each girth is a ring on the figure: a solid front half, a dashed back half, and a pale colour. A chip with the short name and the latest value connects to it with a leader line. "Права сторона" and "Ліва сторона" head the columns.
- Chips show only the current value. The change shows in the weight and body fat rows and in the history list.
- The "Weight" settings row goes away, because the BMI card and the weight row show it.
- The session exercise header becomes one link with "Як виконувати". Today shows "+N" on the last thumbnail that fits.
- The lead approved the new copy in the spec's Copy section.
**Why:** Lead's choices on the mockups.

## 2026-11-18 — More measurement types and precision (spec 14)

**Context:** `/design 14`; the lead asked for neck, shoulders, forearms and calves, and for two decimals.
**Decision:**
- `MEASUREMENT_TYPE` gets `neck`, `shoulders`, `forearm_left`, `forearm_right`, `calf_left` and `calf_right`. A migration updates the check constraint.
- Girths and body fat use a step of 0.01. Weight keeps 0.1, as in spec 04.
- Forearms and calves have a left and a right type, the same as biceps and thighs. The lead confirmed this in `/scratch 14`.
**Why:** Lead's request. `numeric(7,2)` already holds two decimals.

## 2026-11-18 — Measurement plan choices (spec 14)

**Context:** `/scratch 14`.
**Decision:**
- `DELETE /api/v1/measurements/{id}` follows `api-handlers.md`: an unknown or foreign id is 404, and a repeat on an own deleted row is 204.
- The workout list allows up to 12 `thumbnailUrls`. The library list and other screens keep the first 4.
- Forearms and calves stay as left and right types.
**Why:** Lead's choices.

## 2026-11-18 — Measurement review fixes (spec 14)

**Context:** `/review 14`; the lead asked to fix every finding and the theme switch.
**Decision:**
- On desktop the Profile settings rows are one column in the left column.
- The picker follows `visualViewport` only; no `interactive-widget` in the viewport meta.
- The measurement date shows in the app language over an invisible native date input.
- The edit sheet stacks the date and the value.
- The theme switch keeps each label on one line.
- The source images and the traced SVGs live in `docs/wireframes/` with the `14-` prefix.
**Why:** Lead's request after the review.

## 2026-11-20 — Offline data scope (spec 16)

**Context:** `/grilling 16`; the device needs gym data offline, but not the whole catalog and history.
**Decision:**
- Dexie keeps all live workouts, schedule rules, measurements, the profile and the gym profile.
- Dexie keeps the exercises in workouts and local sessions, and all own exercises, in both locales. Offline search covers only them.
- Dexie keeps sessions from the last 30 days plus every `in_progress` session. After a sync, the client deletes older synced sessions.
- Older history pages load on scroll into the query cache only.
- Online, calendar and progress use the server endpoints merged with unsynced local sessions. Offline, they use the cache or local data, and only the `1m` progress range is complete.
- Measurements work offline through the outbox.
**Why:** Lead's choices. A month of history covers the gym, and the device keeps less data.

## 2026-11-20 — Sync writes and protocol (spec 16)

**Context:** `/grilling 16`.
**Decision:**
- Workouts, rules, own exercises, profile and gym profile stay REST writes. After success, the client puts the response into Dexie.
- Push mutations are `{ id, type, entityId, payload, createdAt }`, and `payload` is the REST body. At most 50 per batch, one transaction with one savepoint per mutation. Results are `applied`, `duplicate` or `rejected`. A 5xx rolls back the batch.
- The server applies mutations in arrival order with its own `updatedAt`. The client clock is not used.
- The pull cursor is `(updatedAt, id)` with a 30-second overlap. A workout comes as one row with its exercises.
- Dexie version 2 converts the spec 10 REST outbox entries into mutations with the same ids.
**Why:** Lead's choices. The REST services keep one validation path, and the overlap prevents rows missed by late commits.

## 2026-11-20 — First start and two devices (spec 16)

**Context:** `/grilling 16`.
**Decision:**
- The initial download shows a full-screen progress screen with a retry. Offline with an empty database, it says that the first start needs internet.
- A session that started on another device can be continued. Rest, focus and drafts stay on each device.
- Each device keeps its own `in_progress` session active. Another device's `in_progress` session shows in History until the device has no active session.
- The notice for a rejected mutation moves to spec 17, because its sync sheet already shows the last error. The agent decided this in the grilling.
**Why:** Lead's choices. Nothing is lost, and each device keeps the session that the user has in hand.

## 2026-11-20 — Offline data design (spec 16)

**Context:** `/design 16`; canvas boards D16.1–D16.8.
**Decision:**
- The initial download screen has no app shell: the wordmark and one card, as on `/offline`.
- The card shows a 3px progress bar and five ordered steps with the set-done diamonds and counts.
- An error marks the failed step with a destructive outline and offers "Спробувати ще раз". The retry continues from that step.
- The error state has a quiet "Вийти з акаунта" link, with no spec 17 guard, because a new device has an empty outbox. The offline empty-database state has no logout link, because logout needs the network (changed in `/scratch 16`).
- Offline, the exercise library and the session picker use the placeholder "Пошук серед збережених" and a muted hint line with the local exercise count.
- An offline search with no result shows a card and "Очистити пошук".
**Why:** Lead's approval of the mockups and of the two open points.

## 2026-11-20 — Sync plan choices (spec 16)

**Context:** `/scratch 16`.
**Decision:**
- The existing TanStack query hooks keep their names and result shape. Their `queryFn` reads Dexie, and a Dexie live query refreshes the cache. UI code does not change.
- Pull also returns `lastPerformance` (the latest completed session and the all-time bests) for the exercises in live workouts, so an offline start shows true records.
- Pull returns `{ changes, cursor, nextCursor, totals? }`, pages of at most 500 rows, tables in the order of the download steps. `totals` is on the first page of a full download only.
- Abandoned sessions come in pull with the status `abandoned`, and the client deletes them.
**Why:** Lead's choices. No UI rewrite, correct records offline, and one request per page.

## 2026-11-21 — ADR 0005 amendment for the device data scope

**Context:** The `/review 16` follow-up. ADR 0005 said that the device mirrors the whole catalog and history.
**Decision:** ADR 0005 gets an amendment that records the spec 16 scope: the working set and the sessions of the last 30 days.
**Why:** Lead's choice. The ADR must match the decisions of `/grilling 16`.

## 2026-11-21 — Main pages and new sessions open offline (spec 16 AC1)

**Context:** On the production build, a workout started offline opened the offline fallback, and pages not opened online did too. Spec 15 cached only visited pages.
**Decision:**
- The app loads the main pages into the page cache in the background, after the first download and after each new worker version.
- The worker serves one shared session page for a session URL that it has no copy of. The page reads the id from the address bar.
- With a local database, the "Choose workout" sheet lets the user start any workout offline.
- `touch()` sets `updated_at` with the database `now()`, so writes and the pull cursor use one clock.
**Why:** Lead's choice. The gym day must work offline with no earlier visit to each page. ADR 0008 has an amendment.

## 2026-11-21 — Offline UX scope (spec 17)

**Context:** `/grilling 17`. The lead wants the gym day to work offline with no friction, and blocked actions shown with an icon, not a text label.
**Decision:**
- Offline, the page of each workout, the details of each exercise on the device and each measurement page open with no earlier visit. Exercise details read Dexie.
- A blocked control gets the muted style and a "no network" icon over its corner, with no text label. A tap shows the toast "Needs internet" for 2 seconds. Desktop also shows a tooltip.
- The pill shows the pending count. A tap opens the sync sheet with the last sync time, "Sync now" and the last error.
- The service worker caches the images of every exercise in the user's workouts and local sessions.
- Offline, "Log out" is always blocked. Online with pending changes, the dialog offers "Sync now" and "Cancel", with no "Log out anyway".
- An unsynced finished session shows a muted line "Saved on this device. Will sync when online." on its summary.
- Today has no offline strip.
**Why:** Lead's choices. The gym day must work offline, and blocked actions must not add text or dialogs.

## 2026-11-21 — Offline UX design (spec 17)

**Context:** `/design 17`; canvas boards D17.1–D17.9.
**Decision:**
- The "no network" icon is lucide `wifi-off`. An icon-only blocked control gets it in a dark corner badge. A blocked control with a label gets it inside, before the label.
- Blocked controls keep the spec 16 dashed `--planned` outline. A tap shows a dark toast. Desktop also shows a tooltip.
- The pill counter shows online too when changes wait.
- The sync view is a bottom sheet on mobile and a popover on desktop. The last error has a reason per error code.
- The logout dialog is "Спершу синхронізуй зміни" with "Синхронізувати зараз" and "Скасувати".
**Why:** Lead's approval of the boards and the new copy.

## 2026-11-21 — Offline UX plan choices (spec 17)

**Context:** `/scratch 17`.
**Decision:**
- The workout page does not get a "Почати тренування" button, although the D17.4 board shows one.
- Exercise details read Dexie first and fall back to the server, as the spec says. The page is no longer rendered on the server, except its title.
- `useIsOnline` keeps its name and reads the new connectivity store, so the call sites do not change.
**Why:** Lead's choices. No new feature on the editor, and one data path for every offline page.

## 2026-11-22 — Review Evals skips forks

**Context:** PR #29 adds `review-evals.yml`. On `workflow_run`, the job has the repository secrets, and its setup step runs `./.github/actions/setup` and `pnpm install` from the PR code.
**Decision:** The `evaluate` job runs only if the PR head branch is in this repository. For a PR from a fork, GitHub skips the job.
**Why:** A fork can change the setup action and the install scripts, and then read `ANTHROPIC_API_KEY` and the write token. The `allow-forks` check of the action runs after the setup step.

## 2026-11-22 — Review Evals skips Claude reviews

**Context:** `claude[bot]` posts each inline comment as a separate review. On PR #31, its 4 reviews started 4 `pull_request_review` runs, and `concurrency` cancelled 3 of them.
**Decision:** The `pull_request_review` trigger skips reviews by `claude[bot]`, and `workflow_run` evaluates them after Claude Auto Review ends. Reviews by people and other bots still start the job.
**Why:** Lead's choice. Fewer cancelled runs in Actions and in the PR checks, and one evaluation of the full Claude review.

## 2026-11-24 — Delete a finished workout, and a quieter Today

**Context:** Lead's request after the offline fix in PR #31.
**Decision:**
- The workout summary gets "Видалити" next to "Готово". It deletes the session through a new `DELETE /api/v1/sessions/{id}`.
- The delete is online-only, so the outbox and the `sync_mutation` type check do not change. The server stores it as `abandoned`, so no migration is needed.
- Today shows the getting-started card ("Тренування готове") only when the calendar has no rules.
- Today shows the next workout also on a day with planned workouts, as a small card under them.
- Today no longer shows "Дотримання плану". "Цей тиждень" and "Останнє тренування" stay.
**Why:** Lead's choices: a new DELETE endpoint over a PATCH, and the next workout always.

## 2026-11-24 — No side labels on the body diagram

**Context:** Lead's request for the Profile page.
**Decision:** The body diagram no longer shows "Права сторона" and "Ліва сторона" over the chip columns. The column of a chip tells the side. The link name keeps the full type name with the side.
**Why:** Lead's choice. Less text on the diagram.

## 2026-11-25 — Deleted workouts in the calendar, and the picker rows

**Context:** Lead's bug reports on the calendar and the exercise picker.
**Decision:**
- An occurrence of a deleted workout shows only while a completed session fulfils it. After that session is deleted, the day is empty and not "missed". Missed days of a deleted workout also go out of the month summary.
- In the exercise picker, the image and the name open the exercise page. The diamond on the right selects the exercise. The page change drops the unsaved editor draft and the picks.
**Why:** Lead's choices. A deleted workout leaves no trace, and a page change is simpler than a preview in the sheet.

## 2026-11-25 — A simpler workout card, and empty forms on each visit

**Context:** Lead's requests for Library → Workouts and the create forms.
**Decision:**
- The workout card in the list no longer shows the muscle tags. The name and the exercise count use a smaller font.
- The workout and exercise forms start again on each visit. Cache Components keeps a left page in a hidden Activity, so the forms remount when the page hides.
**Why:** Lead's choices. Less noise in the list, and a new form must not show the last workout.

## 2026-11-30 — Exercise substitution scope (spec 18)

**Context:** `/grilling 18`. Dexie kept only the working set of exercises, so an offline swap had almost no candidates.
**Decision:**
- Dexie keeps the full system catalog in both locales, with no images. The prune keeps every system exercise. ADR 0005 has an amendment.
- A swap is possible only for a session exercise with no logged sets.
- "Equipment busy" and "No equipment" turn on the exclude chips of free weights, machines and cables. "Discomfort" gives no points for the same movement pattern. The app does not store the reason.
- Candidates are system and own exercises of any tracking type, not the ones already in the session. With no saved gym, all equipment counts as available.
- The sheet shows 3 suggestions, and "Show more" shows up to 10. With none, the user can choose from the catalog picker.
- "Replace in workout" keeps sets, reps and notes, and clears the target weight. Set logs record `substitutedFromExerciseId` in both actions.
- The session entry stores `substitutedFrom`, so the session, the summary and history show "instead of <name>".
**Why:** Lead's choices. The gym day must work offline, and history must show what the user did.

## 2026-11-30 — Exercise substitution design (spec 18)

**Context:** `/design 18`; canvas boards D18.1–D18.14. A test of the ranking on the seed catalog put Push-Up first for Bench Press, and "Discomfort" did not change the list.
**Decision:**
- The score gets +2 for the same tracking type. "Discomfort" gives −6, not 0, for the same movement pattern.
- The swap sheet uses the dark session theme. An on exclude chip has the accent outline, a `ban` icon and a line-through label.
- A suggestion shows the muscles and "Потрібно: …" with full item names, as on the details page.
- The actions show after a choice, in a footer fixed to the bottom. On desktop the sheet is a 560px dialog.
- The exercise list gets a swap icon button per row with no logged sets. The current exercise gets an outlined "Замінити вправу".
- The empty state and the hint before a choice get new copy. History shows the swap through the spec 10 summary.
**Why:** Lead's approval of the boards and of the ranking changes. The suggestions must match the reason on real data.

## 2026-11-30 — Exercise substitution plan choices (spec 18)

**Context:** `/scratch 18`. The server rejects a session entry that changes its exercise, and session entries do not point at workout exercises.
**Decision:**
- A swap puts a new entry with a new id at the same position. The server rule for entries does not change.
- `putSet` copies `substitutedFromExerciseId` from the session entry. The set write contract does not change. Set log responses and pull get the field.
- "Replace in workout" changes the first workout exercise with the planned exercise.
- `SYNC_DOWNLOAD_VERSION` goes from 1 to 2, so each device downloads the full catalog once.
**Why:** Lead's choices. No change to the server entry rule or the set write, and no new protocol.

## 2026-12-10 — Public exercises (spec 30)

**Context:** `/grilling 30`. Own exercises are private, and spec 19 shares only workouts, as copies.
**Decision:**
- A checkbox in the exercise form publishes an own exercise at once, after a confirmation dialog. There is no review.
- Other users use the same row, not a copy. The author can edit every field except the tracking type.
- If another user has the exercise in a workout or a session, the author cannot unpublish or delete it (409 `EXERCISE_IN_USE`).
- The server accepts a reference to an exercise that stopped being public while the device was offline. The exercise is then in use.
- A public exercise stays when its author's account is deleted. It shows "Deleted user" and does not become a system exercise.
- Community exercises show in the catalog, the picker, the swap suggestions and the gym filter, with a "Community" badge and chip and the author's avatar and name.
- Devices keep all community exercises in Dexie. Names do not need to be unique among public exercises.
**Why:** Lead's choices. Users add to the common catalog, and no author can break the workouts or history of other users.

## 2026-12-10 — Public exercises plan choices (spec 30)

**Context:** `/scratch 30`. "System" means `owner_id is null` now, and the owner foreign key deletes exercises with the account.
**Decision:**
- Spec 30 has no `/design` pass. The UI uses existing components (checkbox, `ConfirmDialog`, chip and badge styles, `EmojiAvatar`, `EmptyState`).
- `exercise` gets `is_public` and `published_at`. `published_at` is the first publish time and is never cleared. A system exercise has no owner and no `published_at`.
- The owner foreign key becomes `on delete set null`. A `before delete` trigger on `user` deletes the user's exercises that were never public.
- Photos of public exercises stay in the private bucket. The server signs URLs for every user who can read the exercise.
**Why:** Lead's choices. A reference to a once-public exercise stays valid, and an orphan public exercise never becomes a system exercise.

## 2026-12-10 — Reference to a once-public exercise (spec 30 review)

**Context:** `/review 30`, finding 1. A workout or a session can point at any exercise that was public once, also after the unpublish. A user who kept the id can add the exercise through the API, read the author's later edits, and block its delete.
**Decision:** Keep the rule. This is an accepted risk.
**Why:** Lead's choice. Only a user who saw the exercise while it was public knows its id. The rule keeps offline references valid (AC13).

## Open questions

Raise these during `/grilling` of the listed spec.


- Speech-to-text and image generation providers. (specs 20, 24)
