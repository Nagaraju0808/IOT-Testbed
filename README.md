# testbed/log — IoT Testbed Management System

A private web app for a three-person research team running IoT network
experiments (benign traffic capture, controlled DDoS experiments in an
isolated testbed, dataset generation, paper preparation). It replaces
spreadsheets with one audited record of devices, daily reports,
configuration changes, packet captures, attack runs, device impact, clock
checks, problems, decisions and the eight-week plan.

> **This is a record-keeping tool.** It cannot start, schedule or send any
> network traffic, and it never stores PCAP/PCAPNG files (those stay on the
> research SSD; the app stores their metadata and checksums).

| | |
|---|---|
| Frontend | React 19 + Vite + TypeScript + Tailwind CSS v4, React Router, TanStack Query, Recharts |
| Backend | Supabase (PostgreSQL, Auth, private Storage) — all rules enforced in the database with RLS and triggers |
| Hosting | Vercel (static build from the private GitHub repo) |
| Tests | Vitest: database/RLS tests on PGlite (real Postgres in WebAssembly), unit and component tests |

## Quick start (development)

```bash
npm install
cp .env.example .env.local      # then fill in VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm run dev                      # http://localhost:5173
npm test                         # all tests (no Supabase project needed)
npm run build                    # typecheck + production build
```

You need a Supabase project with the migrations applied and accounts
provisioned before you can sign in — see **docs/DEPLOYMENT.md** and
**docs/ACCOUNTS.md**.

## Key rules (enforced by the database, not just the UI)

* Exactly three authorised members (max 3 active), all with **equal rights**.
  No public sign-up. Any other Supabase identity sees **zero rows**.
* Every record stores creator, last editor, timestamps and Trash metadata.
  Records are **soft-deleted** to Trash and can be restored; hard delete is
  not permitted for app users.
* An **append-only audit log** records create / update (old → new) /
  delete / restore / link / unlink / export / validation / backup events.
* The **daily report is one shared team report per date** — any of the
  three members can start, edit and submit it; who did what is kept in the
  history.
* Phase A is benign-only; attack captures/runs need a phase that allows them.
* Experimental conditions of captures and executed runs cannot be
  changed without a written reason; the old/new values are kept.
* Clock-check status is derived only from a measured offset and a
  threshold. Impact metrics that were not measured have **no value**
  (never 0).
* Checksums are only “verified” when computed from the actual file
  (in-browser, nothing uploaded); pasted values are “recorded”.

## Project structure

```
src/
  components/      shared UI (ui/ kit, RecordHistory, AttachmentsPanel)
  features/        one folder per module: def.tsx (fields/columns) + custom forms/pages
    resources/     generic list / detail / form framework used by most modules
    validation/    methodology validation engine (pure) + page
    exports/       digest / weekly report builders + exports page
  hooks/           auth, data and lookup hooks
  layouts/         sidebar + header layout
  lib/             Supabase client, environment checks
  pages/           route-level pages
  services/        data access (api.ts), exports, storage, error messages
  types/           row types matching the SQL
  utils/           filenames, CSV, time zones, clock offsets, SHA-256
supabase/migrations/   schema, triggers, RLS, storage, RPC (apply in order)
scripts/               admin tools: provision-user, checksum, verify-backup
tests/                 db/ (PGlite + RLS), unit/, components/
docs/                  security, accounts, deployment, backup, testing, checklist
```

**Adding a field:** add the column in a new migration, add it to the type
in `src/types/db.ts`, then add a field entry in the module's `def.tsx`.
The generic form, detail page, history and exports pick it up.

## Documentation

* [docs/SECURITY.md](docs/SECURITY.md) — access model, RLS, confidentiality, free-tier caveats
* [docs/ACCOUNTS.md](docs/ACCOUNTS.md) — provisioning the three accounts
* [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Supabase + Vercel setup, environment variables
* [docs/BACKUP.md](docs/BACKUP.md) — weekly backup, verification, recovery
* [docs/TESTING.md](docs/TESTING.md) — what is tested and how
* [docs/CHECKLIST.md](docs/CHECKLIST.md) — feature checklist (verified / untested / outstanding)
