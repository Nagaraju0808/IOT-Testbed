# Testing

```bash
npm test          # everything
npm run test:db   # database + security rules only
npm run typecheck
```

`tests/db/harness.ts` loads every migration into **PGlite** (real PostgreSQL in
WebAssembly) with stand-ins for Supabase's `auth`/`storage` schemas and roles, and runs
queries as a signed-in user so Row Level Security is tested for real.

Covered: access for the 3 members vs an outsider and anon; equal rights; attribution;
soft delete/restore; append-only history; Device Tracker (S.No uniqueness, change history);
Device Map (unique, fixed codes); Run Log (event IDs, device-name lookup, unknown codes,
times, edits kept in history, no hard delete); Daily Checklist (one per date, allowed values);
CSV escaping; time zones; Alexa rotation; schedule slots; checks-done count; login screen.

Not automated: clicking through the pages with a real account (do this once after each
deploy: add a run-log row, edit it, check its History tab, fill today's checklist).
