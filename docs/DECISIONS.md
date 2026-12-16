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
  install never overwrites real edits. Pull pages of 1000: only the first page overlaps 5 s, so big imports can't stall. The project URL + public anon key are entered in the app, not in code.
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
- Cardio is **not part of workouts**: it has its own tracker (below). It can still be added to a workout by hand.

## Bodyweight workouts (do-anywhere; "micros" in the code)
- Purpose: a **minimum** on days when the gym or a full workout isn't happening. 1–3 bodyweight moves, no equipment, any number a day.
- Own store (`micros`), **separate from gym sessions**: never counts for the Lift goal, split rotation, PRs, comebacks or weight suggestions.
- Today shows one suggestion with one-tap **Did it** and **Swap**; it moves on after each one logged. `#/micro` has all quick picks and build-your-own.
- One usual amount per move (synced meta `microAmounts`), changed by hand. No automatic progression: the point is showing up.
- **Bodyweight workout goal** (id `goal-move`, auto `'bodyweight'`, 3×/week): done only by these. Was "Move", which any workout ticked.
- XP: +5 each, **first 3 a day only**, so micros never beat a real workout. Extras still count toward the Anywhere Athlete badge.

## Cardio (`#/cardio`, card on Today)
- Its own tracker and its own goal (auto `'cardio'`, 3×/week). Lifting, bodyweight and cardio goals each only count their own kind.
- Stored as a finished session with `kind: 'cardio'` and one entry, so history, per-exercise progress and the miles badge keep working,
  but never shown or counted as a workout. Cardio inside older workouts still appears in the cardio history.
- Seed v5 removed cardio exercises from all workout templates.

## Long-term goals (`#/big`, card on Today)
- **1000 lb club**: heaviest weight actually lifted (≥ 1 working rep) on squat + bench + deadlift, added together. Uses **all history**, unlike
  XP/badges, because it's a real-life number. Estimated one-rep max (last 90 days, sets ≤ 10 reps) is shown as "recent strength" but never counts.
- **Body weight under 200 lb**: judged on the **7-day average**, so one light morning doesn't count. Progress runs from the average on the XP start date.
  Pace = last 4 weeks of weigh-ins. Losing over 1% a week shows a gentle warning, because it works against the lifting goal.
- Targets are editable (synced meta `bigGoals`). One weigh-in per day (store `weights`, id `w:DATE`).
- **Renpho**: no official automatic route was found, and a web app can't read the phone's health data. So: manual entry, or import Renpho's CSV
  (file picker, or Android Share menu via `share_target` in the manifest + `sw.js`). `renpho.js` finds columns by name and accepts many date styles,
  because the exact export format wasn't confirmed. Import always shows a preview. First weigh-in of a day wins; deleted weigh-ins stay deleted.
  Never ask for or store the Renpho password.
- XP: +100 per 25 lb of *new* lifting total and per 5 lb the average drops (each step once), +500 for reaching a goal.

## Calendar
- Two views, toggled in the header: **Month** and **Details**. Both are the **same month grid** (a list was tried and rejected);
  Details puts each day's contents in its cell: exercises, cardio, bodyweight workouts, goal icons, weigh-in and XP.
  Phones show clipped names with the top weight; screens ≥ 900 px use the full width and show every set, moves and notes.
- The choice is remembered per device (localStorage, not synced). Goals a workout completed automatically are left out.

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
XP is **calculated from your data**, never stored, so it can't drift between devices and edits/backfills just work.
| Earns | XP |
|---|---|
| Goal hit for a day | +10 |
| Weekly target met (per goal, per week) | +50 |
| Lifting workout logged | +25 (a workout with no lifting +15) |
| Bodyweight workout (first 3 a day) | +5 |
| Cardio logged (once a day) | +15 |
| Long-term goal milestone / goal reached | +100 / +500 |
| New top working weight on a lift (not the first time you log it) | +40 |
- A **limit goal with no limit set** is tracking-only and earns nothing.
- Archived goals keep the XP they earned.
- **Levels**: level L → L+1 costs 100 + 50·(L−1) XP. A title every 5 levels.
- **Imported sheet history counts toward XP/level** (your starting level), but **not toward points**.
- **Fresh start (start date):** XP, level, points and badges count only activity on or after the start date — synced meta `gameStart`, default `GAME_START` = 2026-12-07 in `xp.js` (a code constant, so devices can't disagree before they sync). Settings → "Start fresh from today" moves it later. Older history still drives the calendar, charts, goal streaks and weight suggestions, and still sets the bar for "new top weight" (so the first workout after a reset isn't all PRs). Weekly targets only count days from the start. Purchases dated before the start don't count against points. The level-up and badge "seen" markers store the start date and reset quietly when it changes.
- **Points** = XP earned since the start date − points spent. Spending never lowers XP or level.
- **Shop**: you create rewards (name, icon, price). Buying one records a purchase; purchases can be undone.
- **Reward direction**: no fitness-gear rewards, and no rewards that cost real money until the app has a
  savings/spending tracker (future conversation). Favor time/permission, hobby, social and in-app rewards.

## Badge cabinet (achievements)
- **Free** — never bought, never worth points or XP. Pure achievement tracking.
- Calculated from logged data (like XP), so sheet history counts and every badge knows the date it was earned.
- Grouped in **families with tiers** (Bronze → Silver → Gold → Platinum → Diamond…). Locked tiers show progress
  ("37 / 50 workouts") so the next one is always visible.
- Families: workouts logged, lift-week streak, perfect weeks (every goal's weekly target), new top weights,
  bench / deadlift / squat weight clubs, total weight moved, cardio miles, kickboxing, leg days, goal days,
  lifting total (1000 lb club), weight lost, level reached, bodyweight workouts, comebacks (a workout after 14+ days off), full-split weeks (all 4 splits in one week).
- New unlocks pop up once. The first time, existing history is summarized in one popup instead of a flood.

## Rest timer (Phase 2)
- Starts automatically when a set is checked off. Default rest: 150 s if the lift's min reps ≤ 7 (bench, deadlift, squat…), 60 s if min reps ≥ 12,
  otherwise 90 s; warm-ups 45 s. Each exercise can override it.
- Vibrates + beeps when done (only while the app is open — phones don't let web apps buzz from the background).
- The screen stays on during a workout.

## Phases
- **Phase 1 (built)**: goals + weekly targets/streaks, workout logger with templates + progression, calendar, per-lift progress, sheet history import, backup export.
- **Phase 1b (built)**: Supabase sync phone ↔ PC.
- **Phase 2 (building)**: XP/levels, rewards shop, rest timer.
- **Phase 2b**: daily reminder notification (needs a small Supabase push function; only if forgetting to log turns out to be a problem).
- **Later**: nutrition beyond yes/no or a single number.
