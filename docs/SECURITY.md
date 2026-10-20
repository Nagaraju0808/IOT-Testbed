# Security and confidentiality

The research must stay confidential until the patent process allows
disclosure. Protection comes from **authentication + database Row Level
Security**, not from hiding the website.

## Access model

| Who | What they can do |
|---|---|
| Not signed in (`anon`) | Nothing. No table, function or storage object is granted. |
| Signed in, **not** in `team_members` (e.g. any other Supabase identity) | Zero rows everywhere, all writes rejected. The app shows “Not authorised”. |
| Active team member (max 3) | Equal rights: read, create, edit, soft-delete and restore every research record. |
| Service role (admin scripts only) | Provision/deactivate members, retention purge, restores. Never in the browser. |

* `public.is_team_member()` (SECURITY DEFINER) checks for an active
  `team_members` row for `auth.uid()`. Every policy uses it.
* Research tables: SELECT / INSERT / UPDATE only — no DELETE privilege.
  “Delete” sets `deleted_at` (Trash); restore clears it.
* Link tables: SELECT / INSERT / DELETE (unlinking is audited).
* History tables (`audit_log`, `device_changes`, `record_relabels`,
  `validation_rule_versions`): SELECT only. Rows are written by
  SECURITY DEFINER triggers. `audit_log` UPDATE is blocked for everyone;
  DELETE only via `purge_audit_before()` run with the service role.
* Attribution (`created_by`, `updated_by`, `deleted_by`, `submitted_by`,
  `checksum_checked_by`, `isolation_confirmed_by`) is set by triggers from
  the JWT, so it cannot be spoofed from the client.
* `team_members` cannot be changed from the app. No member is “more
  equal” inside the app; `role_label` is descriptive only.
* Internal helper functions are not executable over the API; only
  `is_team_member`, `log_event`, `save_record` (SECURITY INVOKER, so RLS
  applies) and `restore_mode` are granted.

## Keys and secrets

* The browser only gets `VITE_SUPABASE_URL` and the **anon/publishable**
  key. The app refuses to start if a service-role/secret key is configured.
* The service-role key lives only in a git-ignored `.env.admin` on the lab
  admin's machine. Never commit it, never put it in Vercel, never prefix
  it with `VITE_`. If it leaks, rotate it in the Supabase dashboard.
* `.env*` files, backups and PCAP files are in `.gitignore`. Source maps
  are not shipped.

## Storage

Bucket `research-files` is **private** (no public URLs), 10 MB limit,
allow-listed types (images, PDF, text, Markdown, CSV, JSON). Object names
are generated (`<table>/<record-id>/<uuid>.<ext>`). Files are opened via
5-minute signed URLs. PCAP/PCAPNG uploads are rejected.

## Website exposure

* `noindex` meta tag, `X-Robots-Tag` header and `robots.txt` discourage
  indexing — **this is not access control**.
* `vercel.json` sets CSP, `X-Frame-Options: DENY`, HSTS, `nosniff`,
  `Referrer-Policy: no-referrer`, `Permissions-Policy`.
* A Vercel URL can be discovered or shared. The built JavaScript contains
  no research data or secrets, but to hide even the login page enable
  **Vercel Deployment Protection** (Project → Settings → Deployment
  Protection → Vercel Authentication) for preview deployments, and for
  production if your plan allows it. Restrict Vercel project membership
  to the team.
* A private GitHub repository does **not** make the deployed site private.

## Free-tier implications (check current provider docs)

* **Supabase Free**: projects are paused after a period of inactivity
  (about a week) and must be resumed from the dashboard; database/storage
  size and bandwidth are limited; automatic daily backups and point-in-time
  recovery are paid features — hence the manual weekly backup procedure in
  docs/BACKUP.md; the default email sender is rate-limited (configure SMTP
  for reliable password emails).
* **Vercel Hobby**: intended for non-commercial use; Deployment Protection
  options are more limited than on paid plans.
* Neither free tier guarantees permanent availability.

## Audit retention

Audit events are kept for the life of the project plus the period required
by the institution. Removing them requires an explicit, documented service-
role call to `public.purge_audit_before(<timestamp>)` after a backup has
been verified; it cannot be done from the app.
