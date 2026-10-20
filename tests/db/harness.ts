/**
 * Database test harness.
 *
 * Runs the real migrations in supabase/migrations against PGlite (Postgres
 * compiled to WebAssembly) with minimal stand-ins for the parts of Supabase
 * the migrations depend on: the anon/authenticated/service_role roles,
 * auth.users + auth.uid(), and storage.buckets/objects.
 *
 * `asUser(id)` switches to the `authenticated` role with a JWT "sub" claim,
 * exactly how PostgREST runs queries for a signed-in user, so RLS policies
 * are evaluated for real.
 */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const USERS = {
  lead: '11111111-1111-4111-8111-111111111111',
  studentA: '22222222-2222-4222-8222-222222222222',
  studentB: '33333333-3333-4333-8333-333333333333',
  outsider: '44444444-4444-4444-8444-444444444444',
} as const;

const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    -- same definition Supabase uses
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
    name text, owner uuid default auth.uid()
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
`;

export type Db = PGlite & {
  asUser: (userId: string | null) => Promise<void>;
  asAdmin: () => Promise<void>;
};

export async function createTestDb(): Promise<Db> {
  const db = new PGlite() as Db;
  await db.exec(SUPABASE_STUBS);

  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase', 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.exec(readFileSync(join(dir, file), 'utf8'));
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
    }
  }

  db.asUser = async (userId) => {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [
      userId ? JSON.stringify({ sub: userId, role: 'authenticated' }) : '',
    ]);
    await db.exec('set role authenticated');
  };
  db.asAdmin = async () => {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  };

  // Provision three members + one unrelated Supabase identity.
  await db.exec(`
    insert into auth.users (id, email) values
      ('${USERS.lead}', 'lead@example.test'),
      ('${USERS.studentA}', 'a@example.test'),
      ('${USERS.studentB}', 'b@example.test'),
      ('${USERS.outsider}', 'outsider@example.test');
    insert into public.team_members (user_id, display_name, initials, role_label) values
      ('${USERS.lead}', 'Research Lead', 'RL', 'research_lead'),
      ('${USERS.studentA}', 'Student A', 'SA', 'student_researcher'),
      ('${USERS.studentB}', 'Student B', 'SB', 'student_researcher');
  `);
  return db;
}

/** Run a statement and return the error message (or null if it succeeded). */
export async function errorOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
