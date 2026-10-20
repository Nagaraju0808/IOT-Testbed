# Feature checklist

Legend: **✅ Verified** = automated tests pass (database tests run the real
migrations on Postgres) · **🟡 Built, not verified end-to-end** = code and
type-check pass, renders, but not yet exercised against a live Supabase
project · **⬜ Outstanding** = not done / needs the team's input.

> No live Supabase project has been connected yet, so no screen except the
> login page has been seen with real data. Run the smoke test in
> DEPLOYMENT.md once the project exists.

## Modules

| Module | Status | Notes |
|---|---|---|
| A Auth & permissions | ✅ DB rules · 🟡 UI | RLS, equal rights, max 3, no sign-up, attribution, soft delete, audit verified. Login/session-expiry/unauthorised screens built; login form component-tested. |
| B Dashboard | 🟡 | All widgets built from live queries; recorded status clearly labelled as not live. |
| C Daily report | ✅ DB · 🟡 UI | **One shared team report per date**, any member edits/submits. Nine sections, links, auto hours, completeness, unsaved-changes guard. No autosave (manual “Save draft”). |
| D Device inventory | ✅ DB · 🟡 UI | History with reasons, duplicates prevented, related captures/runs. |
| E Config change log | 🟡 | Timezone stored, related capture/run, verification, attachments. |
| F Capture log | ✅ DB · 🟡 UI | Phase rules, relabel reasons, checksum states, local SHA-256 (unit-tested), device links. |
| G Attack runs | ✅ DB · 🟡 UI | Lifecycle, isolation confirmer, relabel guard, planned vs observed. No execution features. |
| H Device impact | ✅ DB · 🟡 UI | Missing ≠ 0, unit validation, device capabilities, baseline vs experimental table. |
| I Clock sync | ✅ DB · 🟡 UI | chrony parser tested; latest per machine + trend chart. |
| J Problems & decisions | 🟡 | Resolution rule verified in DB; digest inclusion flag. |
| K Eight-week schedule | 🟡 | Stats unit-tested; placeholders only (no invented plan). |
| L Methodology validation | ✅ engine · 🟡 UI | 10 rules, versions, exceptions, snapshots. |
| M Capture naming | ✅ | Pattern, validation, duplicates, copy button. |
| N Exports & reporting | ✅ builders · 🟡 UI | CSV (escaping + formula-injection guard tested), JSON, digest, weekly report, audited exports. |
| O Attachments | ✅ policies · 🟡 UI | Private bucket, generated names, signed URLs, PCAP rejected. |
| P Search, filters, mobile | 🟡 | Global search, per-module filters, responsive tables; login checked at 375 px and 1440 px only. |
| Q Trash, history, audit | ✅ DB · 🟡 UI | Cross-table Trash, history tabs, audit filters + export. |
| R Backup & recovery | ✅ verifier · 🟡 procedure | Full JSON export + verify script tested; pg_dump/restore documented, **not yet practised**. |

## Database & security

| Item | Status |
|---|---|
| RLS on every table, anon denied, non-member denied | ✅ |
| No DELETE for research tables; append-only audit/history | ✅ |
| Private storage bucket + policies | ✅ (on stub storage schema; confirm on real project) |
| Service-role key never in frontend (startup check) | ✅ |
| CSP / noindex / security headers (`vercel.json`) | 🟡 not yet deployed |
| Vercel Deployment Protection | ⬜ enable in Vercel settings |
| Supabase sign-up disabled | ⬜ set in dashboard (config.toml covers local only) |

## Outstanding — needs the team

* Create the Supabase project(s), apply migrations, provision the three real
  accounts (docs/ACCOUNTS.md) and a fourth unauthorised test account.
* Connect the private repo to Vercel and set environment variables.
* Supply: clock-offset threshold, minimum source nodes, planned intensity
  matrix / runs per tier, eight-week milestones and start date, real
  device inventory.
* Run the smoke test, then a first weekly backup and a practice restore.

## Known limitations

* No live device monitoring (by design; statuses are recorded).
* No automatic Drive backup (manual, documented).
* Large JS bundle (~350 kB gzipped); fine for three users, can be code-split later.
* No browser end-to-end test suite yet; multi-page flows are verified manually.
* “Contributors” on a report lists the creator, last editor and submitter; intermediate editors are visible in the report's full history.
