# Testing

```bash
npm test          # everything (≈1 minute)
npm run test:db   # database + RLS tests only
npm run typecheck
```

No Supabase project or Docker is needed: `tests/db/harness.ts` loads every
migration into **PGlite** (real PostgreSQL compiled to WebAssembly) with
minimal stand-ins for Supabase's `auth` and `storage` schemas and the
`anon` / `authenticated` / `service_role` roles. Queries run as
`authenticated` with a JWT `sub` claim, exactly like PostgREST, so RLS
policies and triggers are exercised for real.

## What is covered

| Area | Tests |
|---|---|
| Unauthorised access | 4th (non-member) identity sees 0 rows in every table and cannot write; `anon` gets permission denied; members cannot change membership or call internal functions; max 3 members |
| Equal permissions | one member edits/submits another member's records |
| Attribution | creator/editor from the JWT, spoofing ignored, codes immutable |
| Soft delete / restore | no hard delete, no edits in Trash, audit `create → delete → restore` with actors |
| Audit log | append-only for members and admin; export events via `log_event` |
| Devices | reason required for firmware/IP/MAC/role changes, history rows, duplicate prevention, quantity validation |
| Daily report | one shared team report per date, any member edits/submits, `submitted_by`, overnight hours, submission requirements, restore conflict |
| Captures | duration, phase separation, duplicate filenames, checksum consistency, relabel reasons, stale reasons cannot be reused |
| Attack runs | phase rule, source links, status lifecycle, relabel after execution, isolation confirmer, audited links |
| Impact | missing ≠ zero, unit validation, experimental link |
| Clock | status derived only from measurement, unit conversion, threshold |
| RPC | atomic record + links, rollback on failure, RLS and allow-lists |
| Restore mode | only for trusted non-JWT connections |
| Storage | private bucket, generated names only, outsiders blocked |
| Unit | filename generation/validation/duplicates, CSV escaping + formula injection, chrony parsing, time zones, SHA-256 (multi-chunk) vs Node crypto, all 10 validation rules incl. exceptions, digest/weekly report content, schedule stats, form conversion, secret-key refusal, backup verifier |
| Component | login validation, invalid-login and session-expired messages, no sign-up link |

## Not automated (do manually, see DEPLOYMENT.md smoke test)

* Real Supabase Auth flows (password reset email, token refresh/expiry).
* Storage upload/download against a real bucket.
* Full click-through of every page with real data, and phone/tablet layouts
  beyond the login screen (checked manually in a browser at 375 px and
  1440 px). No browser end-to-end suite (Playwright) is included yet.
