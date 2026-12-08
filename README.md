# Fitness Tracker

Personal accountability + fitness tracker. Plain HTML/CSS/JS, no build step, no dependencies.
Design rules and the progression system: [docs/DECISIONS.md](docs/DECISIONS.md).

## Run it on this PC

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory "D:\Claude Stuff\Fitness Tracker"
```

Then open http://localhost:8765 in Chrome or Edge. Click the install icon in the address bar to get it as an app.

## Tests

With the server running, open http://localhost:8765/tests/ (progression + streak rules).

## Old sheet history

```powershell
python tools/import_sheet.py
```

Re-downloads the Google Sheet and rebuilds `data/history.json`. In the app (PC copy): Settings → Import sheet history.
`data/` and the importer script hold personal details, are git-ignored, and only exist on the PC.

## Layout

| Path | What |
|---|---|
| `js/progression.js` | Double-progression engine (targets, weight jumps, stalls) |
| `js/goals.js` | Goal success, weekly targets, week streaks |
| `js/seed.js` | Default exercises (rep ranges, jumps), templates, goals |
| `js/db.js` | On-device storage (IndexedDB), backup export/import |
| `js/views/` | Screens: Today, Workout, Calendar, Progress, Settings |
| `tools/import_sheet.py` | Parses the old Google Sheet into app data (local only) |
| `js/sync.js` | Phone ↔ PC sync through Supabase |
| `docs/supabase.sql` | Database setup to paste into Supabase |
| `tools/make_icons.py` | Generates the app icons |
| `sw.js` | Offline support. Bump `VERSION` after changes |
