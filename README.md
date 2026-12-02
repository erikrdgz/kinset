# Kinset

A mobile-first strength-training journal. Plan your week, log your sets, and understand the broad muscle groups involved in your training.

**Status: working preview, not a production release.** Name-only profiles work on this device without a backend. Anatomical geometry comes from Z-Anatomy / BodyParts3D under CC BY-SA, with bundled attribution. Exercise-to-muscle mappings still need professional review.

## Run locally

```sh
npm ci
cp .env.example .env
npm run dev
npm test
npm run test:database
npm run build
```

Node.js 22 or later is recommended. Enter a name to open its device-local journal or begin setup. No email, password or demo mode is required. Profiles and training are stored in IndexedDB.

## Included

- Source-backed plan matching in setup and Plan → Find a plan. Native gym routines adapt Jeff Nippard’s public minimalist split; saved plans retain source links, changes, schedule, and progression. A separate catalog matches published Nippard, Barbell Medicine, and Muscle & Strength programs. Home foundations are Kinset-authored. Existing routines are never replaced automatically.

- Responsive phone-first interface with Today, Plan, Library, Progress, and profile settings. Flat charcoal/white surfaces and orange actions keep attention on the next workout.
- Guided setup: goal, weekly frequency, experience, equipment, and units produce a concrete plan preview. Manual setup skips goal and experience; add exercises while training and save the result as a routine.
- Authored full-body and upper/lower starter templates. Frequency selects the split, equipment selects exercises, experience selects starting sets, and goal adjusts workload/rep emphasis. These are general templates informed by ACSM guidance, not generated prescriptions, diets, or copies of paid programs. Sources and detailed explanations live in Library → Training basics.
- Tap an exercise from Today to start there. Resume restores the selected exercise and logged sets. The workout presents one set at a time with large native numeric inputs. Logging advances to the next set and carries values forward; rest starts only when requested. Finishing requires a deliberate slide (End then Enter with a keyboard). Today reflects actual workout/week state, and desktop gives progress equal space.
- Lazy-loaded React Three Fiber anatomical model and list-based exercise discovery.
- Illustrative rigged movement previews for bodyweight squat, dumbbell curl, and dumbbell shoulder press. Play/pause, half speed, restart, front/side views, and a Movement/Muscles switch. The motions are authored approximations, not trainer-reviewed instructional assets; playback starts paused and suspends when the tab is hidden.
- Name-only entry, separate local profiles, return-to-training persistence, and profile switching.
- Existing device-cached training is copied into the matching local profile; original records remain intact. The first local profile can carry forward the old anonymous journal.
- IndexedDB saving with truthful save/error states. Name-only profiles do not use cloud authentication or sync. Full offline reopening / PWA installation is not implemented yet.
- Data export as JSON.

## Legacy cloud infrastructure

The current name-only entry uses local profiles. The Supabase schema, RLS and migration tooling remain for existing data and future authenticated sync; the old email/password entry is no longer exposed. The following steps document that infrastructure.

1. Create a Supabase project in your account. Keep the database password and service role key private.
2. Run `supabase/migrations/202609280001_journals.sql` in the project's SQL editor, or apply it through the Supabase CLI.
3. Copy the **project URL** and **publishable key** into `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`. Never put a service-role key in a Vite environment variable.
4. Enable email/password authentication and email confirmation. Set the site URL to your deployment URL. Add `http://localhost:5173/` and your exact deployment URL to the allowed redirect URLs. If using a GitHub Pages subpath, include `/kinset/`.
5. Configure production SMTP before a public release; test confirmation and recovery delivery.
6. Deploy `supabase/functions/delete-account` to your project using the Supabase CLI. The function validates the caller's JWT itself and deletes only that authenticated user. With publishable-key deployments, configure gateway JWT verification according to Supabase's current guidance; do not remove the in-function user verification.
7. Restart the dev server. Create two test accounts and verify that neither can read or overwrite the other's journal. Verify confirmation, reset, deletion, sign-out, and a conflict between two browser sessions.

The embedded PostgreSQL tests verify revision handling, account isolation, direct-write denial, anonymous access denial and deletion cascade. No Supabase project was provisioned by this repository. Cloud workflows need end-to-end validation against your project before release.

## Storage and sync

Local identities use stable random owner IDs; names are normalized selectors on this device, never cloud credentials. Matching is case-insensitive and ignores surrounding/repeated spaces. Switching profiles preserves each journal. Existing local caches and run records are copied once, without deleting the originals. A reload restores the selected profile in the same tab.

The legacy cloud backend stores one JSON journal per account to keep writes atomic. `save_journal` checks the prior revision before writing; conflicts require exporting local changes and choosing the cloud copy. There is no silent last-write-wins merge. Local records are namespaced by user ID. Logging out does not erase the device's cached journal, allowing pending offline work to survive; avoid shared devices. Account deletion clears this browser's copy and cascades cloud deletion, but cannot erase offline caches on other devices. Clearing browser storage removes local-only/demo data.

The document has a 5 MB server limit. A production iteration should normalize sessions and sets into separate tables and support per-session conflict resolution before long-term histories become large.

## GitHub Pages preview

The manual `Deploy preview to GitHub Pages` workflow builds for `/kinset/`. Set Pages to deploy from GitHub Actions. Name-only profiles work without Supabase variables. Existing backend variables do not enable cloud access for a local name. Publishing is a separate step from pushing source.

## Before a public release

- Have a qualified trainer review and correct the 30 procedural exercise motion previews before presenting them as instructional demonstrations. Character attribution is in `public/motion/CREDITS.md`.
- Optimize the anatomy assets further for mobile (currently about 11.5 MB across two lazy-loaded GLBs); review exercise content and muscle mappings with a qualified professional.
- Run the cloud authentication, row-access, sync conflict and deletion checks above.
- Add durable offline app-shell caching, service-worker update handling, device cache controls and automated browser regression tests.
- Audit keyboard and screen-reader use, contrast, 200% text zoom, slow mobile networks and real-device WebGL performance.
- Establish privacy and retention policies, consent for any analytics, backup/restore and error monitoring. No analytics are included in this preview.
- Verify name and asset rights before release. The Kinset name has not been cleared for availability.

## Implementation

React, TypeScript, Vite, Three.js, React Three Fiber, Drei, Supabase, Zod, idb-keyval, Lucide, and Vitest. Dependency versions are recorded in the lockfile. The viewer is in `src/Body.tsx`. Anatomy files and their adaptations retain the CC BY-SA license described in `public/models/ATTRIBUTION.md`. The viewer removes exported label meshes and fascia overlays at runtime; the original GLBs are unchanged.

## Movement guides

All 30 catalog exercises open with an animated 3D preview: squat, goblet squat, curl, shoulder press, Romanian deadlift, supported row, floor press, incline push-up, glute bridge, alternating bird dog, lat pulldown, and leg press, plus 18 additional movements and variations including lunges, split squats, calf raises, raises, rows, neutral-grip curls, dead bugs, and quadruped hip exercises. Benches, a mat, a cable bar, and a moving leg-press platform give context to supported exercises. Controls include pause/play, half speed, restart, camera views, and a movement scrubber. Playback starts automatically unless reduced motion is requested, and pauses rendering while the tab is hidden.

Written setup, movement, breathing, and form cues remain below each animation and are available if the 3D viewer fails. A shared movement catalog controls availability across the app; future exercises without a supported animation open their written guide. All motion is illustrative, authored procedurally, and requires qualified trainer review before launch. `tests/motion.test.ts` checks the shipped skeleton for animation coverage, continuity, fixed bone lengths, foot contact, and alternating limbs.

## Custom workout plans

Open **Plan** to create a routine from scratch or customize a starter template. A plan supports 1–7 workout days with up to 20 distinct exercises per day, 1–10 sets, and positive whole-number rep ranges without a 100-rep cap. Days and exercises can be reordered. Drafts autosave with the journal; saving a new plan selects it automatically. Plans can be edited, duplicated, deleted, or started from any day.

The Today screen follows the active plan’s rotation. Completing a session advances that plan’s next day; discarding a session does not. Each session snapshots its day name, exercises, set count, and rep targets, so later plan edits/deletion do not change an active log or workout history. Plans, draft edits, and rotation position share the existing IndexedDB persistence, versioned Supabase journal, offline queue, conflict handling, and JSON export. Older journals without plan fields use the authored starter rotation. Name-only profiles remain local; the legacy cloud repository is not invoked for their owner IDs.

## Connected preview — September 29, 2026

The local preview and GitHub Pages build are configured for the Kinset Supabase project. The journal schema and RLS are deployed, email/password signup with confirmation is enabled, and authentication callbacks include the live `/kinset/` URL and both localhost preview URLs. The `delete-account` function is deployed with user verification inside the handler. Only the browser-safe publishable key is passed to the client; server keys remain in Supabase.

Verified against the live database in a rolled-back transaction: owner reads, revision updates, stale-write rejection, and cross-account read isolation. Unauthenticated API requests to journal reads, writes, and account deletion are rejected. Local database tests also cover deletion cascade and direct-write denial. Actual signup email delivery, password recovery, and the full browser account lifecycle still require an inbox test; custom production SMTP has not been configured.

The visual system uses an open typographic canvas, white numeric inputs, orange primary actions, and darkened equipment photography. The workout shows one set at a time with optional rest timing; controls stay in the viewport at normal phone sizes. Today keeps a circular percentage visible before, during, and after today's workout. The final review allows set corrections before sliding to finish. Once the latest write is saved, an orange circle expands into the completion screen, which stays until Done returns to Today. Reduced motion uses a static completion state. Calendar activity and training totals live in Progress, where metric cards expand in place. Guides and workout options use single-scroll drawers. Rep counts follow the journal schema limit of 10,000.

Run and walk entries are recorded after the activity: duration is required, distance is optional. The web interface does not offer live GPS tracking or ask users to keep their screens awake. Existing GPS activity history remains readable. Run entries stay in the existing per-owner local storage.
