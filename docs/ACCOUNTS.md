# Account provisioning (exactly three members)

Accounts are created by a **trusted administrative process**, never by public
sign-up. Do this on the lab admin's own computer.

1. In Supabase: **Authentication → Sign In / Providers → Email**, turn
   **“Allow new users to sign up” OFF**. Disable all other providers and
   anonymous sign-ins.
2. **Authentication → URL Configuration**: set *Site URL* to the production
   URL and add `<site>/reset-password` (and `http://localhost:5173/reset-password`
   for development) to the redirect URLs.
3. Create a git-ignored `.env.admin` in the project folder:
   ```
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service role key from Project Settings → API>
   APP_URL=https://<your-app>.vercel.app
   ```
4. Add the three members (real addresses are not stored in the repo):
   ```bash
   node --env-file=.env.admin scripts/provision-user.mjs add --email <lead email> --name "<Lead name>" --initials XX --role research_lead
   node --env-file=.env.admin scripts/provision-user.mjs add --email <student 1> --name "<Name>" --initials XX --role student_researcher
   node --env-file=.env.admin scripts/provision-user.mjs add --email <student 2> --name "<Name>" --initials XX --role student_researcher
   node --env-file=.env.admin scripts/provision-user.mjs list
   ```
   Each person receives an email to choose their own password (at least 12
   characters). No password is ever printed or stored in the repo.
5. The database refuses a fourth active member. To replace someone:
   `deactivate --email <old>` then `add` the new person. Deactivated members
   keep their attribution and history but lose all access.

**Role labels** (`research_lead`, `student_researcher`) are descriptive only.
All active members have identical permissions.
