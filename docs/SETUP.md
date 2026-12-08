# Setting up phone ↔ PC sync

About 10 minutes, once. You only create one account (Supabase). Hosting uses your existing GitHub.

## 1. Create the Supabase project (free)

1. Go to https://supabase.com → **Start your project** → sign up (GitHub login works).
2. **New project**. Name: `fitness-tracker`. Set a database password (save it in your password manager — the app never needs it). Pick the region closest to you. Free plan.
3. Wait ~1 minute for it to finish setting up.

## 2. Create the database table

1. Left sidebar → **SQL Editor** → **New query**.
2. Open `docs/supabase.sql` from this project, copy all of it, paste, click **Run**. You should see "Success. No rows returned".

## 3. (Recommended) Skip the confirmation email

Left sidebar → **Authentication** → **Sign In / Providers** → **Email** → turn off **Confirm email** → Save.
(If you leave it on, you'll just click a link in an email once after creating your account.)

## 4. Copy the two values the app needs

Left sidebar → **Project Settings** → **Data API** (or **API**):
- **Project URL** — looks like `https://abcd1234.supabase.co`
- **anon public** key (may be called *publishable*) — a long string. This key is designed to be public; your rows are locked to your login.

Never paste the **service_role** / **secret** key anywhere.

## 5. Connect each device

Order matters for the first time only:

1. **PC copy with your sheet history** (`http://localhost:8765`): Settings → **Phone ↔ PC sync** → paste URL + key → Save →
   **Create account** with your email and a password. Your 117 imported workouts upload.
2. **Phone**: open the hosted app link in Chrome → Settings → sync → paste the same URL + key → **Sign in** (same email/password).
   Then Chrome ⋮ menu → **Add to Home screen / Install app**.
3. **PC hosted copy** (optional, nicer than localhost): open the hosted link in Chrome/Edge → same as the phone → click the install icon in the address bar.

Each device keeps a full copy and works offline; changes sync within a few seconds when online.

## If something goes wrong

- Settings → Phone ↔ PC sync shows the last problem in red.
- "Invalid login credentials" → wrong email/password, or the confirmation email hasn't been clicked yet (step 3).
- Settings → **Export backup** still works any time as an extra safety net.
