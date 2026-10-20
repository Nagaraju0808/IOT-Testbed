# Deployment

Use **two Supabase projects** where practical: one for development/testing
(with the three test accounts plus a fourth unauthorised test account) and
one for production. Never test with real research data in development.

## 1. Supabase

1. Create a project (region close to the team). Save the database password
   in a password manager.
2. Apply the migrations **in order** (`supabase/migrations/*.sql`), either:
   * **CLI** (no Docker needed for pushing):
     ```bash
     npx supabase login
     npx supabase link --project-ref <project-ref>
     npx supabase db push
     ```
   * or **SQL editor**: paste each file in filename order and run it.
3. Check: Database → Tables shows RLS **enabled** on every table;
   Storage shows the private `research-files` bucket.
4. Configure Auth exactly as in docs/ACCOUNTS.md (sign-up OFF) and
   provision the three accounts.
5. Optional but recommended: Authentication → Emails → configure SMTP so
   password emails are reliable.
6. Settings to fill in from the app once signed in (**Settings** page):
   `clock.threshold_ms`, `schedule.start_date`; and on **Validation › Rules**:
   `min_source_nodes`, required tiers, `min_runs_per_tier`. They are left
   empty on purpose until the team supplies them.

## 2. Environment variables

| Variable | Where | Value |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local`, Vercel | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | `.env.local`, Vercel | anon / publishable key (safe in the browser, protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.admin` **only** | never in Vercel or the frontend |

## 3. Vercel

1. Import the **private** GitHub repository (Vercel → Add New → Project).
   Framework preset: Vite (`vercel.json` already sets build + headers + SPA
   rewrites).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for *Production*
   (production Supabase project) and *Preview* (development project).
3. Project → Settings → **Deployment Protection**: enable Vercel
   Authentication for previews (and production if available on your plan).
   Limit project members to the team.
4. After the first deploy, add the production URL to Supabase Auth
   (Site URL + `/reset-password` redirect).
5. Every push to `main` deploys production; other branches create previews.

## 4. Smoke test after each deployment

* Sign in with each of the three accounts; sign in with the fourth test
  account and confirm “Not authorised” with no data.
* Create a device, edit its firmware (reason required), check History.
* Create today's team report from one account and submit it from another.
* Move a record to Trash and restore it; confirm the Audit log entries.

## Current production setup (2026-10-20)

| | |
|---|---|
| App URL | https://iot-testbed-log.vercel.app |
| Vercel | team **IOTTESTBED**, project `iot-testbed-log`, deploys on every push to `main` |
| Deployment Protection | Vercel Authentication, *Standard* (previews + per-deployment URLs). The production domain is public but only shows the login page; data needs a team account (RLS). |
| Supabase | project `iot-testbed-log` (ref `pvdeuiuxoxyrbmxlumkq`), region ap-south-1 (Mumbai), Free plan |
| Database | migrations 0001–0008 applied through the Supabase connector. Their history names differ from the file names, so **do not run `supabase db push`** against this project without first aligning the history (`supabase migration repair`); apply new migrations in the SQL editor instead. |

Still to do in the Supabase dashboard (not possible through the connector):
* Authentication → Sign In / Providers → turn **"Allow new users to sign up" OFF**.
* Authentication → URL Configuration → Site URL `https://iot-testbed-log.vercel.app`; redirect URLs
  `https://iot-testbed-log.vercel.app/reset-password` and `http://localhost:5173/reset-password`.
