# Backup and recovery

There is **no automatic Google Drive integration**. Copying backups to the
restricted Drive folder (or another approved destination) is a manual step
done by the designated team member. Supabase Free does not include
automatic backups.

## Weekly procedure (≈10 minutes)

1. **App export** — Exports › *Download full backup*. This JSON contains every
   table (including Trash, link tables, device history, relabels, validation
   history and the full audit log), row counts, and the app shows its SHA-256.
2. **Database dump** (recommended, needs the database password and
   PostgreSQL client tools 15+ on the admin's machine):
   ```bash
   pg_dump "postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres" \
     --schema=public --format=custom --no-owner --file=iot-testbed_$(date +%F).dump
   ```
   (Copy the connection string from Supabase → Connect → Session pooler.)
3. **Verify**:
   ```bash
   node scripts/verify-backup.mjs iot-testbed-backup_<stamp>.json <sha256 shown in the app>
   pg_restore --list iot-testbed_<date>.dump > /dev/null && echo dump readable
   ```
4. **Copy** both files to the restricted backup folder. Do not share links.
5. **Record** it on the Backups page: scope, method, destination label,
   file names, SHA-256, status **Verified** and the verification notes.
   The Backups page and the dashboard show the latest verified backup.

Capture files (PCAP/PCAPNG) are backed up separately from the research SSD
according to the lab's storage policy; their checksums in the app let you
check copies with `node scripts/checksum.mjs <file>`.

## Recovery

**Full database restore (from the pg_dump)** into an empty Supabase project
whose migrations have been applied:

```bash
# data only, with restore mode so triggers keep original codes, timestamps and
# attribution and do not write new audit/history rows
PGOPTIONS="-c app.restore_mode=on" pg_restore --data-only --no-owner \
  --dbname="postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres" iot-testbed_<date>.dump
```

Then: re-create Auth users with the **same emails** using the provisioning
script is *not* enough on its own, because `team_members.user_id` references
`auth.users`. Restore `auth.users` as part of a full dump (`pg_dump` without
`--schema=public`) or, for a partial restore, create the users first and
update `team_members.user_id` accordingly before restoring data. Practise
this once on the development project and note the time it took.

`app.restore_mode` only takes effect on direct database connections without
a JWT user; it can never be enabled through the app.

**Single record:** use Trash › Restore. For a record changed by mistake,
the History tab shows every old value; re-enter it (with a reason).

**JSON export** is the human-readable, verifiable copy (for review,
spreadsheets and as evidence). It is not an automated restore path.
