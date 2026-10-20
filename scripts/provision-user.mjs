#!/usr/bin/env node
/**
 * Trusted account provisioning (run by the lab admin on their own machine).
 *
 * Uses the Supabase SERVICE ROLE key, which bypasses RLS. Never commit it,
 * never put it in Vercel, never prefix it with VITE_.
 *
 * Usage (Node 20+):
 *   node --env-file=.env.admin scripts/provision-user.mjs list
 *   node --env-file=.env.admin scripts/provision-user.mjs add --email a@college.edu --name "A. Researcher" --initials AR --role research_lead
 *   node --env-file=.env.admin scripts/provision-user.mjs deactivate --email a@college.edu
 *   node --env-file=.env.admin scripts/provision-user.mjs reactivate --email a@college.edu
 *
 * .env.admin (git-ignored):
 *   SUPABASE_URL=https://<ref>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=<service role key>
 *   APP_URL=https://<your-app>.vercel.app      (used for the password-set link)
 *
 * "add" creates the auth user with a random password that is never shown,
 * adds the team_members row (the database refuses a 4th active member) and
 * emails a password-reset link so the person chooses their own password.
 */
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_URL } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (e.g. in a git-ignored .env.admin).');
  process.exit(1);
}
const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const [cmd, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1];

async function findUser(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main() {
  if (cmd === 'list') {
    const { data, error } = await admin.from('team_members').select('display_name, initials, role_label, email, active, created_at').order('created_at');
    if (error) throw error;
    console.table(data);
    return;
  }
  if (cmd === 'add') {
    const { email, name, initials, role } = args;
    if (!email || !name || !initials || !['research_lead', 'student_researcher'].includes(role)) {
      throw new Error('add needs --email --name --initials --role research_lead|student_researcher');
    }
    let user = await findUser(email);
    if (!user) {
      const { data, error } = await admin.auth.admin.createUser({ email, password: randomBytes(24).toString('base64url'), email_confirm: true });
      if (error) throw error;
      user = data.user;
      console.log(`Created auth user ${email}`);
    } else {
      console.log(`Auth user ${email} already exists; adding team membership.`);
    }
    const { error: mErr } = await admin.from('team_members').upsert({ user_id: user.id, display_name: name, initials: initials.toUpperCase(), role_label: role, email, active: true });
    if (mErr) throw mErr;
    const { error: rErr } = await admin.auth.resetPasswordForEmail(email, { redirectTo: `${APP_URL ?? 'http://localhost:5173'}/reset-password` });
    if (rErr) console.warn(`Membership added, but the password email failed: ${rErr.message}. Use "Forgot password?" on the login page.`);
    else console.log(`Membership added. A password-set email was sent to ${email}.`);
    return;
  }
  if (cmd === 'deactivate' || cmd === 'reactivate') {
    const user = await findUser(args.email ?? '');
    if (!user) throw new Error('No such user');
    const { error } = await admin.from('team_members').update({ active: cmd === 'reactivate' }).eq('user_id', user.id);
    if (error) throw error;
    if (cmd === 'deactivate') await admin.auth.admin.signOut?.(user.id).catch(() => {});
    console.log(`${args.email} ${cmd}d. (Their records and history are kept.)`);
    return;
  }
  console.log('Commands: list | add | deactivate | reactivate (see the header of this file).');
}

main().catch((e) => {
  console.error(`Error: ${e.message ?? e}`);
  process.exit(1);
});
