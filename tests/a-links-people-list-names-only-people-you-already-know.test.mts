// Weekly security audit, 2026-11-16 (first found 2026-11-13). A link's people
// list showed the name and photo of the account behind every email its owner
// typed. Anyone signed in can make a link and add any email, so any account
// could learn the name and photo behind an email, and whether it has an
// account at all. Measured with every migration in PGlite: a stranger's list
// returned the person's full name and photo, which a direct read refuses.
import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { emptyDatabase } from './an-empty-test-database.mts';
import { EVERY_TEAM_PAYS } from './every-team-pays.mts';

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
`;
const GRANTS = `
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
`;

const OWNER = '11111111-1111-1111-1111-111111111111';
const MATE = '22222222-2222-2222-2222-222222222222';
const STRANGER = '33333333-3333-3333-3333-333333333333';
let db: PGlite;

async function as(person: string, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${person}', false); set role authenticated;`);
  try { return await db.query<Record<string, unknown>>(sql, params); } finally { await db.exec('reset role;'); }
}
const rows = async (person: string, sql: string, params: unknown[] = []) => (await as(person, sql, params)).rows;

beforeAll(async () => {
  db = new PGlite(await emptyDatabase());
  await db.exec(SUPABASE_STAND_IN);
  await db.exec(migration);
  await db.exec(`insert into public.multiplayer_people (email) values ('*')`);
  await db.exec(EVERY_TEAM_PAYS);
  await db.exec(GRANTS);
  for (const [id, email, name] of [[OWNER, 'owner@a.test', 'Olive Owner'], [MATE, 'mate@a.test', 'Mo Mate'], [STRANGER, 'stranger@b.test', 'Sam Stranger']]) {
    await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`, [id, email, { full_name: name, avatar_url: `https://faces.test/${id}.jpg` }]);
  }
  const [team] = await rows(OWNER, `insert into public.teams (name, created_by) values ('A', $1) returning id`, [OWNER]);
  await as(OWNER, `insert into public.team_members (team_id, person_id, role) values ($1, $2, 'owner')`, [team.id, OWNER]);
  await as(OWNER, `insert into public.team_invites (team_id, email, invited_by) values ($1, 'mate@a.test', $2)`, [team.id, OWNER]);
  await as(MATE, `select public.accept_invite($1)`, [team.id]);
}, 60_000);
afterAll(() => db.close());

let files = 0;
async function linkWith(...emails: string[]) {
  files += 1;
  const [{ t }] = await rows(OWNER, `select public.share_file($1, $1, 'markdown', 'text/markdown', 'hi', 1, 'h1') as t`, [`notes-${files}.md`]) as { t: string }[];
  for (const e of emails) await rows(OWNER, `select public.set_file_link_person($1, $2, 'view')`, [t, e]);
  return rows(OWNER, `select email, name, avatar from public.file_link_people_of($1)`, [t]);
}

describe("a link's people list names only people you already know", () => {
  it('shows a stranger as the email you typed, the same as an email with no account', async () => {
    const list = await linkWith('stranger@b.test', 'nobody@b.test');
    expect(list).toEqual([
      { email: 'stranger@b.test', name: null, avatar: null },
      { email: 'nobody@b.test', name: null, avatar: null },
    ]);
  });

  it('still names a teammate, with their photo', async () => {
    const [mate] = await linkWith('mate@a.test');
    expect(mate).toEqual({ email: 'mate@a.test', name: 'Mo Mate', avatar: `https://faces.test/${MATE}.jpg` });
  });
});
