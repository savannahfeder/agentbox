// Weekly security audit, 2026-11-16. The relay let anyone on a team into any
// of its rooms, and a room was named only by the team, the project's name and
// the file's, so a teammate left out of a chosen-people project could join a
// file's room and read it as it was typed. It also took a copy's own word that
// it was the project's owner, which made it the room's keeper. Measured with
// the real relay pieces in process: the left-out teammate got the seeded text
// and was made keeper. A room now carries the project's id, and the relay asks
// the database whether this person may see that project, and who made it.
import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import { supabaseAllow } from '../cloud/live/server.mjs';
import { createRoom } from '../cloud/live/room.mjs';
import { liveRoomId } from '../main/team/live-room.mts';
import { HELLO, ROOM, jsonFrame, readFrame } from '../shared/live/wire.mts';

const TEAM = '11111111-2222-3333-4444-555555555555';
const PROJECT = '66666666-7777-8888-9999-000000000000';
const room = liveRoomId(TEAM, 'Launch', 'plan.md', PROJECT);
const req = (token: string) => ({ url: `/room/${room}?t=${token}` });

// Owner p-own made the project; p-in was chosen; p-out is on the team but left out.
function cloud() {
  const people: Record<string, string> = { own: 'p-own', in: 'p-in', out: 'p-out' };
  const fetchImpl = async (url: string, init: { headers: Record<string, string> }) => {
    const me = people[String(init.headers.authorization).replace('Bearer ', '')];
    if (url.endsWith('/auth/v1/user')) return { ok: !!me, json: async () => ({ id: me }) };
    if (url.includes('/team_members?')) return { ok: true, json: async () => (me ? [{ person_id: me }] : []) };
    if (url.includes('/projects?')) {
      const asked = /id=eq\.([^&]+)/.exec(url)?.[1];
      const sees = asked === PROJECT && (me === 'p-own' || me === 'p-in');
      return { ok: true, json: async () => (sees ? [{ created_by: 'p-own' }] : []) };
    }
    return { ok: false, json: async () => ({}) };
  };
  return supabaseAllow({ url: 'https://db.example', anonKey: 'k', fetchImpl: fetchImpl as never });
}

describe("a project's live room", () => {
  it('names the project in its id, so two projects with one name are two rooms', () => {
    expect(room.startsWith(`${TEAM}.${PROJECT}.`)).toBe(true);
    expect(liveRoomId(TEAM, 'Launch', 'plan.md', '99999999-7777-8888-9999-000000000000')).not.toBe(room);
  });

  it('lets in the project owner and the people chosen, and says which one made it', async () => {
    const allow = cloud();
    expect(await allow(req('own'), room)).toEqual({ owner: true });
    expect(await allow(req('in'), room)).toEqual({ owner: false });
  });

  it('keeps out a teammate the project is not shown to', async () => {
    expect(await cloud()(req('out'), room)).toBe(false);
  });

  it("makes the relay's owner the keeper, not a copy that says it is the owner", () => {
    const r = createRoom({ tickMs: 5 });
    const told: Record<string, unknown> = {};
    const seat = (name: string, owner: boolean | null) => r.join({ send: (b: Uint8Array) => { const f = readFrame(b); if (f?.type === ROOM) told[name] = f.body; }, close: () => {} }, owner == null ? {} : { owner });
    const claimer = seat('claimer', false);
    const real = seat('real', true);
    claimer.receive(jsonFrame(HELLO, { canSave: true, owner: true, canSeed: true }));
    real.receive(jsonFrame(HELLO, { canSave: true, owner: false, canSeed: true }));
    expect(told.real).toMatchObject({ keeper: true });
    expect(told.claimer).toMatchObject({ keeper: false });
    r.close();
    void Y;
  });
});
