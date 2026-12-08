# Fitness Tracker — Decisions

Personal accountability + fitness app for one person. No users, no monetization.
Replaces an old Google Sheet tracker. Read this first before changing anything.

## Platform
- **Installable web app (PWA)**, plain HTML/CSS/JS, no build step, no dependencies.
  Runs on Android (install from Chrome → "Add to Home screen") and PC (Chrome/Edge → install).
- **Local-first**: all data lives on the device (IndexedDB) so the gym's bad signal never matters.
- **Sync**: Supabase free tier, plain `fetch` (no SDK). One `records` table (see `docs/supabase.sql`),
  row-level security so only the signed-in user sees their rows. Newest edit wins per record (`updatedAt`).
  Deletes are soft (`deleted: true`) so they sync. Default data is seeded with `updatedAt: 1` so a fresh
  install never overwrites real edits. The project URL + public anon key are entered in the app, not in code.
- **Hosting**: GitHub Pages (public repo = code only). Personal data (`data/`) and the sheet importer
  are git-ignored and stay on the PC. Sheet history reaches the phone through sync.
- Weeks start **Sunday** (matches the sheet).
- Units: **lb**. Kettlebells logged in pood/kg are converted (1 pood = 16 kg ≈ 35.3 lb).

## Goals
- Three goal types:
  - **Check** — done / not done (e.g. "Creatine + protein").
  - **Count** — reach at least N (e.g. "Daily pushups ≥ 10").
  - **Limit** — stay at or under N (e.g. "Soda ≤ 1"). Logging a number is still required to count.
- Every goal has a **days-per-week target** (e.g. lift 4×/week, protein 6/7). No brittle daily streaks.
- **Streak = consecutive weeks the target was hit.** The current week is "in progress" and never breaks a streak.
- A goal can be **auto**: "Lift" is satisfied by logging a workout that day.

## Workouts
- Templates = the split from the Resources tab (Chest/Triceps, Back/Biceps, Shoulders, Leg Day), Gym and Home versions.
- Starting a workout prefills every exercise with the **suggested target** and shows **last session**.
- Sets can be marked **warm-up**; warm-ups never count for progression or records.
- Cardio (treadmill, row machine, stairmaster, air bike) logs minutes / miles / calories, no progression.

## Progression: double progression (approved 2026-12-07)
Each lift has: **rep range** (min–max), **working sets**, and a **weight jump** (or a list of available weights, e.g. kettlebell sizes).
1. App suggests a target (weight + reps per set).
2. Log what you actually did.
3. If every working set hit its target → next time each set's target = what you did + 1 (capped at max). Uneven reps (9, 8, 8) are fine.
4. When every working set reaches the **top** of the range → next time weight goes up one jump, reps reset to the **bottom**.
5. Miss → repeat the same target. Nothing resets.
6. Miss the same target **3 sessions in a row** → lift is **stalled**: app suggests dropping ~10% and building back up.
Default ranges: heavy compounds 4–7 / 5–8, presses & rows 7–12, arms 8–12, small shoulder moves 12–20, calves 10–15.

## Rewards (Phase 2) — both styles, revisit if one feels flat
- XP + levels for completed goals, workouts, and PRs (bonus XP for a new top weight).
- Points shop: you set real-world rewards and their prices.

## Phases
- **Phase 1 (now)**: goals + weekly targets/streaks, workout logger with templates + progression, calendar, per-lift progress, sheet history import, backup export.
- **Phase 1b (built)**: Supabase sync phone ↔ PC.
- **Phase 2**: XP/levels, rewards shop, rest timer, daily reminder notification.
- **Later**: nutrition beyond yes/no or a single number, body weight trend.
