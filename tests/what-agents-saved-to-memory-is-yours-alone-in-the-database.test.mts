// WHAT YOUR AGENTS SAVED TO MEMORY IS YOURS ALONE IN THE DATABASE.
//
// Memories moved from one computer's folders into the account
// (20261128000000_agent_memories_follow_the_account.sql), and they hold what a
// person corrected and what they keep private, so no teammate, stranger or
// signed-out visitor may read or change them. Measured as the phone tables
// are: every migration in order in PGlite, with the pre-2025 Supabase default
// grants on, trying each door as the owner, a stranger and nobody.
import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { emptyDatabase } from './an-empty-test-database.mts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'cloud/supabase/migrations');
const migration = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => fs.readFileSync(path.join(migrationsDir, f), 'utf8')).join('\n');

const SUPABASE_STAND_IN = `
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create role authenticated;
create role anon;
create role service_role;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated;
`;
const GRANTS = `
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
`;

const OWNER = '11111111-1111-1111-1111-111111111111';
const STRANGER = '22222222-2222-2222-2222-222222222222';
const PROJECT = 'git:github.com/acme/app';
let db: PGlite;

async function as(person: string | null, sql: string, params: unknown[] = [], role = 'authenticated') {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${person ?? ''}', false); set role ${role};`);
  try { return await db.query<Record<string, unknown>>(sql, params); } finally { await db.exec('reset role;'); }
}
const rows = async (person: string | null, sql: string, params: unknown[] = [], role?: string) => (await as(person, sql, params, role)).rows;
const refused = async (person: string | null, sql: string, params: unknown[] = [], role?: string) => {
  try { await as(person, sql, params, role); return false; } catch { return true; }
};
const save = (person: string, name: string, body: string | null, project = PROJECT) => as(person,
  `insert into public.agent_memories (project, name, body) values ($1, $2, $3)
   on conflict (owner, project, name) do update set body = excluded.body`, [project, name, body]);

beforeAll(async () => {
  db = new PGlite(await emptyDatabase());
  await db.exec(SUPABASE_STAND_IN);
  await db.exec(migration);
  await db.exec(GRANTS);
  for (const [id, email] of [[OWNER, 'owner@example.com'], [STRANGER, 'stranger@example.com']]) {
    await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), '{}')`, [id, email]);
  }
}, 60_000);
afterAll(() => db.close());

describe('a memory file', () => {
  it('is one row per project and name, written again in place, and can be marked deleted', async () => {
    await save(OWNER, 'MEMORY.md', '- one\n');
    await save(OWNER, 'MEMORY.md', '- one\n- two\n');
    await save(OWNER, 'old.md', null);
    expect(await rows(OWNER, `select name, body from public.agent_memories order by name`)).toEqual([
      { name: 'MEMORY.md', body: '- one\n- two\n' },
      { name: 'old.md', body: null },
    ]);
  });

  it('carries the database\'s time, whatever time the computer sent', async () => {
    await as(OWNER, `insert into public.agent_memories (project, name, body, updated_at) values ($1, 'clock.md', 'x', '2001-01-01')`, [PROJECT]);
    const [{ year }] = await rows(OWNER, `select extract(year from updated_at)::int as year from public.agent_memories where name = 'clock.md'`);
    expect(year).toBeGreaterThan(2001);
  });

  it('is read, changed and deleted by nobody else', async () => {
    await save(OWNER, 'private.md', 'mine\n');
    expect(await rows(STRANGER, `select * from public.agent_memories`)).toEqual([]);
    await as(STRANGER, `update public.agent_memories set body = 'theirs'`);
    await as(STRANGER, `delete from public.agent_memories`);
    expect(await rows(OWNER, `select body from public.agent_memories where name = 'private.md'`)).toEqual([{ body: 'mine\n' }]);
    expect(await refused(STRANGER, `insert into public.agent_memories (owner, project, name, body) values ($1, $2, 'planted.md', 'x')`, [OWNER, PROJECT])).toBe(true);
    expect(await refused(null, `select * from public.agent_memories`, [], 'anon')).toBe(true);
  });

  it('refuses a name that is not a markdown file in the folder, and a body too big to be a memory', async () => {
    for (const name of ['../escape.md', '.hidden.md', 'notes.txt', 'a/b.md', '']) {
      expect(await refused(OWNER, `insert into public.agent_memories (project, name, body) values ($1, $2, 'x')`, [PROJECT, name])).toBe(true);
    }
    expect(await refused(OWNER, `insert into public.agent_memories (project, name, body) values ($1, 'big.md', $2)`, [PROJECT, 'x'.repeat(400_001)])).toBe(true);
  });
});

describe('a database that already ran this file', () => {
  it('runs it again without complaint', async () => {
    const file = fs.readdirSync(migrationsDir).find((f) => f.includes('agent_memories'))!;
    await db.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
  });
});
