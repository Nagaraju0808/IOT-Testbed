# testbed/log — IoT Testbed Lab Log

A private website for the three-person IoT DDoS testbed team. It replaces
the team's two spreadsheets and contains **only their features**:

| Page | What it is for |
|---|---|
| **Today** | Main page during the 14-day run: today's planned activities with **Log it** (start time to the second), **End now** for timed ones, missed after 15 min, **Log unscripted event** (note required), "Day X of 14" |
| **Progress** | Per day planned / logged / missed; per activity type logged vs the target of 30 (smoke test: no target), with warnings |
| **Run Log** | Every event: date, start/end (IST, seconds), device codes, action, method, scripted, operator, schedule row, notes. Filters + Export CSV for labelling |
| **Daily Checklist** | Daily evidence items (Wi-Fi off, capture running, files corrected PASS/WARN/SKIP, drops, backup + where, unknown device, rain plate, soil pot …); day number from the run start |
| **Schedule** | The planned activities (weekday / Saturday / Sunday) stored in the database; every edit needs a reason and keeps the old values |
| **Captures** | Hourly capture files; upload `correction_summary.csv` to create/update one row per file |
| **Device Map** | Device codes used in the Run log; warns when the Device Tracker disagrees on IP or firmware |
| **Device Tracker** | *IoT DDoS Testbed — Device Tracker.xlsx* (linked to Device map codes) |
| **How to use** | Rules + the daily commands |

Every list has **Export CSV**. The run starts at the `benign_run.start`
setting (set it on the Today or Progress page).

Behind the scenes (no extra pages): sign-in for the team only, a History
tab on every row (who changed what, old → new), and "Show removed" +
Restore instead of permanent deletion.

| | |
|---|---|
| Frontend | React 19 + Vite + TypeScript + Tailwind CSS v4 |
| Backend | Supabase (PostgreSQL + Auth) with Row Level Security |
| Hosting | Vercel — https://iot-testbed-log.vercel.app (deploys on every push to `main`) |

## Development

```bash
npm install
cp .env.example .env.local      # VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm run dev                      # http://localhost:5173
npm run dev:preview              # http://localhost:5174 — sample data, no sign-in (local only, never in the build)
npm test                         # database + unit tests (no Supabase project needed)
npm run build
```

## Changing the reference content

The activity schedule is data: change it on the Schedule page (a reason is
required). Alexa queries, drop-down lists (actions, methods), checklist
items and how-to-use text live in `src/features/sheets/data.ts`. Edit,
commit and push.

## Project structure

```
src/features/sheets/     data.ts (sheet reference content), defs.tsx (page columns/fields), pages.tsx
src/features/resources/  generic list / detail / form used by every page
src/components/          UI kit + RecordHistory
src/hooks, src/services  auth, data access, CSV download
supabase/migrations/     database schema, security rules (apply in order)
scripts/provision-user.mjs  trusted account creation (service-role key, never in the browser)
tests/                   db/ (real Postgres via PGlite, incl. RLS), unit/, components/
```

Older tables from the first version (captures, attack runs, reports …)
are still in the database with their data, but are no longer shown.

See docs/SECURITY.md, docs/ACCOUNTS.md, docs/DEPLOYMENT.md and docs/TESTING.md.
