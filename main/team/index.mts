// THE TEAM SERVICE: who is signed in on this Mac, their team, and the sync
// that keeps shared projects the same on every teammate's Mac.
//
// It owns one session (Supabase in the app, memory in tests) and, once someone
// is signed in:
//   - stamps every ledger line this Mac writes with their person id, here and
//     in the store server the supervisor starts (AGENTBOX_PERSON_ID);
//   - shows them the invites waiting for their email, and joins one only when
//     they say yes (acceptInvite). Once this Mac is in a team it stays in that
//     team: an invite, or an older team somebody made, never moves it;
//   - syncs every few seconds, and at once when a teammate writes;
//   - answers the window's questions: who am I, who is on my team, what are
//     my teammates' private tasks doing.
import path from 'node:path';
import crypto from 'node:crypto';
import { createTeamSync, fileSyncState, MAX_MESSAGE_FILE_BYTES } from './sync.mts';
import { createThreadShare } from './thread-share.mts';
import { createAsks, type TellThread } from './asks.mts';
import { changePath, readChangeSummary } from '../code-change.mts';
import { changeWithCommits } from '../handed-commits.mts';
import { approvedDuring, askBody, askIsOpen, askOf, asksOnMe, withoutAskLead, type AskKind } from '../../shared/thread-asks.mts';
import type { SharedThreadView, ThreadShare, ThreadShareBackend } from './thread-share.mts';
import { briefToContinue } from './continue-thread.mts';
import { CONTINUED_NOTE } from '../../shared/thread-continued.mts';
import { findFileToSend, looksSecret } from './carry-files.mts';
import { artifactRoots, resolveArtifact } from '../artifact-path.mts';
import { readableSharedThreads } from '../everything-found.mts';
import { plainRef } from '../../shared/carried-files.mts';
import { listSharedProjects, joinSharedProject, linkSharedFolders, markShared, makeDirect } from './projects.mts';
import type { TeamRecord } from './projects.mts';
import type { SyncBackend, SyncCard, SyncDisk, SyncReport, SyncState } from './sync.mts';
import type { AttachmentFile, SavedAttachment } from '../save-attachments.mts';
import type { PersonStatus } from '../../shared/team-status.mts';
import { GIVEN_TASK, WORK_THREAD, isTaskRow, isWorkThread, teamPeopleShown } from '../../shared/team-rules.mts';
import { referencedFiles } from '../../shared/referenced-files.mts';
import { shortTitle, shownTitle } from '../../shared/thread-title.mts';
import { taskTitle } from '../../shared/team-tasks.mts';
import { doneSteps, firstSentence } from '../../shared/thread-cards.mts';
import { openTo, seenNow, sentWords, threadLink } from '../../shared/thread-link.mts';
import { cardsFor, type WontStart } from '../../shared/thread-cards.mts';
import fs from 'node:fs';
import { saveAttachments, attachmentMarkdown } from '../save-attachments.mts';
import { hasLapsed, statusEnds } from '../../shared/team-status.mts';
import QRCode from 'qrcode';
import { createPhoneInbox } from '../phone-inbox.mts';
import type { PhoneBackendCalls, PhoneHistoryLine, PhoneInboxOptions, PhoneItem } from '../phone-inbox.mts';
import { PHONE_UNDO_HOLD_MS } from '../../shared/phone-undo.mts';
import { SNAPSHOT_LIMITS, RUN_LIMITS, phoneProjectsOf, phoneEligible } from '../../shared/phone-snapshot.mts';
import { readRunTails } from '../run-traces.mts';
import { machineryPath } from '../store/home.mts';
import { createRooms } from './rooms.mts';
import { isOnTeam } from '../../shared/rooms-on.mts';
import { noticeEndedWaits } from './waits.mts';
import { handOverDepartures } from './departures.mts';
import type { Departure } from './departures.mts';
import type { CloudPhoneCommand } from './supabase-backend.mts';
import { mateCard, splitCards } from '../../shared/mate-cards.mts';
import type { BoardMate } from '../../shared/mate-cards.mts';
import { cleanPlace, marksOf, type Mark, type NotePlace, type RawPlace } from '../../shared/artifact-marks.mts';
import type { RoomsBackend, RoomsOptions, RoomsState } from './rooms.mts';

export interface TeamPerson {
  id: string;
  email?: string;
  name?: string;
  avatarUrl?: string | null;
  status?: PersonStatus | null;
  role?: string;
  connections?: string[];
}
export interface TeamRef { id: string; name: string; logoUrl?: string | null }
/** A picture the window shrank and sent: base64 bytes and their type. */
export interface PictureIn { data: string; type: string }
export type TeamCard = SyncCard & { personId: string; title?: string | null; updatedAt?: number };
export interface TeamInvite { teamId: string; teamName: string; invitedBy: string | null; invitedByName: string | null }
export interface TeamSentInvite { email: string; invitedBy: string | null }

/** What the window is told about the team. */
export interface TeamState {
  configured: boolean;
  canSignIn: boolean;
  started: boolean;
  settling: boolean;
  signedIn: boolean;
  signingIn: { url: string } | null;
  me: TeamPerson | null;
  team: TeamRef | null;
  invites: TeamInvite[];
  sent: TeamSentInvite[];
  people: TeamPerson[];
  cards: TeamCard[];
  lastSyncAt: number | null;
  error: string | null;
  /** False only when the cloud said this person's team is not let in yet; null when it could not say. */
  multiplayer?: boolean | null;
  /** False only when the cloud said this person's team has no Pro and no free days, so it neither invites nor shares; null when it could not say. */
  pro?: boolean | null;
  phoneSite?: string | null;
  phoneSiteQr?: string | null;
  phoneError?: string | null;
  phoneSentAt?: number | null;
  since?: number | null;
  confirm?: boolean;
  rooms?: RoomsState;
  teamMates?: BoardMate[];
  sharedFileNews?: unknown[];
  threadTalk?: unknown[];
  /** `${slug}/${id}` then person: when they last opened that conversation. */
  seen?: Record<string, Record<string, number>>;
}

/** A person's open work and AI teammates, handed on when they leave. */
/** A file put in a link anyone can open. */
/** `path`: a film's own file, which goes up in pieces rather than in `body`. */
export interface FileLinkShare { source: string; name: string; kind: string; type: string; body: string; version?: number; hash?: string; path?: string }
/** This person's live link to one file. */
export type LinkAccess = 'anyone' | 'people';
export type LinkCan = 'view' | 'comment' | 'edit';
/** `changedOnWeb`: its copy was edited on its page and is not yet in this person's files. */
export interface FileLinkRow {
  token: string; version: number; hash: string; createdAt: number; updatedAt: number; comments: number;
  access: LinkAccess; can: LinkCan; rev: number; changedOnWeb: boolean; changedByName: string | null;
}
export interface FileLinkPerson { email: string; can: LinkCan; name: string | null; avatar: string | null }
export interface FileLinkListed { token: string; source: string; name: string; kind: string; createdAt: number; updatedAt: number; comments: number }
export interface SharedLinkFile { name: string; kind: string; type: string; body: string; version: number; createdAt: number; updatedAt: number; ownerName: string | null; ownerAvatar: string | null; mine: boolean; rev?: number }
/** `place`: where in the file it points, as a note in the app does; none for the whole file. */
export interface FileLinkComment { id: string; byName: string; byAvatar: string | null; text: string; at: number; mine: boolean; byOwner: boolean; place?: NotePlace }

export interface TeamHandover { handTo: string; name: string; mates: { id: string; name?: unknown; job?: unknown; to: string | null }[] }

/** The signed-in cloud, as far as the team service asks of it: the real one and the memory one both answer. */
// A `setting` command names no project (20261023000000_phone_settings.sql), which PhoneCommand does not allow for.
type TeamPhoneCalls = Omit<PhoneBackendCalls, 'waitingPhoneCommands' | 'cloudPhoneCommands' | 'addPhoneCommand'> & {
  waitingPhoneCommands(device: string): Promise<CloudPhoneCommand[]>;
  cloudPhoneCommands?(device: string, since: string): Promise<CloudPhoneCommand[]>;
  addPhoneCommand(command: object): Promise<unknown>;
};

export type TeamBackend = Omit<SyncBackend, 'me' | 'personId'> & RoomsBackend & TeamPhoneCalls & ThreadShareBackend & {
  me(): Promise<TeamPerson | null | undefined>;
  setStatus(status: { text: unknown; until: number | null }): Promise<PersonStatus | null>;
  myTeams(): Promise<TeamRef[]>;
  teamPeople(teamId: string): Promise<TeamPerson[]>;
  listCards(): Promise<TeamCard[]>;
  pendingInvites(): Promise<TeamInvite[]>;
  /** 20261119000000_multiplayer_is_invite_only.sql: whether this person may invite teammates. */
  hasMultiplayer?(): Promise<boolean>;
  /** 20261121130000_team_features_need_pro.sql: whether this person's team pays for Pro or has free days. */
  teamPays?(): Promise<boolean>;
  listInvites?(teamId: string): Promise<TeamSentInvite[]>;
  createTeam(name: string): Promise<TeamRef>;
  renameTeam(teamId: string, name: string): Promise<unknown>;
  setProfile?(fields: { name?: string; avatarUrl?: string | null }): Promise<unknown>;
  putPicture?(name: string, bytes: Buffer, type: string): Promise<string>;
  setTeamLogo?(teamId: string, logoUrl: string | null): Promise<unknown>;
  teamInfo?(teamId: string): Promise<TeamRef | null>;
  removeMember(teamId: string, personId: string, handover?: TeamHandover | null): Promise<void>;
  departures?(teamId: string): Promise<Departure[]>;
  setConnections?(ids: unknown): Promise<unknown>;
  seenMarks?(): Promise<{ projectId: string; itemId: string; personId: string; at: number }[]>;
  markSeen?(projectId: string, itemId: string): Promise<unknown>;
  addThreadComment(owner: string, threadId: string, text: string): Promise<unknown>;
  fileFolders?(): Promise<unknown>;
  filePlaces?(): Promise<unknown>;
  putFileFolder?(teamId: string, row: unknown): Promise<unknown>;
  placeFile?(owner: string, threadId: string, row: unknown): Promise<unknown>;
  addFileVersion?(teamId: string, row: unknown): Promise<unknown>;
  liveToken?(): Promise<string | null>;
  fileVersions?(teamId: string): Promise<unknown>;
  cancelInvite(teamId: string, email: string): Promise<void>;
  acceptInvite(teamId: string): Promise<unknown>;
  invite(teamId: string, email: string): Promise<void>;
  shareProject(project: { id: string; teamId: string; name: string; visibility?: string; people?: string[]; direct?: boolean }): Promise<unknown>;
  shareFile?(file: FileLinkShare): Promise<unknown>;
  fileLinkFor?(source: string): Promise<FileLinkRow | null>;
  myFileLinks?(): Promise<FileLinkListed[]>;
  stopFileLink?(token: string): Promise<void>;
  /** A film's pieces under its link (20261109120000_a_film_can_be_shared_by_its_link.sql). */
  putLinkPiece?(name: string, bytes: Buffer): Promise<unknown>;
  linkPiecesHeld?(token: string, hash: string): Promise<number[]>;
  /** Clears a link's pieces of every copy but `keep`; null clears them all. */
  clearLinkPieces?(token: string, keep: string | null): Promise<void>;
  /** What anyone with the link reads, for bringing a shared file in. */
  fileLinkView?(token: string): Promise<{ stopped: boolean; file: SharedLinkFile | null }>;
  linkPiece?(name: string): Promise<Buffer | null>;
  fileLinkComments?(token: string): Promise<FileLinkComment[]>;
  commentOnFileLink?(token: string, text: string, place?: NotePlace | null): Promise<unknown>;
  newLinkComments?(since: number): Promise<LinkComment[]>;
  setFileLinkAccess?(token: string, access: string, can: string): Promise<void>;
  fileLinkPeople?(token: string): Promise<FileLinkPerson[]>;
  /** `can` null takes them off. */
  setFileLinkPerson?(token: string, email: string, can: string | null): Promise<void>;
  linksChangedOnWeb?(): Promise<LinkEdit[]>;
  fileLinkBroughtHome?(token: string, rev: number, version: number): Promise<unknown>;
  /** The stand-in cloud's way to edit a link as its page would; the real page calls edit_file_link itself. */
  editFileLink?(token: string, body: string, base: number): Promise<number>;
  memories?: MemoryCalls['memories'];
  putMemories?: MemoryCalls['putMemories'];
  subscribe(onChange: () => void): () => void;
};

/** The sign-in side: Supabase in the app, memory in tests. */
export type Confirmation = { ok: true } | { ok: false; error: string; cancelled?: boolean };

export interface TeamSession {
  configured?: boolean;
  restore(): Promise<TeamBackend | null | undefined>;
  signIn(options: { onUrl: (url: string) => void; log: (line: string) => void }): Promise<TeamBackend>;
  reopen?(url: string): unknown;
  cancelSignIn?(): boolean | void;
  signInWithPassword?(email: string, password: string): Promise<TeamBackend>;
  adoptSession?(session: { supabaseUrl: string; access_token: string; refresh_token: string } | null): Promise<TeamBackend | null>;
  signUp?(account: { email: string; password: string; name: string; log?: (line: string) => void }): Promise<{ backend?: TeamBackend; confirm?: boolean; confirmed?: () => Promise<TeamBackend>; failed?: () => Promise<string>; stopWaiting?: () => void; resend?: () => Promise<void> } | null | undefined>;
  signOut?(): Promise<unknown>;
  /** The cloud as nobody, for what anyone may read: a shared file's link. */
  anyone?(): Promise<TeamBackend | null>;
}

/** A project as the team service reads it from the store. */
export interface TeamProduct {
  slug: string;
  name: string;
  dir: string;
  repoPath?: string | null;
  practice?: boolean;
  personal?: boolean;
  team?: TeamRecord | null;
}

/** A row of the store, as far as the team service reads it. */
export interface TeamItem {
  id: string;
  product: string;
  agent?: unknown;
  updatedAt?: number;
  labels?: string[];
}

/** A row of the store as far as handing a thread on or moving a message reads it. */
export interface TeamRow {
  id: string;
  assignee?: string;
  label?: string;
  title?: string;
  body?: string;
  result?: string;
  progress?: string;
  labels?: string[];
  status?: string;
  priority?: number;
  due?: unknown;
  edits?: Record<string, { gone?: boolean; text?: unknown } | undefined>;
  updatedAt?: number;
  createdAt?: number;
  visibility?: string;
  visibleTo?: string[];
}

/** A line of a thread's ledger, as the team service reads it. */
export interface TeamHistoryLine extends PhoneHistoryLine {
  id?: string;
  ts: number;
  source?: string;
  uid?: string;
  by?: string;
  claim?: unknown;
  heartbeat?: unknown;
  release?: unknown;
  patch?: TeamLinePatch;
}

export interface TeamLinePatch {
  [key: string]: unknown;
  fromPhone?: unknown;
  artifact?: Mark | null;
  comment?: { text?: unknown } | null;
}

export interface TeamAnswer { answer?: string; voice?: unknown; forAgent?: unknown; inReplyTo?: string; status?: string; putAway?: boolean }

export interface TeamStore {
  listProducts(opts?: { includeArchived?: boolean }): TeamProduct[];
  listItems(): TeamItem[];
  readItem(slug: string, id: string): TeamRow | null;
  readThread(slug: string, id: string): { text?: string }[];
  readHistory(slug: string, id: string, opts?: { max?: number }): TeamHistoryLine[];
  answerItem(slug: string, id: string, patch: TeamAnswer): unknown;
  threadEdit(slug: string, id: string, patch: { visibility: string; visibleTo: string[] }): unknown;
  teamPatch(slug: string, id: string, patch: { assignee: string }): unknown;
  composeItem(slug: string, fields: Record<string, unknown>): { id: string };
  commentOnASharedFile(slug: string, id: string, note: string, comment?: { name: string; file: string; text: string } | null): unknown;
  teammates?: { create(fields: { name?: string; job?: string | null; product?: string }): { id: string }; remember(id: string, text: unknown): unknown } | null;
  config?: { storeRoot?: string };
}

export interface TeamDisk extends SyncDisk {
  setLineAuthor(personId: string | null): void;
  readWorkItems(dir: string): PhoneItem[];
  /** The same frozen rows until a thread changes, for a reader that writes into none of them. */
  readWorkItemRows?(dir: string): PhoneItem[];
  updateWorkItem(dir: string, id: string, patch: Record<string, unknown>, opts?: { source?: string; now?: number }): unknown;
}

/** What the phone side of the service is given; the rest of it passes straight to the phone inbox. */
export interface TeamPhone {
  site?: string | null;
  ready?: () => boolean;
  device?: () => string | null;
  projects: () => unknown;
  apply: PhoneInboxOptions['apply'];
  waits?: PhoneInboxOptions['waitsOf'];
  live?: PhoneInboxOptions['liveOf'];
  approvals?: PhoneInboxOptions['approvalsOf'];
  readSettings?: PhoneInboxOptions['readSettings'];
  pins?: PhoneInboxOptions['pinsOf'];
  onMac?: PhoneInboxOptions['onMacOf'];
  repeats?: PhoneInboxOptions['repeatsOf'];
  teammates?: PhoneInboxOptions['teammatesOf'];
  version?: string;
  idleMs?: PhoneInboxOptions['idleMs'];
  carrying?: PhoneInboxOptions['carrying'];
  kitsFor?: PhoneInboxOptions['kitsFor'];
  adopt?: PhoneInboxOptions['adopt'];
  cloudReplies?: PhoneInboxOptions['cloudReplies'];
  runHome?: PhoneInboxOptions['runHome'];
  newThreadKits?: PhoneInboxOptions['newThreadKits'];
  adoptNew?: PhoneInboxOptions['adoptNew'];
  asleep?: PhoneInboxOptions['asleep'];
  toCarry?: PhoneInboxOptions['toCarry'];
  handedOver?: PhoneInboxOptions['handedOver'];
  takenBack?: PhoneInboxOptions['takenBack'];
  carriedFinished?: PhoneInboxOptions['carriedFinished'];
  stateFile: string;
}

export type TeamRoomsSetup = Pick<RoomsOptions, 'device' | 'presenceFacts' | 'prefsFile'> & { enabled: (facts: { onTeam: boolean }) => boolean };

export interface TeamServiceOptions {
  session?: TeamSession | null;
  store: TeamStore;
  disk: TeamDisk;
  accountRoot: string;
  stateFile: string;
  onChange?: () => void;
  log?: (line: string) => void;
  intervalMs?: number;
  startRetryMs?: number;
  now?: () => number;
  /** Options for the file carrier of each conversation (tests make its waits short). */
  carrierOptions?: Record<string, unknown> | null;
  /** The threads an agent is on right now, by id, so a card says so. */
  runningIds?: () => string[];
  /** What the supervisor says it will not start, so no card says those are running. */
  wontStart?: () => WontStart;
  /** This person's AI teammates, which the team sees on its board. */
  ownMates?: () => { id: string; name?: string; job?: string | null; openToTeam?: boolean; now?: string | null; running?: boolean; updatedAt?: number; createdAt?: number }[];
  phone?: TeamPhone | null;
  /** Where a file's link opens; the phone site when undefined, no links when null. */
  shareSite?: string | null;
  rooms?: TeamRoomsSetup | null;
  /** Off, no thread of this person's is shared. The app always passes on (main/settings.mts alphaFeatures). */
  sharing?: () => boolean;
  /** True once for someone who had switched multiplayer off: what they made until then stays theirs (main/settings.mts multiplayerWasOff). */
  sharedFromNow?: () => boolean;
  /** Words from someone you asked for help, to your thread's agent, through your own supervisor. */
  tellThread?: TellThread | null;
  /** Every Claude login's folder on this computer, and where this computer notes what it last agreed with the cloud. */
  memories?: { configDirs: () => string[]; stateFile: string } | null;
}

/** A file handed to a task; one with a `rel` is a file the words name. */
interface TaskFile extends AttachmentFile { rel?: string }

// "View the change" opens the first .change, so a thread's own goes before one it was handed.
function sentInOrder(files: readonly TaskFile[], own: readonly TaskFile[]): TaskFile[] {
  const isChange = (f: TaskFile) => String(f.name ?? '').toLowerCase().endsWith('.change');
  return [...files.filter((f) => !isChange(f)), ...own, ...files.filter(isChange)];
}

interface TaskInput {
  title?: unknown; body?: unknown; priority?: number | null; due?: unknown; files?: TaskFile[]; voice?: unknown;
  visibility?: unknown; visibleTo?: unknown[]; blockedBy?: unknown;
  ask?: { kind: AskKind; owner: string; thread: string; product: string; step?: string; note?: string };
  /** The title is a thread's name as its owner sees it, so it is not cut again. */
  keepTitle?: boolean;
}

/** What rides along with a message: a voice note, the agent it is for, a subject that makes it its own thread. */
interface MessageExtras { voice?: unknown; forAgent?: unknown; subject?: unknown }

import { filmPiece, linkAddress, linkSiteFor } from '../file-link.mts';
import { memoryPlaces, syncMemories, type MemoryCalls } from '../memories-follow-the-account.mts';
import { noticeLinkComments } from './link-comments.mts';
import type { LinkComment } from './link-comments.mts';
import { bringLinkEditsHome, type LinkEdit } from './link-edits.mts';
import { filesInLines, otherFilesInLines, shownName, threadFiles, viewKind } from '../../shared/artifact-marks.mts';

const LINK_COMMENTS_EVERY_MS = 60_000;
const LINK_EDITS_EVERY_MS = 60_000;
const MEMORIES_EVERY_MS = 2 * 60_000;

// `signingIn` is { url } while a Google sign-in waits on the browser, so the
// page can offer that link again rather than a button that does nothing.
const EMPTY: TeamState = { configured: false, canSignIn: false, started: false, settling: false, signedIn: false, signingIn: null, me: null, team: null, invites: [], sent: [], people: [], cards: [], lastSyncAt: null, error: null };

// With multiplayer off the window gets the sign-in the phone needs and no
// team, so it draws the single-person app.
export function teamForWindow(state: TeamState | null | undefined, multiplayer: boolean) {
  if (multiplayer || !state) return state;
  const { rooms, ...rest } = state;
  return { ...rest, configured: false, team: null, invites: [], sent: [], people: [], cards: [], teamMates: [], sharedFileNews: [], threadTalk: [] };
}

export function createTeamService({
  session, store, disk, accountRoot, stateFile, onChange = () => {}, log = () => {}, intervalMs = 5000, startRetryMs = 1500,
  // The clock, so a test can move past the moment a status runs out.
  now = Date.now,
  // Options for the file carrier of each conversation (tests make its waits short).
  carrierOptions = null,
  // HER PHONE WITH THE MAC SHUT (docs/cloud/PHONE-PLAN.md, step 1): which
  // projects she put on it (slugs), how a command from it is done, and where
  // this Mac remembers what it sent. Needs no team, only a sign-in.
  phone = null,
  // Where a file's link opens; the phone site unless said.
  shareSite = undefined,
  // ROOMS (alpha, docs/team/ROOMS-PLAN.md): { enabled, device, presenceFacts, prefsFile }.
  rooms: roomsSetup = null,
  // The threads an agent is on right now, by id, so a card says so.
  runningIds = () => [],
  wontStart = () => ({}),
  // This person's AI teammates, which the team sees on its board.
  ownMates = () => [],
  sharing = () => true,
  sharedFromNow = () => false,
  tellThread = null,
  memories = null,
}: TeamServiceOptions) {
  // The phone site's address, only an https one, and its code for Settings.
  const site = typeof phone?.site === 'string' && /^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(phone.site) ? phone.site : null;
  let siteQr: string | null = null;
  const linkSite = linkSiteFor(shareSite === undefined ? site : shareSite);
  // `settling` holds the window's boot screen until the team is known, so it
  // never draws the single-person app first and then redraws with the team.
  // `canSignIn` survives teamForWindow, so a build with Multiplayer off still asks.
  let state: TeamState = { ...EMPTY, configured: !!session?.configured, canSignIn: !!session?.configured, settling: !!session?.configured, phoneSite: site, phoneSiteQr: null };
  let backend: TeamBackend | null = null;
  let confirming: Promise<Confirmation> | null = null;
  let awaitingLink: { confirmed: () => Promise<TeamBackend>; failed?: () => Promise<string>; resend?: () => Promise<void>; stopWaiting?: () => void } | null = null;
  const waitOnTheLink = () => {
    const waiting = awaitingLink!;
    const ended: Promise<Confirmation> = waiting.confirmed().then(
      async (b) => { if (awaitingLink === waiting) awaitingLink = null; await signedIn(b); return { ok: true } as const; },
      (err) => {
        log(`team: email confirmation: ${err?.message ?? err}`);
        return { ok: false, error: String(err?.message ?? err), ...(err?.cancelled ? { cancelled: true } : {}) };
      },
    );
    // A failed visit is answered at once; the wait itself goes on, and a good link still signs in.
    confirming = waiting.failed ? Promise.race([ended, waiting.failed().then((error): Confirmation => ({ ok: false, error }))]) : ended;
  };
  let sync: ReturnType<typeof createTeamSync> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;
  let pending: Promise<SyncReport | null> | null = null;
  let phoneInbox: ReturnType<typeof createPhoneInbox> | null = null;
  let threadShare: ThreadShare | null = null;
  // The sync cursors and which team this Mac is in, in one file.
  let local: SyncState | null = null;
  const kept = () => (local ??= fileSyncState(stateFile, fs));

  const set = (patch: Partial<TeamState>) => { state = { ...state, ...patch }; onChange(); };
  // Threads go on as they always did; the others' AI teammates go beside them.
  const withCards = (all: TeamCard[] | null | undefined, rest: Partial<TeamState>): Partial<TeamState> => {
    // Someone who left keeps their cards in the cloud; nobody here shows them.
    const on = new Set([state.me?.id, ...(rest.people ?? state.people).map((p) => p.id)]);
    const { cards, mates } = splitCards((all ?? []).filter((c) => on.has(c.personId)), state.me?.id ?? null);
    // A copy on an older build still publishes its raw first sentence.
    return { ...rest, cards: cards.map((c) => (c.title ? { ...c, title: shortTitle(String(c.title)) } : c)), teamMates: mates };
  };
  const rooms = roomsSetup ? createRooms({
    backend: () => backend, me: () => state.me, team: () => state, now, log, onChange,
    findFile: (ref, how = {}) => findFileToSend({ ref, meant: how.meant === true, products: store.listProducts({ includeArchived: true }) }),
    ...roomsSetup,
    enabled: () => roomsSetup.enabled({ onTeam: isOnTeam(state) }),
  }) : null;
  if (site) QRCode.toString(site, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((qr) => { siteQr = qr; set({ phoneSiteQr: qr }); }).catch(() => {});

  function products() {
    try { return store.listProducts(); } catch { return []; }
  }
  // A pass reads every project's threads several times, every few seconds: shared rows, not a copy each.
  const rowsOf = (dir: string): PhoneItem[] => disk.readWorkItemRows?.(dir) ?? disk.readWorkItems(dir);

  const asks = createAsks({
    file: path.join(path.dirname(stateFile), '.team-asks.json'),
    me: () => state.me?.id ?? null,
    products,
    readRows: (dir) => disk.readWorkItems(dir),
    nameOf: (id) => state.people.find((p) => p.id === id)?.name || 'A teammate',
    tell: tellThread,
    putAway: (slug, id) => { try { store.answerItem(slug, id, { putAway: true }); } catch (err) { log(`asks: ${(err as Error).message}`); } },
    log,
  });

  // A status the owner set has run out: wipe it where it is stored, so old
  // text does not sit in the cloud. Everyone who READS it already saw it go,
  // on their own clock (shared/team-status.mts); this is the tidying.
  async function clearLapsedStatus() {
    if (!backend || !hasLapsed(state.me?.status, now())) return;
    await backend.setStatus({ text: null, until: null });
    set({ me: { ...state.me!, status: null } });
  }

  // THE MESSAGE RECORD OF EXACTLY TWO PEOPLE, made by one of them (see
  // `message` below for why both halves matter).
  // `to` is one person or several (2026-10-01: messages to a few people at
  // once). The record must hold EXACTLY you and them, and one of you made it.
  function directWith(me: string, to: string | string[]) {
    const two = new Set<string | null>([me, ...([] as string[]).concat(to)]);
    const justUs = (t: TeamRecord) => {
      const on = new Set([...t.people, ...(t.sharedBy ? [t.sharedBy] : [])]);
      return two.has(t.sharedBy) && on.size === two.size && [...on].every((p) => two.has(p));
    };
    // ONE RECORD FOR THE TWO OF YOU, THE SAME ONE ON BOTH MACS. Two people who
    // write each other first within the same second each make one (measured
    // 2026-10-01 on two test copies), and each Mac then kept writing into its
    // own. Both now settle on the record with the lowest id, so the talk
    // comes back together the moment both records are known.
    return products().filter((p) => p.team?.direct && justUs(p.team))
      .sort((a, b) => String(a.team!.projectId).localeCompare(String(b.team!.projectId)))[0] ?? null;
  }

  // THE CONVERSATION IN A MESSAGE RECORD: its most recently touched row. Older
  // records may hold one row per message, from before a message continued the
  // conversation, and the newest of those is where the talk is. A thread started
  // with a subject is never it.
  function conversationIn(slug: string) {
    let rows: TeamItem[] = [];
    try { rows = store.listItems().filter((i) => i.product === slug && !i.agent && !isTaskRow(i) && !isWorkThread(i)); } catch { rows = []; }
    return rows.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0] ?? null;
  }

  // The record of exactly you and these people, made the first time and reused
  // after. Reused only if one of you made it: found by review 2026-10-01, a
  // teammate could make a "direct" record holding you and somebody else, and the
  // next message went into it, where its maker read it.
  async function recordWith(me: string, others: string[]): Promise<Pick<TeamProduct, 'slug' | 'dir'>> {
    const to = others.length === 1 ? others[0] : others;
    let product = directWith(me, to);
    // The other person may have just made one, and the pull is what brings it here.
    if (!product) { await syncNow(); product = directWith(me, to); }
    return product ?? makeRecordWith(me, others);
  }

  async function makeRecordWith(me: string, others: string[]): Promise<Pick<TeamProduct, 'slug' | 'dir'>> {
    const made = makeDirect(accountRoot, { teamId: state.team!.id, me, others });
    // A START THAT FAILS LEAVES NOTHING BEHIND. A record shared only in part (the
    // cloud refused its people) was reused by the next send and never reached
    // anyone (found 2026-10-01 on a test copy).
    try {
      await backend!.shareProject({ id: made.projectId, teamId: state.team!.id, name: 'Direct', visibility: 'people', people: others, direct: true });
    } catch (err) {
      try { fs.rmSync(made.dir, { recursive: true, force: true }); } catch { /* the error below still says what failed */ }
      throw err;
    }
    return products().find((p) => p.dir === made.dir) ?? { slug: made.slug, dir: made.dir };
  }

  // WHAT A THREAD HANDS ON: its words, the files its Files button lists, found
  // where its owner's copy opens them (its checkout first), and every file its
  // messages name that sits in the project. A repository's code stays out: a
  // coding thread names dozens in passing.
  async function briefOfThread(row: TeamRow, product: TeamProduct) {
    const said = store.readThread(product.slug, row.id).map((t) => t.text).filter(Boolean);
    // A one-line thread has only a title, and a rename must not lose those words.
    const brief = row.body || row.title;
    // The receiver reads it as a person's message, drawn as typed, where bold marks show as marks.
    const unbold = (s: string) => s.replace(/\*\*([^*\n]+)\*\*/g, '$1');
    const tried = doneSteps(row.progress);
    // The receiver has none of these threads, so an id would draw as "Unavailable thread".
    const titled = (s: string) => s.replace(THREAD_ID, (_m, branch: string | undefined, id: string) => {
      const found = store.listItems().find((i) => i.id === id.toLowerCase());
      const thread = found ? store.readItem(found.product, found.id) : null;
      const name = thread ? shownTitle(thread) : '';
      if (branch) return name ? `the branch for ${name}` : 'another branch';
      return name || 'another thread';
    });
    const lines = store.readHistory(product.slug, row.id, { max: Number.MAX_SAFE_INTEGER }).filter(Boolean);
    // The newest review or help a teammate handed back, which the giver's note often points at, though they wrote since.
    // `app` is the app's own notice on the thread (main/teammate-reach.mts), nobody's review.
    const fromWho = (l: TeamHistoryLine) => (l.patch?.from as { teammate?: unknown } | undefined)?.teammate;
    const back = [...lines].reverse().find((l) => typeof l.patch?.answer === 'string' && fromWho(l) && fromWho(l) !== 'app');
    const backWho = (back?.patch?.from as { teammate?: string; name?: string } | undefined);
    const backName = backWho ? state.people.find((p) => p.id === backWho.teammate)?.name?.split(/\s+/)[0] || backWho.name?.split(/\s+/)[0] || 'A teammate' : '';
    const words = titled([
      brief,
      tried.length ? `What the agent already tried:\n\n${tried.map((t) => `- ${unbold(t)}`).join('\n')}` : '',
      row.result ? `Where it got to:\n\n${unbold(row.result)}` : '',
      back ? `What ${backName} said back:\n\n${unbold(String(back.patch!.answer))}` : '',
    ].filter(Boolean).join('\n\n'));
    const root = fs.realpathSync(product.dir);
    const files: { rel: string; name: string; srcPath: string }[] = [];
    const tooBig: string[] = [];
    const taken = new Set<string>();
    const take = (rel: string, real: string) => {
      if (files.length >= MAX_FILES_HANDED_ON || taken.has(real) || taken.has(rel.toLowerCase()) || !fs.statSync(real).isFile()) return;
      taken.add(real).add(rel.toLowerCase());
      if (fs.statSync(real).size > MAX_MESSAGE_FILE_BYTES) tooBig.push(path.basename(rel));
      else files.push({ rel, name: shownName(rel), srcPath: real });
    };
    const roots = artifactRoots(product).flatMap((r) => { try { return [fs.realpathSync(r)]; } catch { return []; } });
    // A page or table the agent made is something to see, as a picture is; code it names is not.
    const named = [...filesInLines(lines), ...otherFilesInLines(lines).filter((f) => viewKind(f.path) === 'table' || viewKind(f.path) === 'page')];
    for (const family of threadFiles(named)) {
      const rel = family.versions[family.versions.length - 1].path;
      if (looksSecret(rel)) continue;
      const found = await resolveArtifact({ src: rel, product: product.slug, products: [product], accountRoot, storeRoot: store.config?.storeRoot, thread: row.id });
      let real: string;
      try { real = found.ok ? fs.realpathSync(found.path) : ''; } catch { continue; }
      if (real && roots.some((r) => real.startsWith(r + path.sep))) take(rel, real);
    }
    for (const rel of referencedFiles(brief, row.result, ...said, { dir: product.dir })) {
      if (rel === 'project.json') continue;
      let real: string;
      try { real = fs.realpathSync(path.join(product.dir, rel)); } catch { continue; }
      if (real.startsWith(root + path.sep)) take(rel, real);
    }
    return { words, files, tooBig };
  }

  // The code a thread's agent changed lives only on this computer, so it goes with an ask or a hand-over.
  function changeOfThread(product: TeamProduct, id: string, title: string) {
    const file = machineryPath(product.dir, changePath(id));
    if (!fs.existsSync(file)) return { files: [], loose: false, name: '' };
    const name = `${shortTitle(title) || 'the'} change.change`;
    let loose = false;
    try { loose = readChangeSummary(file).uncommitted === true; } catch { /* unreadable: say nothing about it */ }
    return { files: [{ name, srcPath: file }], loose, name };
  }

  // THE TEAM THIS MAC IS IN IS THE ONE IT REMEMBERS. Found by review
  // 2026-10-01: the app took whichever of your teams was oldest, and joined
  // every team that invited you at each start, so a team made with a
  // backdated created_at and an invite moved your work into it unasked. Now
  // the first team is remembered, and a remembered team you are no longer on
  // leaves you in no team rather than in another one.
  // A teammate's rename or new logo, which this Mac otherwise never reads again.
  // A failed read keeps what is shown.
  async function readTeamInfo(team: TeamRef): Promise<TeamRef | null> {
    if (!backend?.teamInfo) return null;
    const info = await backend.teamInfo(team.id).catch(() => null);
    return info && info.id === team.id ? { ...team, ...info } : null;
  }

  // Only what its first bytes say is a png or jpg, up to the bucket's 1 MB.
  async function savePicture(folder: 'people' | 'teams', id: string, photo: PictureIn) {
    const bytes = Buffer.from(String(photo?.data ?? ''), 'base64');
    const png = bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const jpg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    if (!png && !jpg) throw new Error('that picture is not a png or jpg');
    if (bytes.length > 1_048_576) throw new Error('that picture is over 1 MB');
    const hash = crypto.createHash('md5').update(bytes).digest('hex');
    return backend!.putPicture!(`${folder}/${id}/${hash}.${png ? 'png' : 'jpg'}`, bytes, png ? 'image/png' : 'image/jpeg');
  }

  async function refreshTeam() {
    const me = state.me?.id;
    const teams = await backend!.myTeams();
    const remembered = me ? kept().getTeam(me) : null;
    // '' is "left a team, and joins nothing until asked": never quietly the next one.
    const found = remembered === '' ? null : remembered ? teams.find((t) => t.id === remembered) ?? null : teams[0] ?? null;
    const team = found ? (await readTeamInfo(found)) ?? found : null;
    if (team && !remembered && me) kept().setTeam(me, team.id);
    // The moment sharing starts on this Mac, kept so it never moves later, but
    // once for someone who had multiplayer off: a thread from before it with no
    // word of its own stays theirs.
    if (team && me && (sharedFromNow() || !kept().getSince(me))) kept().setSince(me, Date.now());
    const people = team ? teamPeopleShown(await backend!.teamPeople(team.id)) : [];
    const cards = team ? await backend!.listCards() : [];
    // An invite lookup that fails (an older cloud, a dropped request) leaves
    // you signed in with nothing offered, never signed out.
    const invites = team ? [] : await backend!.pendingInvites().catch((err) => { log(`team: invites: ${err.message}`); return []; });
    // The invites this team has out, so the settings page can say who has not
    // joined yet and let them be cancelled.
    const sent = team && backend!.listInvites ? await backend!.listInvites(team.id).catch(() => []) : [];
    set(withCards(cards, { team, people, invites, sent, since: me ? kept().getSince(me) : null, multiplayer: await readMultiplayer(), pro: team ? await readPro() : null }));
  }

  // An older cloud has no gate, so a failed ask is null and nothing is hidden.
  async function readMultiplayer() {
    if (!backend?.hasMultiplayer) return null;
    return backend.hasMultiplayer().catch((err) => { log(`team: multiplayer: ${err.message}`); return null; });
  }
  async function readPro() {
    if (!backend?.teamPays) return null;
    return backend.teamPays().catch((err) => { log(`team: pro: ${err.message}`); return null; });
  }

  // WHO HAS OPENED EACH CONVERSATION, by `${slug}/${id}` then person. An older
  // cloud without the table answers nothing, and the rest of the pass goes on.
  async function readSeen() {
    if (!backend?.seenMarks) return {};
    const marks = await backend.seenMarks().catch((err) => { log(`team: read marks: ${err.message}`); return null; });
    if (!marks) return {};
    const slugOf = new Map(products().filter((p) => p.team?.direct).map((p): [string, string] => [p.team!.projectId, p.slug]));
    const seen: Record<string, Record<string, number>> = {};
    for (const m of marks) {
      const slug = slugOf.get(m.projectId);
      if (slug && m.personId !== state.me?.id) (seen[`${slug}/${m.itemId}`] ??= {})[m.personId] = m.at;
    }
    return { seen };
  }
  // What this copy last said it had seen, so opening the same row again sends nothing.
  const seenSent = new Map();

  async function syncNow() {
    if (!sync) return null;
    if (pending) return pending;
    // THE BODY WAITS A MICROTASK, SO `pending` IS SET BEFORE ANY OF IT RUNS.
    // Written as `pending = (async () => {...})()` the body's synchronous
    // prefix runs BEFORE the assignment, so `pending` was still null while it
    // ran. That was harmless until a pass wrote to the cloud: clearing a
    // lapsed status makes the memory cloud emit, the emit calls back into
    // syncNow, the guard is still null, and it recurses until the stack ends.
    // Measured on the first run of the lapse test: a stack overflow, every
    // frame this function.
    pending = Promise.resolve().then(async () => {
      try {
        // An invite sent after this person signed in shows up here, not at
        // their next sign-in. It is offered, never taken up.
        if (!state.team) await refreshTeam();
        else if (state.multiplayer === false) set({ multiplayer: await readMultiplayer() });
        // Read before the pass, so the cards it sends follow a team that started or stopped paying.
        if (state.team) { const pro = await readPro(); if (pro !== state.pro) set({ pro }); }
        await clearLapsedStatus();
        const report = await sync!.syncOnce();
        for (const l of linkSharedFolders(products())) log(`team: ${path.basename(l.dir)} now works in ${l.repoPath}, your own project of the same name`);
        // The people are read again on every pass, with the activity, so a
        // teammate who joined after this Mac signed in has a name and a face
        // on the first line of theirs that arrives here.
        const [cards, people, me, info] = state.team
          ? await Promise.all([backend!.listCards(), backend!.teamPeople(state.team.id).then(teamPeopleShown), backend!.me(), readTeamInfo(state.team)])
          : [[], [], state.me, null];
        set(withCards(cards, { lastSyncAt: Date.now(), error: null, people, me: me ?? state.me, ...(info ? { team: info } : {}), ...(await readSeen()) }));
        if (state.team) {
          noticeEndedWaits({
            products: products(), read: (p: TeamProduct) => rowsOf(p.dir), cards, now: now(), me: state.me?.id ?? null,
            nameOf: (id: string) => people.find((p) => p.id === id)?.name ?? 'Someone',
            write: (dir: string, id: string, patch: Record<string, unknown>) => disk.updateWorkItem(dir, id, patch, { source: 'system' }),
          });
          await handOverWhatLeft(cards, people);
          if (asks.carryBack()) onChange();
        }
        if (report.joined.length || report.pulled) log(`team: joined ${report.joined.length}, pulled ${report.pulled}, pushed ${report.pushed}`);
        if (report.notJoined) log(`team: left ${report.notJoined} shared project(s) unjoined, this computer already holds the most it takes on by itself`);
        return report;
      } catch (err) {
        set({ error: String((err as Error | undefined)?.message ?? err) });
        return null;
      } finally {
        // On its own, so a team sync that failed does not hold up her phone,
        // nor her phone the team.
        await phoneOnce();
        await rooms?.tick().catch((err) => log(`rooms: ${err.message}`));
        await linkCommentsOnce();
        await linkEditsOnce();
        await memoriesOnce();
        pending = null;
      }
    });
    return pending;
  }

  // What this person's agents saved to memory, with their account (main/memories-follow-the-account.mts).
  let memoriesAt = 0;
  async function memoriesOnce() {
    const b = backend;
    if (!memories || !state.me || !b?.memories || !b.putMemories || now() - memoriesAt < MEMORIES_EVERY_MS) return;
    memoriesAt = now();
    try {
      const places = memoryPlaces(products(), memories.configDirs());
      const r = await syncMemories({
        calls: { memories: () => b.memories!(), putMemories: (rows) => b.putMemories!(rows) },
        places,
        // One file per person, as the phone's: what one account agreed is not the next one's.
        stateFile: memories.stateFile.replace(/(\.json)?$/, `.${state.me.id}.json`),
      });
      if (r.pulled || r.pushed || r.removed) log(`team: agent memories: ${r.pulled} brought here, ${r.pushed} saved to your account, ${r.removed} removed`);
    } catch (err) { log(`team: could not keep your agents' memories with your account: ${(err as Error | undefined)?.message ?? err}`); }
  }

  // Comments on this person's shared links, once a minute, as notes on the
  // threads the files came from (main/team/link-comments.mts).
  let linkCommentsAt = 0;
  async function linkCommentsOnce() {
    if (!state.me || !backend?.newLinkComments || now() - linkCommentsAt < LINK_COMMENTS_EVERY_MS) return;
    linkCommentsAt = now();
    const me = state.me.id;
    try {
      const wrote = await noticeLinkComments({
        backend, now, log,
        cursor: () => kept().getLinkComments(me),
        setCursor: (at) => kept().setLinkComments(me, at),
        readItem: ({ product, thread }) => {
          const p = products().find((x) => x.slug === product);
          return p ? disk.readWorkItems(p.dir).find((i) => i.id === thread) ?? null : null;
        },
        write: ({ product, thread }, note, comment) => store.commentOnASharedFile(product, thread, note, comment),
      });
      if (wrote) onChange();
    } catch (err) { log(`link comments: ${(err as Error).message}`); }
  }

  // Edits made on this person's link pages, into their files (main/team/link-edits.mts).
  // `rightAway`: the share panel asked about an edited link, so it goes ahead of the minute.
  let linkEditsAt = 0;
  let linkEditsRunning: Promise<void> | null = null;
  function linkEditsOnce(rightAway = false): Promise<void> {
    if (linkEditsRunning) return linkEditsRunning;
    if (!state.me || !backend?.linksChangedOnWeb || (!rightAway && now() - linkEditsAt < LINK_EDITS_EVERY_MS)) return Promise.resolve();
    linkEditsAt = now();
    const b = backend;
    linkEditsRunning = (async () => {
      try {
        const wrote = await bringLinkEditsHome({
          backend: b, log,
          placeOf: (source) => kept().getLinkPlace(source),
          setPlace: (source, place) => kept().setLinkPlace(source, place),
          note: ({ product, thread }, text) => {
            const p = products().find((x) => x.slug === product);
            if (p && disk.readWorkItems(p.dir).some((i) => i.id === thread)) store.commentOnASharedFile(product, thread, text);
          },
        });
        if (wrote) onChange();
      } catch (err) { log(`link edits: ${(err as Error).message}`); } finally { linkEditsRunning = null; }
    })();
    return linkEditsRunning;
  }

  async function handOverWhatLeft(cards: TeamCard[], people: TeamPerson[]) {
    if (!backend?.departures || !state.me || !state.team) return;
    const departures = await backend.departures(state.team.id).catch((err: Error) => { log(`team: who left: ${err.message}`); return []; });
    if (!departures.length) return;
    const me = state.me.id;
    const moved = await handOverDepartures({
      departures, me, people, cards, now: now(), log: (line = '') => log(line),
      products: products(),
      read: (p: TeamProduct) => disk.readWorkItems(p.dir),
      write: (dir: string, id: string, patch: Record<string, unknown>, source: string, at?: number) => disk.updateWorkItem(dir, id, patch, { source, ...(at ? { now: at } : {}) }),
      // As giveTask does, without its sync: this runs inside one.
      give: async (to: string, { title, body, priority, due }: { title?: string; body: string; priority?: number; due?: string }) => {
        const record = directWith(me, to) ?? await makeRecordWith(me, [to]);
        store.composeItem(record.slug, {
          title, body, priority: Number.isFinite(priority) && priority! > 0 ? Math.trunc(priority!) : 0,
          assignee: to, ...(due ? { due } : {}), people: [me, to], labels: [GIVEN_TASK],
        });
      },
      compose: (slug: string, fields: Record<string, unknown>) => store.composeItem(slug, fields),
      makeMate: ({ name, job, memory }: { name?: string; job?: string | null; memory?: unknown }) => {
        if (!store.teammates) return;
        const home = products().find((p) => !p.team?.direct && !p.practice && !p.personal);
        const made = store.teammates.create({ name, job, ...(home ? { product: home.slug } : {}) });
        store.teammates.remember(made.id, memory);
      },
      isDone: (key: string) => kept().handedOver().includes(key),
      markDone: (key: string) => kept().markHandedOver(key),
    });
    if (moved) onChange();
  }

  async function phoneOnce() {
    // Not before the app's handlers exist: a command taken then would be
    // marked refused for no reason of hers.
    if (!phoneInbox || phone!.ready?.() === false) return;
    try {
      await phoneInbox.syncOnce();
      // Told to the window only when it changes, not on every five-second pass.
      if (state.phoneError || !state.phoneSentAt) set({ phoneError: null, phoneSentAt: now() });
      else state.phoneSentAt = now();
    } catch (err) {
      const said = String((err as Error | undefined)?.message ?? err);
      if (state.phoneError !== said) set({ phoneError: said });
    }
  }

  function makePhoneInbox() {
    if (!phone) return null;
    const productOf = (slug: string) => products().find((p) => p.slug === slug) ?? null;
    // WHO IT SENDS AS, fixed now, and whether that is still who is signed in
    // (Codex's second review, finding 1).
    const owner = state.me?.id;
    const signedInAs = backend;
    if (!owner) return null;
    let inbox: ReturnType<typeof createPhoneInbox> | null = null;
    inbox = createPhoneInbox({
      // See TeamPhoneCalls: the inbox's PhoneCommand says every command names a project.
      backend: backend! as PhoneBackendCalls,
      owner,
      undoHoldMs: PHONE_UNDO_HOLD_MS,
      alive: () => phoneInbox === inbox && backend === signedInAs && state.me?.id === owner,
      device: phone.device?.() ?? null,
      projects: () => {
        const on = new Set(phoneProjectsOf(phone.projects(), owner, phoneEligible(products())));
        return products().filter((p) => on.has(p.slug)).map((p) => ({ slug: p.slug, name: p.name || p.slug, dir: p.dir || null, repoPath: p.repoPath || null }));
      },
      listItems: (slug) => { const p = productOf(slug); try { return p ? rowsOf(p.dir) : []; } catch { return []; } },
      historyOf: (slug, id, { all = false }: { all?: boolean } = {}) => { try { return store.readHistory(slug, id, { max: all ? Number.MAX_SAFE_INTEGER : SNAPSHOT_LIMITS.lines * 4 }); } catch { return []; } },
      runsOf: (slug, id) => {
        const p = productOf(slug);
        if (!p?.dir || !/^[\w-]+$/.test(id)) return [];
        try { return readRunTails(machineryPath(p.dir, path.join('sessions', id)), { newest: RUN_LIMITS.runs, chars: RUN_LIMITS.chars }); } catch { return []; }
      },
      apply: phone.apply,
      waitsOf: () => phone.waits?.() ?? null,
      liveOf: (slug, id) => phone.live?.(slug, id) ?? null,
      approvalsOf: () => phone.approvals?.() ?? [],
      readSettings: phone.readSettings ?? null,
      pinsOf: () => phone.pins?.() ?? {},
      onMacOf: () => phone.onMac?.() ?? {},
      repeatsOf: phone.repeats ?? null,
      teammatesOf: phone.teammates ?? null,
      version: phone.version ?? '',
      idleMs: phone.idleMs ?? null,
      // The lid shut: projects whose threads carry on in the cloud, and runs it started (shared/cloud-kit.mts).
      carrying: phone.carrying ?? null,
      kitsFor: phone.kitsFor ?? null,
      adopt: phone.adopt ?? null,
      cloudReplies: phone.cloudReplies ?? null,
      runHome: phone.runHome ?? null,
      newThreadKits: phone.newThreadKits ?? null,
      adoptNew: phone.adoptNew ?? null,
      asleep: phone.asleep ?? (() => false),
      toCarry: phone.toCarry ?? null,
      handedOver: phone.handedOver ?? (() => {}),
      takenBack: phone.takenBack ?? (() => {}),
      carriedFinished: phone.carriedFinished ?? (() => {}),
      // One file per person: what this Mac sent up for one account is not
      // what the next one to sign in here has.
      stateFile: phone.stateFile.replace(/(\.json)?$/, `.${owner}.json`),
      now,
      log,
    });
    return inbox;
  }

  function stopLoop() {
    if (timer) clearInterval(timer);
    timer = null;
    unsubscribe?.();
    unsubscribe = null;
  }

  function continuable(owner: string, threadId: string) {
    if (!backend || !threadShare || !state.me) throw new Error('sign in first');
    if (owner === state.me.id) throw new Error('that thread is yours already');
    const card = (state.cards ?? []).find((c) => c.personId === owner && c.threadId === threadId);
    const work = card ? threadShare.read(owner, threadId) : null;
    if (!work?.shared) throw new Error('that thread is not shared with you');
    // read() only finds a thread shared when its owner and id made a folder.
    return { card: card!, work: work as SharedThreadView & { dir: string } };
  }

  // Which tools you have, for a teammate wondering who to ask. Told on sign-in and
  // on every change. A failure is a stale line on a teammate's tile, nothing more.
  let connectionIds: (() => unknown) | null = null;
  async function publishConnections() {
    if (!backend || !connectionIds) return;
    try {
      await backend.setConnections?.(await connectionIds());
      await refreshTeam();
    } catch (err) { console.warn('zero: could not tell the team which tools you have connected:', (err as Error | undefined)?.message ?? err); }
  }

  async function signedIn(b: TeamBackend) {
    backend = b;
    const me = await backend.me();
    if (!me) throw new Error('signed in, but no person record came back');
    disk.setLineAuthor(me.id);
    process.env.AGENTBOX_PERSON_ID = me.id;
    set({ signedIn: true, me, error: null });
    // MY WORKSPACE IS NOT MADE HERE ANY MORE (w-f8d123be62, approved
    // 2026-10-05). It was, and that was the whole bug: the only caller was this
    // one, inside signing in, and this service is not even built on a Mac with
    // no team cloud. So the single-person app opened on no projects at all.
    // Everybody gets one at boot now (main/main.mts), signed in or not.
    await refreshTeam();
    void publishConnections();
    if (state.settling) set({ settling: false });
    phoneInbox = makePhoneInbox();
    // Off, the window shows no team and no Team / Private choice, so nothing
    // goes up, and what was up comes down as a private thread's card does.
    // A team without Pro shares nothing either.
    const listCards = (): SyncCard[] => (!sharing() || state.pro === false ? [] : [
      ...cardsFor({ products: products(), readItems: (p) => rowsOf(p.dir), since: state.me ? kept().getSince(state.me.id) : null, me: state.me?.id ?? null, running: runningIds(), wontStart: wontStart() }),
      ...(ownMates() ?? []).map((t) => mateCard(t, { now: t.now ?? null, running: !!t.running, at: t.updatedAt ?? t.createdAt ?? 0 })),
    ]);
    threadShare = createThreadShare({
      backend,
      me: me.id,
      myName: () => state.me?.name ?? null,
      nameOf: (personId: string) => state.people.find((p) => p.id === personId)?.name ?? null,
      root: path.join(accountRoot, '_team-threads', me.id),
      listCards,
      listThreads: () => {
        const threads = new Map<string, { item: PhoneItem; product: TeamProduct }>();
        for (const product of products()) {
          if (product.team?.direct) continue;
          for (const item of rowsOf(product.dir)) threads.set(item.id, { item, product });
        }
        return threads;
      },
      historyOf: (slug: string, id: string) => store.readHistory(slug, id, { max: Number.MAX_SAFE_INTEGER }),
      listProducts: () => store.listProducts({ includeArchived: true }),
      disk,
      accountRoot,
      storeRoot: store.config?.storeRoot,
      onChange,
      log,
      now,
      relay: (c, thread, orElse) => asks.relay(c, thread, orElse),
    });
    sync = createTeamSync({
      backend,
      disk,
      log,
      state: kept(),
      // ARCHIVED ONES COUNT AS HERE. Asked of the visible list, a shared
      // project you archived read as missing and was joined again beside it.
      listShared: () => { try { return listSharedProjects(store.listProducts({ includeArchived: true })); } catch { return []; } },
      joinProject: (project) => joinSharedProject(accountRoot, project, state.people.find((p) => p.id === project.createdBy)?.name?.split(/\s+/)[0] || null),
      listCards,
      teamIdOf: () => state.team?.id ?? null,
      threadShare,
      carrierOptions,
      now,
      findFile: ({ ref, project, meant }) => {
        const all = store.listProducts({ includeArchived: true });
        return findFileToSend({ ref, meant, products: all, conversation: { dir: project.dir, people: all.find((p) => p.dir === project.dir)?.team?.people ?? [] } });
      },
    });
    stopLoop();
    timer = setInterval(() => { syncNow(); }, intervalMs);
    timer.unref?.();
    unsubscribe = backend.subscribe(() => { syncNow(); });
    await syncNow();
  }

  return {
    // The two lists read every shared thread from disk and most callers want
    // only who you are, so each is worked out when first looked at, and kept.
    state: () => {
      let news: ReturnType<ThreadShare['fileNews']> | null = null;
      let talk: ReturnType<ThreadShare['talk']> | null = null;
      return {
        ...state,
        get sharedFileNews() { return (news ??= threadShare?.fileNews() ?? []); },
        get threadTalk() { return (talk ??= threadShare?.talk() ?? []); },
        ...(rooms ? { rooms: rooms.state() } : {}),
      };
    },
    rooms,
    /** What the desktop's banner was told arrived, for her phone's alerts (main/phone-alerts.mts). */
    phoneArrivals: (list: unknown[], needsYou: unknown[]) => phoneInbox?.arrivals(list, needsYou),

    // THREE TRIES AT START, because one dropped request left the app signed
    // out until it was restarted (measured 2026-10-01 on a loaded Mac: the
    // sign-in went through and the very next call failed). A session that is
    // simply not there is not an error and is not retried.
    // `started` says the first look for a saved sign-in is over, so the window
    // can tell "signed out" from "still finding out" and never flashes the
    // sign-in page at somebody who is signed in.
    async start() {
      if (!session?.configured) return state;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const b = await session.restore();
          if (b) await signedIn(b);
          set({ started: true, settling: false });
          return state;
        } catch (err) {
          set({ error: String((err as Error | undefined)?.message ?? err), settling: false });
          if (attempt < 2) await new Promise((r) => setTimeout(r, startRetryMs * (attempt + 1)));
        }
      }
      set({ started: true });
      return state;
    },

    async signIn() {
      let b: TeamBackend;
      try {
        b = await session!.signIn({ onUrl: (url) => set({ signingIn: { url } }), log });
      } finally {
        if (state.signingIn) set({ signingIn: null });
      }
      await signedIn(b);
      return state;
    },

    /** Open the waiting Google sign-in's own link again. False if none waits. */
    async reopenSignIn() {
      const url = state.signingIn?.url;
      if (!url || !session?.reopen) return false;
      log('team: Google sign-in: opening the browser again');
      await session.reopen(url);
      return true;
    },

    cancelSignIn() {
      return session?.cancelSignIn?.() ?? false;
    },

    async signInWithEmail(email: string, password: string) {
      if (!session?.signInWithPassword) throw new Error('this build cannot sign in with email');
      const b = await session.signInWithPassword(email, password);
      // An address confirmed in another browser never comes back here, so the
      // wait would hold the sign-in address for the hour.
      awaitingLink?.stopWaiting?.();
      awaitingLink = null;
      await signedIn(b);
      return state;
    },

    /** Signed in with the session an Agentbox Cloud sign-in made, unless already signed in. */
    async adoptSession(s: { supabaseUrl: string; access_token: string; refresh_token: string } | null) {
      if (state.signedIn || !s || !session?.adoptSession) return state;
      const b = await session.adoptSession(s);
      if (b) await signedIn(b);
      return state;
    },

    /** A new account: signed in at once, or { confirm: true } and `confirmation` signs in once the email's link is followed. */
    async signUp(email: string, password: string, name: string) {
      if (!session?.signUp) throw new Error('this build cannot make accounts');
      const out = await session.signUp({ email, password, name, log });
      if (out?.backend) { await signedIn(out.backend); return state; }
      awaitingLink?.stopWaiting?.();
      awaitingLink = out?.confirmed ? { confirmed: out.confirmed, failed: out.failed, resend: out.resend, stopWaiting: out.stopWaiting } : null;
      if (awaitingLink) waitOnTheLink(); else confirming = null;
      return { ...state, confirm: true };
    },

    /** How the waiting confirmation link ended: signed in, or why not. Null when none waits. */
    confirmation: () => confirming,

    /** Another copy of the link, for one that never came, ran out or was opened elsewhere. */
    async resendConfirmation() {
      if (!awaitingLink?.resend) throw new Error('Create the account again to get a new link.');
      await awaitingLink.resend();
      waitOnTheLink();
    },

    async signOut() {
      stopLoop();
      // While still signed in, so this Mac can say it has gone.
      await rooms?.stop().catch(() => {});
      await session!.signOut?.();
      disk.setLineAuthor(null);
      delete process.env.AGENTBOX_PERSON_ID;
      backend = null;
      sync = null;
      phoneInbox = null;
      threadShare = null;
      // Signed out is a known answer, so the window shows the sign-in page at once.
      state = { ...EMPTY, configured: !!session?.configured, started: true, phoneSite: site, phoneSiteQr: siteQr };
      onChange();
      return state;
    },

    async createTeam(name: unknown) {
      if (!backend) throw new Error('sign in first');
      const clean = String(name ?? '').trim();
      if (!clean) throw new Error('a team needs a name');
      const made = await backend.createTeam(clean);
      kept().setTeam(state.me!.id, made.id);
      await refreshTeam();
      return state;
    },

    // TEAM SETTINGS (2026-10-01): an invite page and team settings beside it.
    // The database decides who may (owners rename,
    // remove and cancel; anyone leaves); these only ask it and say what it said.
    async renameTeam(name: unknown) {
      if (!backend || !state.team) throw new Error('start or join a team first');
      const clean = String(name ?? '').trim();
      if (!clean) throw new Error('a team needs a name');
      await backend.renameTeam(state.team.id, clean);
      await refreshTeam();
      return state;
    },

    // Your name and photo, from Settings. `photo` null takes it away;
    // absent leaves it as it is.
    async updateMe({ name, photo }: { name?: unknown; photo?: PictureIn | null } = {}) {
      if (!backend?.setProfile || !state.me) throw new Error('sign in first');
      const fields: { name?: string; avatarUrl?: string | null } = {};
      if (name !== undefined) {
        const clean = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
        if (!clean) throw new Error('your name cannot be empty');
        fields.name = clean;
      }
      if (photo !== undefined) fields.avatarUrl = photo === null ? null : await savePicture('people', state.me.id, photo);
      const was = state.me.name ?? '';
      await backend.setProfile(fields);
      // Groups keep their own card; a failure there leaves Settings saved.
      await rooms?.followMe({ was, ...fields }).catch((err: Error) => log(`rooms: following your profile: ${err.message}`));
      const me = await backend.me();
      const people = state.team ? await backend.teamPeople(state.team.id).then(teamPeopleShown) : state.people;
      set({ me: me ?? state.me, people });
      return state;
    },

    // The owner's alone; the database refuses anyone else.
    async setTeamLogo(photo: PictureIn | null) {
      if (!backend?.setTeamLogo || !state.team) throw new Error('start or join a team first');
      const url = photo === null ? null : await savePicture('teams', state.team.id, photo);
      await backend.setTeamLogo(state.team.id, url);
      set({ team: { ...state.team, logoUrl: url } });
      return state;
    },

    bindConnections(ids: () => unknown) { connectionIds = ids; void publishConnections(); },
    publishConnections,

    // A line you write about yourself, held until the end of today, tomorrow
    // or this week, or until you clear it. Saying nothing clears it.
    async setStatus({ text, hold = 'open', until }: { text?: unknown; hold?: string; until?: number } = {}) {
      if (!backend) throw new Error('sign in first');
      const status = await backend.setStatus({ text, until: statusEnds({ hold, until }, now()) });
      set({ me: { ...state.me!, status } });
      return state;
    },

    // With `handTo`, their open work goes to that person and each of their AI
    // teammates to whoever `mates` names, or nobody (paused).
    async removeMember(personId: string, { handTo = null, mates = [] }: { handTo?: string | null; mates?: { id?: string; to?: string | null }[] } = {}) {
      if (!backend || !state.team) throw new Error('start or join a team first');
      if (personId === state.me?.id) throw new Error('to leave the team, use Leave team');
      const person = state.people.find((p) => p.id === personId);
      const handover = handTo ? {
        handTo,
        name: person?.name ?? '',
        mates: (state.teamMates ?? []).filter((m) => m.owner === personId).map((m) => ({
          id: m.id, name: m.name, job: m.job, to: mates.find((c) => c?.id === m.id)?.to ?? null,
        })),
      } : null;
      if (handover && !state.people.some((p) => p.id === handTo && p.id !== personId)) throw new Error('hand their work to somebody on the team');
      await backend.removeMember(state.team.id, personId, handover);
      await refreshTeam();
      if (handover) await syncNow();
      return state;
    },

    async leaveTeam() {
      if (!backend || !state.team || !state.me) throw new Error('you are not on a team');
      await backend.removeMember(state.team.id, state.me.id);
      kept().setTeam(state.me.id, '');
      await refreshTeam();
      return state;
    },

    async cancelInvite(email: string) {
      if (!backend || !state.team) throw new Error('start or join a team first');
      await backend.cancelInvite(state.team.id, email);
      await refreshTeam();
      return state;
    },

    // JOIN A TEAM BECAUSE ITS INVITE WAS ANSWERED YES, and only then. A Mac
    // already in a team does not move: that is a choice nobody offers here.
    async acceptInvite(teamId: string) {
      if (!backend || !state.me) throw new Error('sign in first');
      if (state.team) throw new Error(`this computer is already in ${state.team.name}`);
      if (!state.invites.some((i) => i.teamId === teamId)) throw new Error('that invite is no longer waiting');
      await backend.acceptInvite(teamId);
      kept().setTeam(state.me.id, teamId);
      await refreshTeam();
      await syncNow();
      return state;
    },

    async invite(email: unknown) {
      if (!backend || !state.team) throw new Error('start or join a team first');
      const clean = String(email ?? '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error(`${clean || 'that'} is not an email address`);
      await backend.invite(state.team.id, clean);
      // So the settings page lists it as invited straight away.
      await refreshTeam().catch(() => {});
      return state;
    },

    // Share a local project with the whole team or with specific people. The
    // project keeps one cloud id for good (markShared), so changing who sees
    // it is the same project.
    async share(slug: string, { visibility = 'team', people = [] }: { visibility?: string; people?: string[] } = {}) {
      if (!backend || !state.team) throw new Error('start or join a team first');
      const product = products().find((p) => p.slug === slug);
      if (!product) throw new Error(`no project ${slug}`);
      const team = markShared(product.dir, { teamId: state.team.id, visibility, people, sharedBy: state.me!.id })!;
      await backend.shareProject({ id: team.projectId, teamId: state.team.id, name: product.name, visibility: team.visibility, people: team.people });
      onChange();
      await syncNow();
      return state;
    },

    // A MESSAGE TO A PERSON (approved 2026-10-01: people get messages, never
    // tasks). It goes into the record the two of them share, made the first
    // time and reused after, and it waits in their inbox until they answer.
    /** The conversation in a message record: its newest row, if it has one. */
    conversation(to: string | string[] | null | undefined) {
      const me = state.me?.id;
      if (!me || !to) return null;
      const product = directWith(me, to);
      const convo = product ? conversationIn(product.slug) : null;
      return convo ? { product: product.slug, id: convo.id } : null;
    },

    /**
     * `priority` is the level the sender picked on the card, and it counts on
     * the FIRST message only (w-7ba439c883): the conversation's place in the
     * other person's inbox was settled when it opened, and a reply three days
     * later is not a chance to lift it. Nothing picked means nothing sent, so
     * the row keeps composeItem's 0, which the inbox reads as Medium.
     */
    async message(toIn: string | string[] | null | undefined, body: unknown, priority?: number | null, files: AttachmentFile[] = [], { voice, forAgent, subject }: MessageExtras = {}) {
      if (!backend || !state.team || !state.me) throw new Error('start or join a team first');
      const me = state.me.id;
      // One person or a few: the same conversation for the same people.
      const others = [...new Set(([] as string[]).concat(toIn ?? []).filter((p) => p && p !== me))].sort();
      if (!others.length) throw new Error('pick someone to message');
      if (others.length > 11) throw new Error('a message goes to at most eleven people');
      if (others.some((p) => !state.people.some((q) => q.id === p))) throw new Error('that person is not on your team');
      const words = String(body ?? '').trim();
      const carried = (Array.isArray(files) ? files : []).filter((f) => f && (f.dataBase64 || f.srcPath));
      if (!words && !carried.length) throw new Error('a message needs some words');
      const product = await recordWith(me, others);
      // ITS FILES, saved into the conversation now that there is one, and
      // linked under the words the way the reply box links them. The sync
      // sends each one on before the line that names it (./sync.mts).
      const text = [words, attachmentMarkdown(saveAttachments(product.dir, carried))].filter(Boolean).join('\n\n');
      // ONE CONVERSATION PER PERSON (decided 2026-10-01 from user research:
      // people expect to click a name and see what was said before, and a
      // subject line on every message between two coworkers makes talking
      // feel like filing tickets). So a message goes on the end of the
      // conversation the two of you already have, reopened if it was put away,
      // and only the first message ever starts one. Work stays in threads; this
      // is talk.
      // Named by its words; a message that is only files is named by them.
      // A SUBJECT IS A PIECE OF WORK, so it gets a row of its own beside the
      // conversation: its own name, Done, files and comments.
      const about = String(subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const title = about || shortTitle(words) || (carried.length === 1 ? String(carried[0].name ?? 'A file') : `${carried.length} files`);
      const convo = about ? null : conversationIn(product.slug);
      if (convo) {
        store.answerItem(product.slug, convo.id, { answer: text, voice, forAgent });
        // Who answers next is whoever did not speak last (shared/team-rules.mts,
        // `inMyInbox`); the assignee stays for a Mac on an older build.
        store.teamPatch(product.slug, convo.id, { assignee: others[0] });
        onChange();
        await syncNow();
        return store.readItem(product.slug, convo.id);
      }
      const level = Number.isFinite(priority) && priority! > 0 ? Math.trunc(priority!) : 0;
      const item = store.composeItem(product.slug, { title, body: text, priority: level, assignee: others[0], people: [me, ...others], voice, forAgent, ...(about ? { labels: [WORK_THREAD] } : {}) });
      onChange();
      await syncNow();
      return item;
    },

    /**
     * MOVE A MESSAGE TO A NEW THREAD: it and its replies in thread open a thread
     * about that work with the same people, and a link is left under it. The
     * words are quoted under the mover's name, since a line can only be written
     * as its writer; the conversation keeps every word.
     */
    async moveToThread({ product: slug, id, on }: { product?: string; id?: string; on?: unknown } = {}) {
      if (!backend || !state.team || !state.me) throw new Error('start or join a team first');
      const product = products().find((p) => p.slug === slug && p.team?.direct);
      if (!product) throw new Error('only a message in a conversation can move to a new thread');
      const row = store.readItem(slug!, id!);
      if (!row || isTaskRow(row)) throw new Error('only a message in a conversation can move to a new thread');
      const lines = store.readHistory(slug!, id!, { max: Number.MAX_SAFE_INTEGER }).filter((l): l is TeamHistoryLine => !!l);
      const edits = row.edits ?? {};
      const wordsOf = (l: TeamHistoryLine) => {
        const e = edits[l.uid as string];
        if (e?.gone) return '';
        return String(e?.text ?? l.patch?.answer ?? l.patch?.body ?? '').trim();
      };
      const first = lines.find((l) => l.uid === on && (l.patch?.answer || l.patch?.body));
      if (!first || !wordsOf(first)) throw new Error('that message is not in this conversation');
      const said = [first, ...lines.filter((l) => l.patch?.inReplyTo === on && wordsOf(l) && !MOVED_NOTE.test(wordsOf(l)))];
      const me = state.me.id;
      const myFirstName = state.me.name?.split(/\s+/)[0] || 'Me';
      const nameOf = (by: string | undefined) => (by === me ? 'You' : (state.people.find((p) => p.id === by)?.name ?? 'Someone').split(/\s+/)[0]);
      const others = [...new Set([...(product.team!.people ?? []), product.team!.sharedBy].filter((p): p is string => !!p && p !== me))];
      const from = isWorkThread(row) ? (row.label || row.title)!.replace(/[[\]\\]/g, '') : 'the conversation';
      const body = [...said.map((l) => `${l.by === me ? myFirstName : nameOf(l.by)}: ${wordsOf(l)}`), `Moved from [${from}](${id}).`].join('\n\n');
      // The longest sentence carries the work; the first is often "A as well."
      const sentences = wordsOf(first).replace(/!?\[[^\]]*\]\([^)]*\)/g, ' ').split(/(?<=[.?!])\s+/);
      const title = shortTitle(sentences.reduce((a, b) => (b.length > a.length ? b : a), '')) || 'Moved messages';
      const made = store.composeItem(slug!, { title, body, assignee: others[0], people: [me, ...others], labels: [WORK_THREAD] });
      store.answerItem(slug!, id!, { answer: `Moved to a new thread: [${title.replace(/[[\]\\]/g, '')}](${made.id})`, inReplyTo: first.uid });
      onChange();
      await syncNow();
      return made;
    },

    /**
     * Words to someone else's AI teammate. They go to its owner, in the record the
     * two of you share, because only its owner directs it (their copy decides
     * whether it wakes: shared/teammate-reach.mts).
     */
    async messageMate({ owner, mate, text }: { owner?: string; mate?: string; text?: unknown } = {}) {
      if (!state.me) throw new Error('sign in first');
      if (owner === state.me.id) throw new Error('that one is yours: write to it on its page');
      const it = (state.teamMates ?? []).find((m) => m.id === mate && m.owner === owner);
      if (!it) throw new Error('that AI teammate is no longer on the team');
      return this.message(owner, text, undefined, [], { forAgent: { id: it.id, name: it.name } });
    },

    /**
     * A TASK TO ONE PERSON. Its own row in the record you two share, never your
     * project, so it reaches them and no agent starts on it on either Mac
     * (shared/team-rules.mts). A file with a `rel` is one the words name: its
     * links are pointed at the copy.
     */
    async giveTask(toIn: string | string[] | null | undefined, { title, body, priority, due, files = [], voice, visibility, visibleTo, blockedBy, ask, keepTitle }: TaskInput = {}) {
      if (!backend || !state.team || !state.me) throw new Error('start or join a team first');
      const me = state.me.id;
      const list = [...new Set(([] as string[]).concat(toIn ?? []).filter(Boolean))];
      if (list.length !== 1) throw new Error('a task goes to one person; send it as a message to several');
      const [to] = list;
      if (to === me) throw new Error('that task would be to yourself');
      if (!state.people.some((p) => p.id === to)) throw new Error('that person is not on your team');
      const words = String(body ?? '').trim();
      const carried = (Array.isArray(files) ? files : []).filter((f) => f && (f.dataBase64 || f.srcPath));
      const names = state.people.filter((p) => p.id !== me).map((p) => p.name ?? '');
      const named = (keepTitle ? String(title ?? '').trim() : '') || taskTitle(String(title ?? ''), names, words)
        || (carried.length === 1 ? String(carried[0].name ?? 'A file') : `${carried.length} files`);
      if (!words && !carried.length && !String(title ?? '').trim()) throw new Error('a task needs some words');
      const product = await recordWith(me, [to]);
      const saved = saveAttachments(product.dir, carried);
      const moved = carried.map((f, k): [string | undefined, SavedAttachment] => [f.rel, saved[k]]).filter((m): m is [string, SavedAttachment] => !!m[0]);
      let text = words;
      // The links first, so what is left of a path is only ever prose.
      for (const [rel, copy] of moved) text = text.split(`](${rel})`).join(`](${copy.rel})`);
      // A path of the sender's ending in the file is the file: the whole of it becomes the link, or a cut-down path is left to send.
      const quoted = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const [rel, copy] of moved) text = text.replace(new RegExp(`(?<![\\w(\\]])(?:~|/)[^\\s()\\[\\]\`]*/${quoted(rel)}(?![\\w/])`, 'g'), `[${copy.name}](${copy.rel})`);
      // The file's own path alone on its line is the file too: a bare name in its place opens nothing for the receiver.
      // Inside a sentence it stays a name, with the link at the foot: the receiver's view opens a file link only on a line of its own.
      for (const [rel, copy] of moved) if (rel.includes('/')) text = text.replace(new RegExp(`^(\\s*(?:>\\s?)*)${quoted(rel)}[ \\t]*$`, 'gm'), (_m, lead: string) => `${lead}${/\.(?:png|jpe?g|gif|webp|svg)$/i.test(copy.name) ? '!' : ''}[${copy.name}](${copy.rel})`);
      for (const [rel, copy] of moved) text = text.split(rel).join(copy.name);
      const unlinked = saved.filter((s) => !text.includes(`](${s.rel})`));
      const full = [text, attachmentMarkdown(unlinked)].filter(Boolean).join('\n\n') || named;
      const level = Number.isFinite(priority) && priority! > 0 ? Math.trunc(priority!) : 0;
      // No word on who sees it leaves the task between the two of you, as tasks always were.
      const seen = visibility === 'team' ? { visibility: 'team' }
        : visibility === 'people' && Array.isArray(visibleTo) && visibleTo.length ? { visibility: 'people', visibleTo: [...new Set(visibleTo.map(String))] } : {};
      const blocks = (Array.isArray(blockedBy) ? blockedBy : []).filter((id) => typeof id === 'string' && /^(person|card|name):./.test(id));
      const item = store.composeItem(product.slug, {
        title: named, body: full, priority: level, assignee: to, ...(due ? { due } : {}), people: [me, to], labels: [GIVEN_TASK], voice,
        ...seen, ...(blocks.length ? { blockedBy: blocks } : {}), ...(ask ? { ask } : {}),
      });
      onChange();
      await syncNow();
      return item;
    },

    /**
     * GIVE A THREAD TO A PERSON: its new name, brief, priority, due day and files
     * go as a task, and the thread closes here saying who has it. The close is
     * in your hand rather than the app's, or Done would read it as news and put
     * it in your own Needs you.
     */
    async handOn({ product: slug, id, to, note = '' }: { product: string; id: string; to: string; note?: string }) {
      if (!backend || !state.team || !state.me) throw new Error('start or join a team first');
      const product = products().find((p) => p.slug === slug);
      const row = product ? store.readItem(slug, id) : null;
      if (!product || !row) throw new Error('that thread is gone');
      if (product.team?.direct) throw new Error('a conversation cannot be handed on');
      if (row.status === 'done') throw new Error('that thread is finished');
      const person = state.people.find((p) => p.id === to);
      if (!person) throw new Error('that person is not on your team');
      if (to === state.me.id) throw new Error('that thread is yours already');
      const { words, files, tooBig } = await briefOfThread(row, product);
      const title = shownTitle(row);
      const change = changeOfThread(product, id, title);
      const withCommits = change.files.length ? await changeWithCommits(change.files[0].srcPath, product.repoPath, id, MAX_MESSAGE_FILE_BYTES) : null;
      const changeFiles: AttachmentFile[] = withCommits ? [{ name: change.name, dataBase64: withCommits.toString('base64') }] : change.files;
      const giver = state.me.name?.split(/\s+/)[0] || 'the giver';
      const loose = change.loose ? `Not committed yet: this work is only on ${giver}'s computer. The file below holds every edit the agent made.` : '';
      const left = tooBig.length ? `(Not sent: ${tooBig.join(', ')}, over 10 MB. Ask ${state.me.name || 'me'} for ${tooBig.length === 1 ? 'it' : 'them'}.)` : '';
      // What the giver wants from them comes first, over the thread's own words.
      const brief = [String(note ?? '').trim(), words, loose, left].filter(Boolean).join('\n\n');
      // The task leads back to the thread, opened to them as Share's Send opens it.
      const seen = seenNow(row, product, kept().getSince(state.me.id));
      if (seen !== 'team') store.threadEdit(slug, id, openTo(seen, row.visibleTo, [to]));
      const link = threadLink(state.me.id, id);
      const made = await this.giveTask(to, {
        title,
        body: link ? sentWords(row.label || row.title || '', link, brief) : brief,
        keepTitle: true,
        priority: row.priority, due: row.due && row.due !== 'none' ? row.due : undefined, files: sentInOrder(files, changeFiles),
      });
      // The asks on it end with it: what they say back would come to a thread you no longer hold.
      for (const r of store.listItems()) {
        const a = askOf(r as never);
        if (!a || a.owner !== state.me.id || a.thread !== id || !askIsOpen(r as never)) continue;
        try { store.answerItem(r.product, r.id, { answer: `${giver} handed this thread to ${person.name || 'a teammate'}.`, status: 'done' }); } catch (err) { log(`asks: ${(err as Error).message}`); }
      }
      // As your own words: a note would be drawn as the agent's checkpoint.
      const said = String(note ?? '').trim();
      store.answerItem(slug, id, { answer: `Given to ${person.name || 'a teammate'}.${said ? `\n\n${said}` : ''}`, status: 'done' });
      onChange();
      return made;
    },

    /**
     * ASK SOMEONE FOR HELP OR A REVIEW ON YOUR THREAD, KEEPING IT YOURS. It is
     * opened to them, and a task names the thread and the step you picked. With
     * help, what they write there goes to the agent until they hand it back.
     */
    async askTeammate({ product: slug, id, to, kind, note = '', step = '' }: { product: string; id: string; to: string; kind: string; note?: string; step?: string }) {
      if (!backend || !state.team || !state.me) throw new Error('start or join a team first');
      if (kind !== 'help' && kind !== 'review') throw new Error('ask for help or a review');
      const product = products().find((p) => p.slug === slug);
      const row = product ? store.readItem(slug, id) : null;
      if (!product || !row) throw new Error('that thread is gone');
      if (product.team?.direct) throw new Error('a conversation cannot be asked about');
      const person = state.people.find((p) => p.id === to);
      if (!person) throw new Error('that person is not on your team');
      if (to === state.me.id) throw new Error('that thread is yours already');
      const seen = seenNow(row, product, kept().getSince(state.me.id));
      if (seen !== 'team') store.threadEdit(slug, id, openTo(seen, row.visibleTo, [to]));
      const title = shownTitle(row) || 'A thread';
      const link = threadLink(state.me.id, id);
      const files = sentInOrder((await briefOfThread(row, product)).files, changeOfThread(product, id, title).files);
      const brief = askBody({ kind, owner: state.me.name?.split(/\s+/)[0] || 'A teammate', helper: person.name?.split(/\s+/)[0] || null, note: String(note), step: String(step) });
      const made = await this.giveTask(to, {
        title,
        body: link ? sentWords(String(row.label || row.title || 'A thread'), link, brief) : brief,
        priority: row.priority,
        files,
        keepTitle: true,
        ask: {
          kind, owner: state.me.id, thread: id, product: slug,
          ...(String(step).trim() ? { step: String(step).trim().slice(0, 1200) } : {}),
          ...(String(note).trim() ? { note: String(note).trim().slice(0, 1200) } : {}),
        },
      });
      onChange();
      return made;
    },

    /** The person asked hands it back: their words and verdict close the task, and the owner's copy puts them on the thread. */
    async handBack({ product: slug, id, verdict = 'done', words = '' }: { product: string; id: string; verdict?: string; words?: string }) {
      if (!state.me) throw new Error('sign in first');
      const row = store.readItem(slug, id);
      const a = askOf(row as never);
      if (!row || !a) throw new Error('that ask is gone');
      if (row.assignee !== state.me.id) throw new Error('that ask is not yours to hand back');
      if (!askIsOpen(row as never)) throw new Error('that was already handed back');
      const said = String(words ?? '').trim();
      const dir = products().find((p) => p.slug === slug)?.dir;
      if (!dir) throw new Error('that ask is gone');
      // Approved on the review's page or on the owner's thread: both are yours to name.
      const held = row as typeof row & { artifacts?: { approvals?: { file: string; by: string | null; ts: number }[] }; wrote?: { ask?: { ts?: number } } };
      const onThread = marksOf((threadShare?.read(a.owner, a.thread).lines ?? [])
        .filter((l) => l.patch?.artifact)
        .map((l) => ({ ...(l.patch!.artifact as object), by: l.by ?? null, ts: l.ts, uid: l.uid ?? null })) as never).approvals;
      // Tagged more than once on the thread, one answer answers every tag. The others close
      // first, so the owner's copy carries them with this one as one message (asks.mts).
      const others = a.kind === 'help' ? asksOnMe(store.listItems().filter((i) => i.product === slug) as never, state.me.id, a.owner, a.thread).filter((o) => o.id !== id) : [];
      const since = Math.min(held.wrote?.ask?.ts ?? row.createdAt ?? 0, ...others.map((o) => o.wrote?.ask?.ts ?? o.createdAt ?? Infinity));
      const approvedFiles = approvedDuring([...(held.artifacts?.approvals ?? []), ...onThread], { by: state.me.id, from: since });
      for (const other of others) {
        disk.updateWorkItem(dir, other.id, { verdict: 'done' }, { source: 'founder' });
        store.answerItem(slug, other.id, { status: 'done' });
      }
      // Before the close, so the owner's copy never reads a close without its verdict.
      disk.updateWorkItem(dir, id, { verdict: verdict === 'yes' || verdict === 'changes' ? verdict : 'done', ...(approvedFiles.length ? { approvedFiles } : {}) }, { source: 'founder' });
      store.answerItem(slug, id, { ...(said ? { answer: said } : {}), status: 'done' });
      onChange();
      await syncNow();
      return { ok: true };
    },

    /** A task's words and files, for a new thread of your own: its links would point at nothing there. */
    taskBrief(slug: string, id: string) {
      const product = products().find((p) => p.slug === slug);
      const row = product ? store.readItem(slug, id) : null;
      if (!product || !row || !isTaskRow(row)) throw new Error('that task is gone');
      const files: { name: string; srcPath: string }[] = [];
      const body = String(row.body ?? row.title ?? '').replace(/!?\[([^\]\n]*)\]\(attachments\/([^)\s]+)\)\n?/g, (_: string, name: string, file: string) => {
        const srcPath = path.join(product.dir, 'attachments', path.basename(file));
        if (fs.existsSync(srcPath)) files.push({ name: name || path.basename(file), srcPath });
        return '';
      }).trim();
      // The line the ask says to its helper is not for an agent.
      return { title: row.label || row.title, body: askOf(row as never) ? withoutAskLead(body) : body, files };
    },

    /** A teammate's shared thread as this copy holds it: its messages, comments and folder. */
    threadWork(owner: string, threadId: string) {
      return threadShare?.read(owner, threadId) ?? { shared: false, lines: [], earlier: 0, product: null, dir: null };
    },

    /**
     * What a thread of your own starts with when you carry on a teammate's.
     * Only one whose card you can read and whose work is here: a private thread
     * never reaches this copy, so it can never be seeded from.
     */
    async continueBrief(owner: string, threadId: string) {
      const { work, card } = continuable(owner, threadId);
      const nameOf = (id: string | undefined) => (state.people ?? []).find((p) => p.id === id)?.name?.split(/\s+/)[0] ?? null;
      const brief = briefToContinue({ work, title: card.title as string | undefined, ownerName: nameOf(owner) ?? 'A teammate', nameOf });
      return { ...brief, from: { personId: owner, threadId } };
    },

    /** Tells the owner, once their thread has been carried on. */
    async continuedThread(owner: string, threadId: string) {
      continuable(owner, threadId);
      await backend!.addThreadComment(owner, threadId, CONTINUED_NOTE);
      await threadShare!.refreshComments();
      onChange();
      syncNow();
      return state;
    },

    /** The teammates' threads this person may search, each with a stamp that changes with it (main/everything-found.mts). */
    sharedThreads: () => readableSharedThreads({ cards: state.cards, me: state.me?.id ?? null, folders: threadShare?.folders() ?? [] }),

    /** Those folders, as projects the file pane can read. */
    sharedThreadProducts: () => threadShare?.products() ?? [],

    /** A teammate's file by the sha256 of its bytes, from a thread shared with this person (thread-share.mts). */
    sharedFileByHash: (hash: string, o?: { fetch?: boolean }) => threadShare?.fileByHash(hash, o) ?? Promise.resolve(null),

    // Words to a thread's owner. The cloud decides who may: whoever can read the card.
    async commentOnThread(owner: string, threadId: string, text: unknown) {
      if (!backend || !threadShare) throw new Error('sign in first');
      const words = String(text ?? '').trim();
      if (!words) throw new Error('a comment needs some words');
      await backend.addThreadComment(owner, threadId, words);
      await threadShare.refreshComments();
      onChange();
      syncNow();
      return state;
    },

    /** Folders and where files sit, as the cloud holds them for this person. Null with no team to reach. */
    fileFolders() {
      if (!backend?.fileFolders || !state.team) return null;
      const teamId = state.team.id;
      return {
        read: async () => ({ folders: await backend!.fileFolders!(), places: await backend!.filePlaces!() }),
        putFolder: (row: unknown) => backend!.putFileFolder!(teamId, row),
        place: (owner: string, threadId: string, row: unknown) => backend!.placeFile!(owner, threadId, row),
      };
    },

    /** What the live relay is shown to let this person into their team's rooms. Null signed out. */
    async liveToken(): Promise<string | null> {
      return (await backend?.liveToken?.().catch(() => null)) ?? null;
    },

    /** The team's version line (main/version-line.mts). Null with no team to reach. */
    fileVersions() {
      if (!backend?.addFileVersion || !state.team) return null;
      const teamId = state.team.id;
      return {
        append: (row: unknown) => backend!.addFileVersion!(teamId, row),
        read: () => backend!.fileVersions!(teamId),
      };
    },

    // A note, resolve, approval or "seen" on a file of a teammate's thread. Kept on
    // this computer first, so a comment typed with no connection is not lost.
    async markSharedFile(owner: string, threadId: string, mark: unknown) {
      if (!backend || !threadShare) throw new Error('sign in first');
      const kept = await threadShare.addMark(owner, threadId, mark);
      if (!kept) throw new Error('that note could not be read');
      onChange();
      syncNow();
      return state;
    },

    /** This person opened a conversation: once per new message, the cloud says when. */
    async seen(slug: string, id: string) {
      if (!backend?.markSeen || !state.me) return false;
      const product = products().find((p) => p.slug === slug && p.team?.direct);
      const row = product ? store.readItem(slug, id) : null;
      if (!product || !row) return false;
      const key = `${slug}/${id}`;
      if ((seenSent.get(key) ?? -1) >= (row.updatedAt ?? 0)) return false;
      seenSent.set(key, row.updatedAt ?? 0);
      try { await backend.markSeen(product.team!.projectId, id); } catch (err) { seenSent.delete(key); log(`team: read mark: ${(err as Error).message}`); return false; }
      return true;
    },

    syncNow,
    /** "Try again" on a file in a conversation that was not delivered. */
    async retryFile({ product, src }: { product?: string; src?: unknown }) {
      const dir = products().find((p) => p.slug === product && p.team?.direct)?.dir;
      if (!dir || !sync?.retryCarried || !(await sync.retryCarried(dir, plainRef(String(src ?? ''))))) return false;
      await syncNow();
      return true;
    },
    /** This person's live link for one of their files, or why there is none. */
    async fileLink(source: string, hashNow: string | null = null, versionNow: number | null = null) {
      if (!linkSite) return { site: null, signedIn: !!state.me, link: null };
      if (!backend?.fileLinkFor || !state.me) return { site: linkSite, signedIn: false, link: null };
      let l = await backend.fileLinkFor(source);
      if (l?.changedOnWeb) {
        await linkEditsOnce(true);
        l = await backend.fileLinkFor(source);
      }
      if (!l) return { site: linkSite, signedIn: true, link: null };
      // `current`: the link holds the very copy on screen. `ahead`: it holds a later version than the one on screen,
      // or an edit made on its page that is not in the files yet, which Update link must not go over.
      const current = hashNow == null || l.hash === hashNow;
      const ahead = !current && (l.changedOnWeb || (versionNow != null && l.version > versionNow));
      return { site: linkSite, signedIn: true, link: { ...l, url: linkAddress(linkSite, l.token), current, ahead } };
    },
    /** Where a shared file is on this computer, so an edit made on its page can come home beside it. */
    rememberLinkPlace(source: string, file: string) {
      const had = kept().getLinkPlace(source);
      if (had?.path !== file) kept().setLinkPlace(source, { ...had, path: file });
    },
    async setFileLinkAccess(token: string, access: string, can: string) {
      if (!backend?.setFileLinkAccess || !state.me) throw new Error('Sign in first.');
      await backend.setFileLinkAccess(token, access, can);
    },
    async fileLinkPeople(token: string) {
      if (!backend?.fileLinkPeople || !state.me) return [];
      return backend.fileLinkPeople(token);
    },
    async setFileLinkPerson(token: string, email: string, can: string | null) {
      if (!backend?.setFileLinkPerson || !backend.fileLinkPeople || !state.me) throw new Error('Sign in first.');
      await backend.setFileLinkPerson(token, email, can);
      return backend.fileLinkPeople(token);
    },
    /** Shares the file, or puts this copy of it in its live link. */
    async shareFile({ source, name, kind, type, body, version, hash, path: file }: FileLinkShare) {
      if (!linkSite) throw new Error('This cloud has no website to share files on.');
      if (!backend?.shareFile || !state.me) throw new Error('Sign in to share a link.');
      if (kind !== 'video') {
        await backend.shareFile({ source, name, kind, type, body, version, hash });
        return this.fileLink(source, hash);
      }
      if (!file || !hash || !backend.putLinkPiece || !backend.linkPiecesHeld || !backend.fileLinkFor) throw new Error('This copy cannot share films yet.');
      const { pieces } = JSON.parse(body) as { pieces: number };
      const { linkPiecesHeld, putLinkPiece } = backend;
      const putAll = async (token: string) => {
        const held = new Set(await linkPiecesHeld(token, hash));
        for (let n = 0; n < pieces; n++) if (!held.has(n)) await putLinkPiece(`${token}/${hash}/${n}`, filmPiece(file, n));
      };
      // A live link moves to the new copy only once all of it is up, so nobody opening it meets half a film.
      const had = await backend.fileLinkFor(source);
      if (had) {
        await putAll(had.token);
        await backend.shareFile({ source, name, kind, type, body, version, hash });
      } else {
        const token = String(await backend.shareFile({ source, name, kind, type, body, version, hash }));
        try { await putAll(token); } catch (err) {
          await backend.stopFileLink?.(token).catch(() => {});
          throw err;
        }
      }
      const live = await backend.fileLinkFor(source);
      if (live && backend.clearLinkPieces) await backend.clearLinkPieces(live.token, hash).catch((err: Error) => log(`file link: old pieces stay: ${err.message}`));
      return this.fileLink(source, hash);
    },
    /** A file someone shared by its link, as anyone with the link reads it, with its bytes. */
    async readFileLink(token: string) {
      const b = backend ?? (await session?.anyone?.()) ?? null;
      if (!b?.fileLinkView) throw new Error('This copy has no cloud to read shared files from.');
      const { stopped, file } = await b.fileLinkView(token);
      if (!file) throw new Error(stopped ? 'This link was stopped. Ask whoever sent it for a new one.' : 'This link does not work. Check it with whoever sent it.');
      let bytes: Buffer;
      if (file.kind === 'video') {
        const { pieces, hash } = JSON.parse(file.body) as { pieces: number; hash: string };
        const parts: Buffer[] = [];
        for (let n = 0; n < pieces; n++) {
          const got = await b.linkPiece?.(`${token}/${hash}/${n}`);
          if (!got) throw new Error('This film did not come through. Try again.');
          parts.push(got);
        }
        bytes = Buffer.concat(parts);
      } else bytes = Buffer.from(file.body, file.kind === 'image' || file.kind === 'pdf' ? 'base64' : 'utf8');
      // The review on the link comes in with the file; a cloud that will not say leaves it out.
      const comments = await b.fileLinkComments?.(token).catch(() => []) ?? [];
      return { file, bytes, comments };
    },
    /** Every live link of this person's, for the one list of what they made public. */
    async fileLinks() {
      if (!linkSite || !backend?.myFileLinks || !state.me) return { site: linkSite, links: [] };
      const links = await backend.myFileLinks();
      return { site: linkSite, links: links.map((l) => ({ ...l, url: linkAddress(linkSite, l.token) })) };
    },
    async stopFileLink(token: string) {
      if (!backend?.stopFileLink || !state.me) throw new Error('Sign in first.');
      await backend.stopFileLink(token);
      // The cloud's cache serves a stopped link's pieces until they are deleted.
      for (let tries = 1; backend.clearLinkPieces; tries++) {
        try { await backend.clearLinkPieces(token, null); break; } catch (err) {
          if (tries === 3) { log(`file link: a stopped film's pieces stay: ${(err as Error).message}`); break; }
          await new Promise((r) => setTimeout(r, 1000 * tries));
        }
      }
    },
    /** The comments people left on a link's page, and the owner's answer to them. */
    async fileLinkComments(token: string) {
      if (!backend?.fileLinkComments || !state.me) return [];
      return backend.fileLinkComments(token);
    },
    async commentOnFileLink(token: string, text: unknown, place: unknown = null) {
      if (!backend?.commentOnFileLink || !state.me) throw new Error('Sign in first.');
      const words = String(text ?? '').trim();
      if (!words) throw new Error('Write something first.');
      await backend.commentOnFileLink(token, words, cleanPlace(place as RawPlace | null) ?? null);
      return backend.fileLinkComments!(token);
    },
    /** A first name for the tile that says whose computer a file waits for. */
    firstNameOf: (id: string | null) => (state.people ?? []).find((p) => p.id === id)?.name?.split(/\s+/)[0] ?? null,
    stop: stopLoop,
  };
}

const MAX_FILES_HANDED_ON = 20;
// A thread's id or branch in prose, as renderer/src/ticket-references.ts finds it; not inside a path or a link.
const THREAD_ID = /(?<![\w/.:@-])(agentbox\/)?(w-[a-f0-9]{10})(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?(?![\w/-]|\.[a-z0-9])/gi;
// The link a move leaves under a message, which a second move does not carry.
const MOVED_NOTE = /^Moved to a new thread: \[[^\]]*\]\(w-[0-9a-f]{10}\)$/;

// Where the service keeps its sync cursors: beside the store's own records.
export function teamStateFile(storeRoot: string) {
  return path.join(storeRoot, '.team-sync.json');
}
