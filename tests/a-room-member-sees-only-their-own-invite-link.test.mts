// Weekly security audit, 2026-11-16. Every member of a room could read every
// member's live invite link from the room_links table, though the app only
// ever hands a member their own. Removing someone revokes only the links they
// made, so a member who copied the owner's link before being removed walked
// back in with it and read the room again. Measured with every migration in
// PGlite: the removed member's join succeeded and the room's messages showed.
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
const MEMBER = '22222222-2222-2222-2222-222222222222';
const GUEST = '33333333-3333-3333-3333-333333333333';
let db: PGlite;
let room = '';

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
  for (const [id, email, name] of [[OWNER, 'owner@a.test', 'Owner'], [MEMBER, 'member@a.test', 'Member'], [GUEST, 'guest@b.test', 'Guest']]) {
    await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`, [id, email, { full_name: name }]);
  }
  [{ r: room }] = await rows(OWNER, `select public.create_room('Plans') as r`) as { r: string }[];
}, 60_000);
afterAll(() => db.close());

describe("a room member sees only their own invite link", () => {
  it("a member reads their own link and not the owner's", async () => {
    const [{ t: owners }] = await rows(OWNER, `select public.room_link($1) as t`, [room]) as { t: string }[];
    await rows(MEMBER, `select public.join_room_by_link($1)`, [owners]);
    const [{ t: mine }] = await rows(MEMBER, `select public.room_link($1) as t`, [room]) as { t: string }[];
    const seen = (await rows(MEMBER, `select token from public.room_links where room_id = $1`, [room])).map((r) => r.token);
    expect(seen).toEqual([mine]);
  });

  it('the owner still reads every link to the room, and turns them all off', async () => {
    const all = await rows(OWNER, `select token from public.room_links where room_id = $1 and revoked_at is null`, [room]);
    expect(all).toHaveLength(2);
    await rows(OWNER, `select public.revoke_room_link($1)`, [room]);
    expect(await rows(OWNER, `select token from public.room_links where room_id = $1 and revoked_at is null`, [room])).toHaveLength(1);
  });

  it('someone outside the room reads no link at all, and a fresh link still lets them in', async () => {
    expect(await rows(GUEST, `select token from public.room_links where room_id = $1`, [room])).toEqual([]);
    const [{ t }] = await rows(OWNER, `select public.room_link($1) as t`, [room]) as { t: string }[];
    expect(await rows(GUEST, `select public.join_room_by_link($1) as r`, [t])).toEqual([{ r: room }]);
  });
});
