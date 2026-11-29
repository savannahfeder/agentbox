// WHICH LIVE ROOM A FILE OPENS IN, if any. Every teammate's copy of a file
// must name the same room, so it is named after what every copy agrees on: the
// team, the project's name and the file's family (shared/file-folders.mts
// fileKeyIn), hashed so the relay never reads a file's name.
import crypto from 'node:crypto';
import { fileKeyIn } from '../../shared/file-folders.mts';
import { liveColorOf } from '../../shared/live/colors.mts';
import { projectSeenBy } from '../../shared/thread-cards.mts';
import type { ProjectSeen } from '../../shared/thread-cards.mts';
import type { CloudConfig } from './session.mts';

export interface LiveMe { name: string; person: string; color: string; kind: 'person'; canSave: true; owner: boolean }
export interface LiveRoom { url: string; me: LiveMe }
interface LiveState {
  signedIn?: boolean;
  me?: { id?: string | null; name?: string | null } | null;
  team?: { id?: string | null } | null;
}

/** The relay's address for this cloud, or null when it has none. */
export function liveAddress(cloudConfig: Partial<CloudConfig> | null | undefined): string | null {
  if (!cloudConfig) return null;
  if (typeof cloudConfig.live === 'string' && /^wss?:\/\//.test(cloudConfig.live)) return cloudConfig.live.replace(/\/+$/, '');
  // The stand-in cloud holds the rooms on its own door.
  if (cloudConfig.standin && typeof cloudConfig.url === 'string') return cloudConfig.url.replace(/^http/, 'ws').replace(/\/+$/, '');
  return null;
}

// A teammate's copy of a shared thread's file is named after its bytes first
// (main/team/thread-share.mts), and it is still the same file.
const ownName = (name: unknown): string => (String(name ?? '').split('/').pop() ?? '').replace(/^[0-9a-f]{12}-(?=.)/, '');

// With the project's cloud id in it, the relay checks the person may see that
// project (cloud/live/server.mjs); a copy that does not know the id names the room as before.
export const liveRoomId = (teamId: string, project: string, name: unknown, projectId?: string | null): string => {
  const file = crypto.createHash('sha256').update(fileKeyIn(project, ownName(name))).digest('hex').slice(0, 40);
  return projectId ? `${teamId}.${projectId}.${file}` : `${teamId}.${file}`;
};

// THE RELAY LETS IN ANYONE ON THE TEAM, and a room's name is worked out from
// the team, the project's name and the file's, so a file the whole team may
// not read opens no room: a teammate left out of it could join and read it.
export function liveForTheWholeTeam({ mine, cards, named }: {
  mine: (NonNullable<ProjectSeen> & { team?: { projectId?: string | null } | null }) | null | undefined;
  cards: readonly { project?: string | null; people?: readonly string[] | null }[] | null | undefined;
  named: string | null | undefined;
}): boolean {
  const key = (s: unknown) => String(s ?? '').trim().toLowerCase();
  if (mine) return !!mine.team?.projectId && projectSeenBy(mine).who === 'team';
  // Every project of that name shares the room, so one shared with chosen people closes it.
  const same = (cards ?? []).filter((c) => key(c.project) === key(named));
  return same.length > 0 && same.every((c) => !c.people?.length);
}

type LiveProject = NonNullable<ProjectSeen> & { slug?: string; name?: string; team?: { projectId?: string | null; direct?: unknown } | null };

/**
 * Which project a file opened from `product` is in, whether its room may open,
 * and the project's cloud id. The file's own project decides when it is known;
 * a name alone that two of this Mac's projects share opens no room, since the
 * other could be one some teammates are left out of.
 */
export function whoseRoom({ products, product, project, cards }: {
  products: readonly LiveProject[];
  product: unknown;
  project: unknown;
  cards: readonly { project?: string | null; people?: readonly string[] | null }[] | null | undefined;
}): { named: string | null; shared: boolean; owner: boolean; projectId: string | null } {
  const key = (s: unknown) => String(s ?? '').trim().toLowerCase();
  const shared = products.filter((p) => !p.team?.direct);
  const own = shared.find((p) => p.slug === product) ?? null;
  const named = (typeof project === 'string' && project ? project : own?.name) ?? null;
  const sameName = shared.filter((p) => key(p.name) === key(named));
  const mine = own && key(own.name) === key(named) ? own : sameName.length === 1 ? sameName[0] : null;
  if (!mine && sameName.length > 1) return { named, shared: false, owner: false, projectId: null };
  return {
    named,
    shared: liveForTheWholeTeam({ mine, cards, named }),
    owner: !!own && own === mine,
    projectId: mine?.team?.projectId ?? null,
  };
}

/**
 * The room for a file, or null when it is nobody else's to open: no relay, no
 * Multiplayer, not signed in, or a project only this person sees. `owner` is
 * whether this copy writes the file itself rather than through its owner.
 */
export function liveRoomFor({ address, state, multiplayer, project, name, shared, owner = false, projectId = null }: {
  address: string | null | undefined;
  state: LiveState | null | undefined;
  multiplayer: unknown;
  project: string | null | undefined;
  name: string | null | undefined;
  shared: unknown;
  owner?: boolean;
  projectId?: string | null;
}): LiveRoom | null {
  if (!address || !multiplayer || !shared || !project || !name) return null;
  const me = state?.me;
  const teamId = state?.team?.id;
  if (!state?.signedIn || !me?.id || !teamId) return null;
  return {
    url: `${address}/room/${encodeURIComponent(liveRoomId(teamId, project, name, projectId))}`,
    me: { name: me.name || 'You', person: me.id, color: liveColorOf(me.id), kind: 'person', canSave: true, owner: !!owner },
  };
}
