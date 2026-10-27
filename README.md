# testbed/log — IoT Testbed Lab Log

A private website for the three-person IoT DDoS testbed team. It replaces
the team's two spreadsheets and contains **only their features**:

| Page | Spreadsheet it replaces |
|---|---|
| **Today** | Today's slots from the Weekly schedule, the next Alexa queries, today's run-log count and checklist status |
| **Run Log** | *Benign_Activity_Schedule_and_Run_Log.xlsx* › Run log (one row per event) |
| **Daily Checklist** | › Daily checklist (Done / Not done / Issue, rows today and checks done are calculated) |
| **Schedule** | › Weekly schedule + Alexa queries |
| **Device Map** | › Device map (the codes used in the Run log) |
| **Device Tracker** | *IoT DDoS Testbed — Device Tracker.xlsx* |
| **How to use** | › How to use + the daily commands |

Every page has **Download CSV** with the spreadsheet's column order.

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

The weekly schedule, Alexa queries, drop-down lists (actions, methods),
checklist items and how-to-use text live in
`src/features/sheets/data.ts`. Edit, commit and push.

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
