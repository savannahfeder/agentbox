// Mirrors of what the main process derives. The fold itself lives in
// shared/work-items.mts; these are just the shapes that cross the bridge.

import type { Engine } from '../../shared/engines.mts';
import type { AgentVoice } from '../../shared/agent-voice.mts';
import type { CarryState } from '../../shared/carried-files.mts';
import type { FileLinkAsk, FileLinkState, LinkAccess, LinkCan, LinkComment, LinkPerson, PublicLink } from './api';
import type { LedgerLine } from './thread-history';
import type { AgentFile } from './onboarding';
import type { AgentFolder, SessionThread } from './agent-import-card';
import type { TryAgainOutcome } from './try-again';
import type { EngineSetupState } from './plan-setup';

export type { AgentVoice };

/** A comment on a thread's shared link, waiting for its owner (shared/work-items.mts `linkComments`). */
/** A session started outside Agentbox, brought in as a thread (main/ipc.mts zero:bring-in-session). */
export type BringInResult = { ok: true; product: string; id: string } | { ok: false; reason: string };

export interface LinkCommentWaiting { name: string; file: string; text: string; ts: number; place?: NotePlace }

export interface WorkItem {
  id: string;
  product: string;
  productName: string;
  /** The phone command that asked for this thread (shared/work-items.mts). */
  fromPhone?: string;
  // WHERE SHE DRAGGED IT IN THE LIST (w-6e5b532a95), on the scale of the score
  // it would otherwise sort by, which it replaces. Kept by the supervisor, on
  // this Mac; absent on every row nobody has dragged.
  place?: number;
  // PINNED TO THE TOP OF THE LIST (w-20323283e6). Kept by the supervisor, on
  // this Mac, like the place; absent on every row nobody has pinned.
  pinned?: boolean;
  /** The level a row a teammate sent you has for you. Never stored: the window works it out (`levelForYou`). */
  levelForYou?: number;
  /** Kept on this Mac whatever the cloud is set to (Supervisor#setThreadOnMac). */
  onMac?: boolean;
  /** What the cloud handed this thread back for, in the run's own words ("your Stripe key"). */
  needsMac?: string;
  // WHAT PEOPLE PUT ON EACH MESSAGE IN A CONVERSATION (w-560647d4db): by the
  // message's line uid, then by emoji, then the people on it. Folded out of the
  // presses the ledger holds (shared/work-items.mts); absent on every row
  // nobody has reacted on, which is every row outside a chat.
  reactions?: Record<string, Record<string, string[]>>;
  // WHO SAID WHAT, AND WHERE, in a conversation between people (w-920461cbe6):
  // the main chat and each thread, oldest first. What decides whose inbox a
  // busy chat is in and what its row says (`whatWaits`, shared/team-rules.mts).
  // Absent on every row without people on it.
  talk?: {
    chat: { by: string; ts: number; text: string; voice?: AgentVoice; forAgent?: AgentVoice }[];
    threads: Record<string, { by: string; text: string; voice?: AgentVoice; replies: { by: string; ts: number; text: string }[] }>;
    /** Per person, when they last marked it done; what came before is settled for them. */
    settled?: Record<string, number>;
  };
  status: 'open' | 'claimed' | 'done' | 'blocked';
  title: string;
  // The short written name the LIST draws instead of the title, when a session
  // has written one. The title stays the user's own words; see WORK_ITEM_FIELDS in
  // shared/work-items.mts for why this is a field of its own. Not to be
  // confused with `labels` below, which is a tag list and always was.
  label?: string;
  body?: string;
  kind: string;
  labels: string[];
  priority: number;
  epoch: number;
  claim: { holder: string; leaseUntil: number } | null;
  claimExpired?: boolean;
  answer?: string;
  // What the answer above is allowed to do, for the one run it starts. Absent
  // is the ordinary case and means the project's own setting.
  answerMode?: AnswerMode | null;
  result?: string;
  note?: string;
  parent?: string;
  // The moment before which nothing happens to this item: it cannot be claimed,
  // it will not start, and it is not in the inbox. 0 or absent is unscheduled.
  runAt?: number;
  // When the existing answer returns to the human inbox. Never starts work.
  snoozedUntil?: number;
  /** Teammates' comments its owner has not yet dealt with (shared/work-items.mts). */
  waitingComments?: { by: string; ts: number; text: string }[];
  /** Comments on its shared links its owner has not yet dealt with (shared/work-items.mts). */
  linkComments?: LinkCommentWaiting[];
  /** Comments and approvals on this thread's files. */
  artifacts?: FileMarks;
  // Whether this has been started at all (w-afb66e6661). 'later' is a thread
  // written down and deliberately not begun: it waits for a person rather than
  // a clock, lives in Later, and nothing runs on it. 'now' is how it is
  // started; absent is an ordinary thread that began when it was sent.
  start?: 'later' | 'now';
  // Which model this runs on, when she chose one on the card: a Claude Code
  // alias, depending on the engine beside it. The two vocabularies do not
  // overlap, which is why the pair only means anything read together
  // (`modelForEngine`, ../../shared/engines.mts). Absent means the workspace
  // default.
  model?: string;
  // How hard it thinks, when she picked a level in the model drawer: one of
  // Claude Code's five effort words. Absent means the engine chooses.
  effort?: string;
  // Which coding agent picks it up, when she chose one. Absent means the
  // workspace default, which is every row on a Mac with one coding agent on it.
  // What it will REALLY run on is resolved in main and arrives on the snapshot
  // (`engines.byItem`); this is only what the row asks for.
  engine?: string;
  createdAt: number;
  updatedAt: number;
  // Where the row sits by time when a close was taken straight back; lists sort on it.
  placedAt?: number;
  // Per field, who set the value that survived the fold and when. The fold's own
  // bookkeeping, handed over rather than discarded, because an agent's `done`
  // and her archive are the same word for opposite events and the inbox has to
  // tell them apart (shared/work-items.mts).
  wrote?: Record<string, { ts: number; source: string; by?: string; voice?: AgentVoice; forAgent?: AgentVoice } | undefined>;
  // THE TEAM FIELDS (shared/work-items.mts). Absent on every private row.
  // `createdBy` is the person who started the row, `assignee` the person who
  // has to act next (or 'agent'), `runner` whose Mac runs its agents, `due` a
  // calendar day, `people` who is on the conversation.
  createdBy?: string | null;
  assignee?: string;
  runner?: string;
  due?: string;
  people?: string[];
  /** Sent to Auto: who it went to and why, or the two it asks her to pick from (shared/auto-route.mts). */
  routed?: { to?: string; ask?: string[]; why: string; at: number; by: 'auto' | 'you'; offer?: { role: string; why: string; gains?: string[]; answered?: 'made' | 'no' } };
  // THE THREAD'S OWN FIELDS (approved 2026-10-01, shared/work-items.mts).
  // `visibility` absent reads as 'team'. The summary is shared: the agent keeps
  // it current and the person can edit it, and the later write wins.
  // 'people' is shared with the people in `visibleTo` and nobody else
  // (w-41ff964775); `visibleTo` means nothing beside the other two words.
  visibility?: 'team' | 'people' | 'private';
  visibleTo?: string[];
  problem?: string;
  progress?: string;
  solution?: string;
  blockedBy?: string[];
  blocks?: string[];
  /** When a person said it shipped; 0 is taken back. */
  shippedAt?: number;
  /** What ended a wait a person set (shared/thread-waits.mts). */
  waitEnded?: { said: string; at: number };
  /** Where it went when someone left the team (main/team/departures.mts). */
  handedOver?: { said: string; at: number };
  /** A task asking for help or a review on someone's thread (shared/thread-asks.mts). */
  ask?: { kind: 'help' | 'review'; owner: string; thread: string; product: string; step?: string; note?: string };
  /** How that ask was handed back. */
  verdict?: 'done' | 'yes' | 'changes';
  /** The files approved while it was out, by name. */
  approvedFiles?: string[];
  // Set only on the synthesized rows that stand for a running Claude Code
  // agent. Its presence is what every action path checks: an agent row is drawn
  // by the same list and reached by the same keys, and nothing may write it to
  // a ledger it does not live in.
  agent?: AgentSession;
}

export interface Product {
  slug: string;
  dir: string;
  name: string;
  oneLiner: string;
  repoPath: string | null;
  /** Its folder holds more than a new repository's README. */
  code?: boolean;
  /** When it was made (epoch ms), or null on one made before that was written
   *  down. It places an unplaced project under the ones already here. */
  createdAt?: number | null;
  // THE MARK SHE PICKED FOR THIS PROJECT, already a url this window can draw.
  // Null on a project that has never been given one, and that is what makes
  // `ProductMark` draw its burst instead. Resolved by `listProducts` against the
  // file on disk, so a picture she has since deleted goes back to the burst
  // rather than drawing as a broken image (main/project-identity.mts).
  logo?: string | null;
  // THE PRACTICE PROJECT SAYS SO ABOUT ITSELF. Read off project.json by
  // `listProducts` (main/store.mts) rather than matched on a name, because
  // "Practice" is a name somebody could reasonably give a real project of their
  // own, and what turns on this flag — never running an agent in it, drawing a
  // band over it, never being the project the compose card opens on — must
  // never happen to real work. Optional because every fixture in this repo
  // predates it and none of them is a practice project.
  //
  // main/store.mts has written it since; it simply had no mirror on this side,
  // so the renderer could not see the one fact that decides whether a task sent
  // into a project will ever run. The compose card reads it (compose-says.ts),
  // because the supervisor refuses to start a session in a practice project on
  // purpose and the card used to take the task anyway.
  practice?: boolean;
  // YOUR PERSONAL PROJECT (main/team/projects.mts, w-b989839656): a thread in
  // it with no visibility of its own is Only you, and it is never shared.
  personal?: boolean;
  // WHO SEES THIS PROJECT'S THREADS on the Team page (w-b989839656):
  // 'private' is Just you, 'people' names `seenByPeople`, and none at all is
  // the team. shared/thread-cards.mts projectSeenBy is the one reading of it.
  seenBy?: 'private' | 'team' | 'people';
  seenByPeople?: string[];
  // SHARED OR PRIVATE (main/team/projects.mts). Null or absent is private.
  // `direct` marks the record a message between two people lives in, which is
  // not a project and holds no work (main/team/projects.mts makeDirect).
  team?: { projectId: string; teamId: string | null; visibility: 'team' | 'people'; people: string[]; sharedBy: string | null; direct?: boolean } | null;
}

/** A person on the team, as the cloud knows them. */
/** A picture the window shrank to send: base64 bytes and their type. */
export interface PictureIn { data: string; type: 'image/png' | 'image/jpeg' }

export interface Person {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  /** Which tools they have connected, by catalog id, so a teammate knows who to ask. */
  connections?: string[];
  /** On a team's member list: who owns it (and so may rename it and remove people). */
  role?: 'owner' | 'member';
  /** A line they wrote about themselves, so a day in meetings is not read
   *  off the Team page as idleness, and when it stops holding. Read it
   *  through `saying` in team/status.tsx, never straight: one whose time has
   *  passed is nothing, on the reading Mac's own clock. */
  status?: { text: string; until: number | null } | null;
}

/** What every team call answers: the team as it now stands, or why not. */
/** A file a message to a person carries: pasted bytes or a path on this Mac. */
export interface TeamMessageFile { name: string; dataBase64?: string; srcPath?: string }

export type TableCell = { row: number; column: string };

/** Where a comment sits on a file (shared/artifact-marks.mts). */
export type NotePlace =
  | { kind: 'pin'; x: number; y: number }
  | { kind: 'time'; s: number; x?: number; y?: number }
  | { kind: 'page'; n: number; word?: 'Slide'; x?: number; y?: number }
  /** `cell`: a table's row in the file, counted from 1 under the header, and its column's name. */
  | { kind: 'quote'; text: string; cell?: TableCell }
  | { kind: 'whole' };

/** One `artifact` ledger field, as written. */
export interface ArtifactMark {
  do: 'note' | 'reply' | 'resolve' | 'reopen' | 'approve' | 'unapprove' | 'seen' | 'sent' | 'toagent' | 'edit';
  id?: string;
  file?: string;
  v?: number;
  path?: string;
  place?: NotePlace;
  text?: string;
  mentions?: string[];
  owner?: string;
  on?: string | string[];
  wait?: boolean;
}

export interface FileNote {
  /** Sent, and the app has not said it is kept yet. Never stored. */
  saving?: boolean;
  id: string;
  file: string;
  v?: number;
  place: NotePlace;
  text: string;
  by: string | null;
  ts: number;
  mentions: string[];
  owner: string | null;
  uid: string | null;
  pin?: number;
  resolved?: boolean;
  resolvedBy?: string | null;
  /** The version that answered it, when the app resolved it rather than a press. */
  resolvedIn?: string;
  sent?: boolean;
  /** Someone pressed "Send to the agent" on a note the agent was not sent. */
  toAgent?: boolean;
  /** Written beside a document: held until Send rather than told at once. */
  wait?: boolean;
  /** Said on an earlier version and still open: the version it was made on ("v1"). */
  from?: string;
  /** In the Files place, the thread or chat it was written in. */
  in?: string;
  replies?: { id: string; text: string; by: string | null; ts: number; sent?: boolean }[];
}

export interface FileApproval { file: string; by: string | null; ts: number; owner: string | null }

/** Comments and approvals on other copies of a thread's file with the same bytes; `key` is the copy's file in the Files place. */
export interface FileElsewhere {
  key: string | null;
  notes: (FileNote & { key: string })[];
  approvals: (FileApproval & { key: string })[];
}

/** A thread's file as its version line numbers it. `path` is null where only a teammate has that version; `here` is how this thread named it. */
export interface FileLine {
  key: string;
  versions: Array<{ n: number; name: string; path: string | null; by: string | null; at: number; agent?: string; here: string[] }>;
}

/** Everything said on a thread's files, as the fold reads it back. */
export interface FileMarks {
  notes: FileNote[];
  approvals: FileApproval[];
  seen: Record<string, string[]>;
  edits?: Array<{ file: string; path: string; by: string | null; ts: number }>;
}

/** A place a file was sent in: your thread, a chat, or a teammate's thread (main/files-place.mts). */
export interface FileSentIn {
  kind: 'thread' | 'chat' | 'shared' | 'room';
  roomId?: string;
  product?: string;
  id?: string;
  ownerId?: string;
  threadId?: string;
  title: string;
}

export type FileKind = 'image' | 'film' | 'pdf' | 'markdown' | 'deck' | 'page' | 'table' | 'code';

/** One file in the Files place, at its newest version. */
export interface PlacedFile {
  key: string;
  project: string | null;
  name: string;
  /** The name a person gave it in Files; `name` stays its name on disk. */
  title?: string;
  /** Its later versions' own names, when they differ from `name`. */
  versionNames?: string[];
  /** The icon a person picked for its tile. */
  icon?: string;
  kind: FileKind | null;
  /** Made in Files and nothing written in it yet. */
  blank?: boolean;
  versions: number;
  at: number;
  by: string | null;
  agent?: string;
  open: number;
  approvedBy: (string | null)[];
  /** Each person's newest approval of any version; null is you. */
  approved?: { by: string | null; at: number }[];
  /** A person changed the words after an earlier version was approved. */
  changedSinceApproval?: { by: string | null; approvedBy: string | null };
  sentIn: FileSentIn[];
  /** The newest version on this computer, or null while it has not come down. */
  opened: string | null;
  /** The folder it sits in, or null at the top of its project. */
  folder?: string | null;
  /** Nobody put it there: it sits beside its thread's other files. */
  folderFollows?: boolean;
  /** The newest version's size on this computer, or null when it is not here. */
  bytes?: number | null;
  /** Every version's, together. */
  onMac?: number;
  /** What Move older versions to the Trash would move. */
  older?: number;
  /** What this file's own Move to the Trash would move. */
  movable?: number;
  /** Whether it has one, which an empty document does at 0 bytes. */
  trashable?: boolean;
  /** The newest version is kept in the cloud and off this computer. */
  cloud?: boolean;
  /** A small picture of it while it is in the cloud. */
  poster?: string | null;
}

/** `undo` is what Z hands back to put them where they were. */
export interface FilesTrashed { ok: boolean; moved: number; bytes: number; error?: string; undo?: string }
export interface FilesCloudStatus {
  /** null while the account cannot be read. */
  cap: number | null;
  bytes: number;
  full: boolean;
  on: boolean;
  offAfterDays: number;
  offBytes: number;
}

export interface FileFolder { id: string; project: string; name: string; parent: string | null; at: number }
export type FileFolderAct =
  | { do: 'make'; project: string; name: string; parent?: string | null }
  | { do: 'rename'; id: string; name: string }
  | { do: 'move'; key: string; folder: string | null }
  | { do: 'name'; key: string; name: string }
  | { do: 'icon'; key: string; icon: string }
  | { do: 'remove'; id: string }
  | { do: 'restore'; ids: string[] };

export interface FilesUploaded { ok: boolean; error?: string; added?: number; refused?: string[]; keys?: string[] }
export interface FilesPlaceList { files: PlacedFile[]; projects: string[]; folders?: FileFolder[]; mine?: string[] }
export type ConnectionState = 'not_connected' | 'works' | 'not_signed_in' | 'not_allowed' | 'nothing_to_read' | 'down' | 'unreachable' | 'choose_reads';
export type ConnectionAccess = 'sign_in' | 'own_client' | 'key' | 'vendor_approval';
export interface ConnectionFailure { at: number; tool: string; wrote: boolean; why: string }
export interface KeptCopy {
  project: string; projectName: string | null; channels: string[]; count: number; ranAt: number | null; okAt: number | null;
  failed: { what: string | null; why: string; at: number }[]; nextAt: number | null; stoppedAt: number | null;
}
export interface ConnectAsk { id: string; clientId?: string; clientSecret?: string; key?: string }
export interface ConnectAnswer { ok: boolean; error?: string; tile?: ConnectionTile; needsKey?: boolean; needsClient?: boolean; existing?: string }
export type CopyAct = { id: string; do: 'start'; project: string; channels?: string[] } | { id: string; do: 'now' | 'stop' };
export interface ConnectionTile {
  id: string; name: string; state: ConnectionState; word: string; todo: string | null; connected: boolean;
  at: number | null; workedAt: number | null; toolCount: number | null; read: string | null;
  since: number | null; nextTryAt: number | null; stoppedTryingAt: number | null;
  seen: number | null; seenAtLeast: boolean; things: string | null;
  changed: string[]; reads: string[]; writes: string[];
  group: string; access: ConnectionAccess; needs: string | null; hint: string | null; said: { reads: string; writes?: string } | null; custom: boolean; address: string; redirect: string | null; hasClient: boolean;
  lastUsedAt: number | null; failures: ConnectionFailure[]; endsAt: number | null;
  copyable: boolean; copyAsks: string | null; copy?: KeptCopy | null;
  chooses?: boolean; chosen?: string[]; offered?: { name: string; description: string; runsAlone: boolean }[];
}
export interface ConnectionsList {
  tiles: ConnectionTile[]; canEncrypt: boolean;
  projects: { slug: string; name: string; seenBy: 'private' | 'team' | 'people' }[];
  groups: { id: string; name: string }[];
}

export interface FilesPlaceView {
  key: string;
  project: string | null;
  name: string;
  title?: string;
  /** The project folder it lives in, for a file no thread was sent. */
  product?: string;
  /** Its newest version is on its way back from the cloud. */
  coming?: boolean;
  sentIn: FileSentIn[];
  /** Where Done in the editor puts the next version. */
  editsTo?: FileSentIn | null;
  lines: LedgerLineShape[];
  marks: FileMarks;
}

type LedgerLineShape = { ts: number; by?: string | null; source?: string; patch?: Record<string, unknown> };

/** What a comment or approval in the thread links to. */
export interface FileMarkLink { kind: 'note' | 'approved' | 'edited'; file: string; id?: string; place?: string; /** The file's one name and version, for the words. */ shown?: string; /** A comment still waiting for Send. */ unsent?: true; /** A reply under a comment, not a comment of its own. */ reply?: true }

/** A comment on a thread, or a note on one of its files (main/team/thread-share.mts `talk`), for the person's page. */
export interface ThreadTalk {
  id: string;
  kind: 'comment' | 'note';
  owner: string;
  threadId: string;
  by: string;
  text: string;
  at: number;
  /** A note's file version, and the note it opens at (a reply's is the note it answers). */
  file?: string;
  /** The version number the note was written on, when it said. */
  v?: number;
  note?: string;
  /** Whom a note or reply is for: the file's owner, whom it names, the writer of the note it answers. A comment is for the thread's owner. */
  to?: string[];
}

/** A note naming you on a teammate's shared thread: a row in Needs you. */
export interface SharedFileNews {
  owner: string;
  threadId: string;
  id: string;
  file: string;
  text: string;
  by: string;
  ts: number;
}

/** A teammate's shared thread as this copy holds it (main/team/thread-share.mts). */
export interface TeammateThreadWork {
  shared: boolean;
  lines: { id: string; ts: number; source: string; by?: string; uid?: string; patch?: Record<string, unknown> | null }[];
  /** Older messages left on the owner's computer. */
  earlier: number;
  /** Where the file pane reads its copied files from. */
  product: string | null;
  dir: string | null;
}

export interface TeamCallResult {
  ok: boolean;
  team?: TeamState;
  error?: string;
  /** A new account that waits on the link in its confirmation email. */
  confirm?: boolean;
  /** A wait the app let go of itself, which is no failure to show. */
  cancelled?: boolean;
  /** The row a call wrote into, when it wrote one: a message's conversation. */
  made?: { product: string; id: string };
}

/** Where a found line, file or comment sits: your thread, a conversation with people, or a teammate's shared thread. */
export interface FoundWhere {
  kind: 'thread' | 'chat' | 'shared';
  product: string | null;
  id: string | null;
  ownerId: string | null;
  threadId: string | null;
  updatedAt: number;
}
export interface FoundLine extends FoundWhere { uid: string; by: string | null; source: 'founder' | 'agent' | 'system'; at: number; comment: boolean; text: string }
export interface FoundFile extends FoundWhere { how: 'name' | 'contents'; src: string; name: string; by: string | null; agent?: string; at: number; text: string }
export interface FoundComment extends FoundWhere { src: string; name: string; by: string | null; at: number; resolved: boolean; noteId: string; fileId: string; text: string }
/** What the finder in main answers (main/everything-found.mts). */
export interface FoundInThreads {
  ok?: boolean;
  lines: FoundLine[];
  files: FoundFile[];
  comments: FoundComment[];
  total: { lines: number; files: number; comments: number };
  /** The threads you opened lately that the words are inside, each with the first line found. */
  threads?: { product: string; id: string; text: string }[];
}

export type ThreadStateWord ='waiting' | 'running' | 'scheduled' | 'done';

/** What a teammate sees of one of your threads: its summary and nothing more. */
export interface ThreadCard {
  personId: string;
  threadId: string;
  visible: boolean;
  title: string | null;
  project: string | null;
  state: ThreadStateWord;
  priority: number | null;
  problem: string | null;
  progress: string | null;
  solution: string | null;
  blockedBy: { id: string; title: string | null }[];
  blocks: { id: string; title: string | null }[];
  /** Whom it reaches: the chosen people, or null for the whole team. */
  people: string[] | null;
  updatedAt: number;
  /** When it shipped. */
  shippedAt?: number;
  /** A task its holder publishes: who gave it, and when it is due (shared/team-tasks.mts). */
  task?: { from: string | null; dueAt?: number; clock?: boolean };
}

/** The team, as the main process sees it (main/team/index.mts). */
export interface TeamInvite {
  teamId: string;
  teamName: string;
  invitedBy: string | null;
  invitedByName: string | null;
}

export interface TeamState {
  configured: boolean;
  /** The phone site's address, for the phone with the Mac shut, once there is one. */
  phoneSite?: string | null;
  /** That address as a QR code (svg), drawn on Settings › Phone. It carries no key. */
  phoneSiteQr?: string | null;
  /** When this computer's threads last reached the web app, and why the last try did not. */
  phoneSentAt?: number | null;
  phoneError?: string | null;
  /** The first look for a saved sign-in is over (false while it is still being found). */
  started?: boolean;
  /** This build has an account to sign in to, whether or not Multiplayer is on. */
  canSignIn?: boolean;
  /** The saved sign-in and its team are still being restored; the boot screen waits on it. */
  settling?: boolean;
  /** When this person began sharing on this Mac: threads started before it stay theirs unless shared by hand. */
  since?: number | null;
  /** The invites this team has out that nobody has taken up yet. */
  sent?: { email: string; invitedBy: string | null }[];
  signedIn: boolean;
  /** A Google sign-in waiting on the browser, with the link it opened. */
  signingIn?: { url: string } | null;
  me: Person | null;
  team: { id: string; name: string; logoUrl?: string | null } | null;
  /** Invites waiting for your confirmed email, while you are in no team. Joining one needs your yes. */
  invites?: TeamInvite[];
  people: Person[];
  /** Every card in the team, yours included (shared/thread-cards.mts). */
  cards: ThreadCard[];
  /** Other people's AI teammates (shared/mate-cards.mts). */
  teamMates?: TeamMate[];
  /** Notes on teammates' threads that name you and wait on you. */
  sharedFileNews?: SharedFileNews[];
  threadTalk?: ThreadTalk[];
  /** When each person last opened a conversation, by `${product}/${id}` then person. */
  seen?: Record<string, Record<string, number>>;
  lastSyncAt: number | null;
  error: string | null;
  /** False only when the cloud said this person's team is not let into multiplayer yet. */
  multiplayer?: boolean | null;
  /** False only when the cloud said this person's team has no Pro and no free days, so it neither invites nor shares. */
  pro?: boolean | null;
  /** Rooms, for anyone on a team (main/team/rooms.mts). */
  rooms?: RoomsState | null;
}

/** One person's card on a room's wall (shared/room-cards.mts wallCards). */
export interface RoomCard {
  id: string;
  me: boolean;
  name: string;
  avatarUrl: string | null;
  headline: string | null;
  bio: string | null;
  /** Null when they hid it. */
  agents: number | null;
  hoursTotal: number;
  hoursWeek: number;
  hoursToday: number;
  streak: number;
  /** Agent hours per month, oldest first, for their chart. */
  byMonth: { month: string; hours: number }[];
  /** On my team, so their shared threads reach me. */
  teammate: boolean;
  /** They let teammates see their activity on their page. */
  showActivity: boolean;
  /** What is waiting, running and done today, off their presence, when they show it to everyone in their rooms; else null. */
  activity?: RoomActivity[] | null;
  /** In the room without a card: they have not turned Rooms on. */
  away?: boolean;
  status: string | null;
  workingOn: string | null;
  workingPrivate: boolean;
  /** The thread `workingOn` names, when you can open it: a teammate's shared card, or your own. */
  workingThread?: string | null;
}

export interface RoomActivity {
  title: string;
  project: string | null;
  state: 'waiting' | 'running' | 'done';
  at: number;
}

export interface TeamMate { id: string; owner: string; name: string; job: string | null; now: string | null; open: boolean; running?: boolean; updatedAt: number }

export interface RoomMessage {
  /** The agent that wrote it, on its owner's behalf. */
  voice?: AgentVoice;
  id: string;
  roomId: string;
  by: string | null;
  body: string;
  inReplyTo: string | null;
  mentions: string[];
  at: number;
  /** When its author last edited it. */
  editedAt?: number | null;
  /** Taken back by its author; the body is empty. */
  deleted?: boolean;
  /** emoji -> the people on it, oldest first. */
  reactions?: Record<string, string[]>;
}

export interface Room {
  id: string;
  name: string;
  kind: 'room' | 'group';
  teamId: string | null;
  listed: boolean;
  /** Joined only by an email invite: no link works for it. */
  inviteOnly: boolean;
  role: 'owner' | 'member';
  members: number;
  createdAt: number;
  pinned: boolean;
  muted: boolean;
  unread: number;
  /** Where I have read to, ms; 0 when I never have. */
  readAt?: number;
  /** I marked it unread, and have not read it since. */
  markedUnread?: boolean;
  lastAt: number;
  agents: number;
  wall: RoomCard[];
  /** Everyone in the room by name, invisible or not on Rooms yet; null on a cloud that cannot say, where the wall names them. */
  people?: { id: string; name: string; avatarUrl: string | null }[] | null;
}

export interface RoomProfile {
  person_id: string;
  display_name: string;
  avatar_url: string | null;
  headline: string | null;
  bio: string | null;
  show_working: 'none' | 'team' | 'everyone';
  show_agents: boolean;
  /** Named for the level it once showed; it hides your agent hours. */
  show_level: boolean;
  show_status: boolean;
  show_activity?: boolean;
  invisible_until: string | null;
  status_text: string | null;
  status_until: string | null;
}

export interface RoomMention {
  id: string;
  messageId: string;
  roomId: string;
  roomName: string;
  by: string | null;
  byName: string;
  body: string;
  at: number;
  /** The newest words are a reply in a side thread: one I started, or another I am in. */
  thread?: 'yours' | 'theirs' | null;
  unread?: boolean;
  /** A row about a file in the group: the comment and the file it opens on. */
  note?: string | null;
  file?: string | null;
}

/** A message marked a decision, or pinned as the week's priorities. */
export interface RoomDecision {
  roomId: string;
  messageId: string;
  kind: 'decision' | 'priority';
  project: string | null;
  body: string;
  saidBy: string | null;
  by: string;
  on: boolean;
  at: number;
}

export interface RoomsState {
  on: boolean;
  ready: boolean;
  rooms: Room[];
  messages: Record<string, RoomMessage[]>;
  decisions?: Record<string, RoomDecision[]>;
  /** Comments and approvals on each room's files, as written. */
  fileMarks?: Record<string, { id: string; by: string | null; mark: ArtifactMark; at: number }[]>;
  /** A file going up in parts: `${roomId}/${name}` -> parts sent of how many. */
  sending?: Record<string, { done: number; total: number }>;
  me: RoomProfile | null;
  /** Each person's place on the whole app by agent hours, for me and people I share a room with. */
  ranks: Record<string, number>;
  invites: { roomId: string; roomName: string; invitedBy: string | null; invitedByName: string | null }[];
  mentions: RoomMention[];
  /** Rows put off with L, soonest back first. */
  later?: (RoomMention & { until: number })[];
  error: string | null;
}

// TEAMMATES (main/teammates.mts): agents with a standing job, and the one team
// chat they and you write to.
export interface TeammateMemory { id: string; text: string; from: string | null; at: number; by?: string | null }
export interface TeammateWorks { every: 'day' | 'weekday' | 'week'; at: string; on?: number }
export interface TeammateRef { id: string; product: string; title: string }
export interface Teammate {
  id: string; name: string; letter: string; role: string | null; job: string | null; goal: string | null;
  /** The face picked for it; absent, its face follows its id (shared/teammate-face.mts). */
  face?: string | null;
  counted: string | null; asksFirst: string | null; works: TeammateWorks | null; worksLabel: string | null;
  product: string; engine: string | null; model: string | null; effort: string | null; limit: number;
  paused: boolean; status: 'draft' | 'active'; memory: TeammateMemory[]; createdAt: number; starter?: string | null;
  /** The one you talk to: takes what Auto cannot place, and checks in. */
  primary?: boolean;
  /** Its owner lets it read their direct messages. */
  readsMessages?: boolean;
  /** Anyone on the team may give it work without asking its owner. */
  openToTeam?: boolean;
  /** How it writes: one of VOICES, or its owner's own words, which win. */
  voice?: string | null;
  voiceText?: string | null;
  /** Its run is waiting for you to allow or deny a command (drawn from `approvals`, not the store). */
  asking?: boolean;
  /** It asked you something in the team chat and has not heard back (chat-lines `asksYou`). */
  question?: boolean;
  /** Work for it was held after too many hand-offs without you (chat-lines `heldFor`). */
  held?: boolean;
  waiting: TeammateRef[]; now: string | null; running: { id: string; product: string } | null;
  queued: number; next?: TeammateRef[]; done: TeammateRef[]; runsThisWeek: number;
  /** What it does on its own, each with when, in words ("After a ship", "9am and 3pm"). */
  duties?: TeammateDuty[];
  /** The playbooks it reads, by id (TeammatesView.playbooks). */
  playbooks?: string[];
}
export interface TeammateDuty { id: string; what: string; when: string; lastRan?: number | null; every?: 'day' | 'weekday' | 'week'; at?: string[]; on?: number; after?: 'ship'; most?: number; tell?: string }
/** What the person has taught their teammates about one kind of work, shared by every teammate that reads it. */
export interface Playbook {
  id: string; title: string; readers: string[]; updatedAt: number;
  lessons: { id: string; text: string; ts: number; by?: string; from?: { product: string; id: string; title: string } | null }[];
}
export interface TeamChatLine {
  id: string; kind: 'msg' | 'pass' | 'act'; from: string; to?: string[] | string; text?: string;
  title?: string; details?: string; verb?: string; ref?: string; options?: string[]; ts: number;
  /** On your message: the answer it gives each of a teammate's questions, by question id. */
  answers?: Record<string, string>;
  /** Said for you by one of your threads, when you asked it to. */
  via?: string; viaProduct?: string;
  /** A document that goes with the words, drawn as a card to open. */
  doc?: { product: string; src: string; name: string };
  /** The words that set a new teammate up; from a suggestion, with the threads it was made from. */
  setup?: boolean; threads?: { product: string; id: string; title: string }[];
  /** The teammate's thread it was written in. */
  run?: string;
  /** The project the files it links were saved in. */
  filesIn?: string;
  /** On an `act`: `learned` (kept something about you), `updated` (changed its own instructions),
   *  `lesson` (added to the playbook `ref`), and the older run and pause verbs. */
}
export interface TeamRunLine {
  id: string; kind: 'run'; teammate: string; item: string; product: string; title: string;
  verb: 'picked' | 'passed' | 'queued' | 'sent' | 'answered' | 'finished' | 'stopped' | 'opened'; by?: string; byName?: string; waiting?: boolean; answered?: boolean;
  /** Your words, on an `answered` line. */
  text?: string; ts: number;
  /** The first thing it said, on a `sent` line. */
  said?: string;
}
export interface TeammatesView { list: Teammate[]; chat: TeamChatLine[]; runs: TeamRunLine[]; error?: string; playbooks?: Playbook[];
  /** Something the loop that wakes teammates could not do lately, in words. */
  trouble?: string;
  /** An agent's message to someone already allowed, held for Undo until `until`. */
  sending?: { id: string; from: string; to: string; text: string; until: number }[] }
export type TeammatesResult<T = unknown> = { ok: true; value: T } | { ok: false; error: string };

export type RoomsResult<T = unknown> ={ ok: true; value: T; rooms: RoomsState } | { ok: false; error: string; rooms?: RoomsState };

/** Why a thread is not in the cloud: running locally, or waiting for the cloud or for this computer.
 *  `why` is one of main/supervisor.mts `_whyLocal`'s or `_whyWaitingForCloud`'s answers. */
export interface WhyNotCloud {
  at: 'mac' | 'wait-cloud' | 'wait-mac';
  why: string;
  detail?: string | number | null;
}

export interface RunningSession {
  itemId: string;
  product: string;
  startedAt: number;
  /** When the reply this cloud run is working on went in; absent on its first turn. Timers read `runningSince`. */
  turnStartedAt?: number;
  /** How long its next command has waited for memory on this computer; absent while none waits. */
  memoryHeldMs?: number;
  /**
   * WHICH CODING AGENT REALLY STARTED THIS RUN, written at the spawn — a fact,
   *  where `snapshot.engines.byItem` is the supervisor's answer for the NEXT
   *  one, so the byline prefers this while a run is up. Absent on a session
   *  that started before a second engine existed, and every one of those was
   *  Claude Code, which is the reading `engineOf` makes in main/supervisor.mts. */
  engine?: string;
  /** On the phone: a run on the computer the cloud could take now (Supervisor#liveFor). */
  movable?: boolean;
  tail: string[];
  /** Matched, still-running tool calls; absent on an older main process. */
  activity?: { id: string; label: string; detail: string; startedAt: number }[];
  /** The to-do list the agent keeps for itself (Claude Code's TodoWrite, Codex's plan), newest copy. */
  plan?: { text: string; doing: string; status: 'pending' | 'in_progress' | 'completed' }[];
  /**
   * THE PROSE BEING TYPED RIGHT NOW, growing between snapshots — the live half
   * of. Empty between sentences and on any session that started before this
   * existed. It is never on disk: the trace still keeps whole lines only, and
   * this is dropped from the thread the moment the trace carries the same
   * words (`itemThread`). */
  saying?: string;
  /** When that block started being typed, so it sorts against the rest. */
  sayingAt?: number;
  // HELPERS OUT RIGHT NOW, counted off the stream in `countHelpers`
  // (main/supervisor.mts). Absent whenever there are none, which is every
  // ordinary run, so the mark at the foot of a task keeps its one word.
  helpers?: number;
  /** 'cloud' while this run is in a cloud sandbox (docs/cloud/PLAN.md);
   *  absent for a run on this Mac. */
  where?: 'cloud';
}

/**
 * What opening a second Agentbox as a brand new user did. `home` is the
 *  throwaway folder its whole world lives in, and `notes` are the things that
 *  copy will be missing — no Claude Code, no keychain, no agent files — said
 *  out loud, because a test copy that quietly cannot run an agent is a test
 *  that lies. See main/fresh-user.mts. */
export interface FreshUser {
  ok: boolean;
  home?: string;
  agents?: boolean;
  notes?: string[];
  pid?: number | null;
  error?: string;
}

/**
 * What opening the demo inbox did. The same second Agentbox in a throwaway home,
 *  with an invented studio seeded into its store first, so it opens on rows
 *  instead of on the welcome screen. `rows` and `products` are counted off what
 *  was actually written, never assumed, so the toast can say how much is in
 *  there. See main/demo.mts. */
export interface DemoOpened {
  ok: boolean;
  home?: string;
  products?: string[];
  rows?: number;
  notes?: string[];
  pid?: number | null;
  error?: string;
}

/**
 * ONE LIMIT, AS WHICHEVER CODING AGENT REPORTED IT (shared/usage.mts). Claude
 *  Code reports three -- the session, the week, and the week for one model
 *  (shared/claude-usage.mts). Codex reports up to two, a five hour window and a
 *  week, and either of them can be absent (shared/codex-usage.mts). */
export interface UsageLimit {
  span: 'session' | 'week';
  /**
   * Claude Code's own word for which model a weekly line is about ("all
   *  models", "Fable"), kept as the CLI wrote it. Null on every Codex limit:
   *  nothing in that payload is about a model. */
  qualifier: string | null;
  /**
   * WHAT THE PANEL CALLS IT, IN PLAIN WORDS, stamped on by the reader that
   *  produced it rather than derived where it is drawn. Deriving it meant one
   *  branch for Claude Code's spans and no honest answer for anything else,
   *  which is how "This week, Fable" -- a Claude model -- could have appeared
   *  over a Codex reading (2026-09-05). */
  name: string;
  percent: number;
  /**
   * The clock time it starts over, always true. Null on a Codex limit, which
   *  carries the instant itself and no text at all. */
  resetsText: string | null;
  /**
   * The day it falls on, as the command wrote it ("Sep 3"), for the rows whose
   *  reset is not today. Null wherever `resetsText` is. */
  resetsOn: string | null;
  /**
   * When that is, or null when it could not be worked out honestly (a Claude
   *  stamp computed in another timezone; a Codex window with no reset on it).
   *  Then the clock time is printed instead, or nothing. */
  resetsAt: number | null;
  zone: string | null;
  /** A five hour window that started over after this reading (shared/usage.mts `limitsToShow`). */
  reset?: boolean;
}

/** What a paying team's owner sees of Stripe on Plan and Billing (team/TeamBilling.tsx). */
export interface TeamBillingInvoice { at: number; amount: number; status: 'paid' | 'open' | 'failed' }
export interface TeamBillingDetails {
  periodStart: number | null; periodEnd: number | null;
  nextAt: number | null; nextAmount: number | null;
  /** Set when the plan was cancelled: the day it ends, with no bill after it. */
  endsAt?: number | null;
  card: { brand: string; last4: string } | null;
  email: string | null;
  invoices: TeamBillingInvoice[];
}

/** The Agentbox Cloud plan this Mac is signed in to, as the cloud server counts it. */
export interface CloudPlan {
  signedIn: boolean;
  /** 'team' is no plan of one's own, with the team's hours left (main/cloud/account.mts cloudPlanOf). */
  plan?: 'none' | 'team' | 'pro' | 'plus' | 'max';
  unlimited?: boolean;
  /** Agents at once; null when unlimited. */
  agents?: number | null;
  hoursPerMonth?: number;
  running?: number;
  usedSeconds?: number;
  /** A paid plan in its free week: the trial's hours, which replace the month's until Stripe charges. */
  trial?: { hours: number; usedSeconds: number };
  /** Before any subscription: every paid plan's free week and its hours, the same on each. */
  trialOffer?: { days: number; hours: number };
  /** On a team: the free days its Pro would start with now. */
  teamFreeDays?: number;
  /** The team's hours: a trial until `endsAt`, or `seats` paid for; `seats` in a trial means the card is in and not yet charged. */
  /** Hours are this person's own, with no limit at once; `people` is every member's own use (names come from the team). */
  team?: {
    trial: boolean; endsAt: number | null; seats: number; members: number; owner: boolean; agents?: null; running: number; hours: number; usedSeconds: number;
    /** What Stripe charges a seat, a code taken off. Absent from servers before 2026-11-21. */
    dollarsPerSeat?: number;
    people?: { id: string; usedSeconds: number; running: number; name?: string }[];
  };
  /** Who bills the plan: Stripe, or nobody because it was set by hand. Absent from older servers. */
  billing?: 'stripe' | 'given' | null;
  error?: string;
  message?: string;
}

/**
 * What was left of ONE coding agent's limit at `at`. Null on the snapshot until
 *  the first reading lands -- which for Claude Code costs twenty-five seconds,
 *  and for Codex may never happen at all on a Mac that has run no Codex work. */
export interface Usage {
  /**
   * WHOSE SUBSCRIPTION THIS IS, resolved by main and never here
   *  (`usageEngine`, shared/usage.mts). The corner is about the agent most of
   *  her live work is on, and the workspace's own when nothing is running: the
   *  byline's rule that what is running beats what would run, asked about the
   *  app instead of about a row. It is only ever DRAWN where this Mac has two
   *  agents to tell apart, which is `engineWordFor`'s rule in ./byline. */
  engine: string;
  limits: UsageLimit[];
  at: number;
  profile?: string;
}

/** One Claude login's own reading, or why it has none (main/account-usage.mts). */
export interface AccountUsageReading {
  profile: string;
  limits?: UsageLimit[];
  at?: number;
  error?: string | null;
  /** Main could not confirm whose numbers these were, so it sent none. */
  unconfirmed?: boolean;
}

export interface SupervisorStatus {
  paused: boolean;
  running: RunningSession[];
  // Items whose answer was marked delivered but whose worker stopped without
  // finishing: no session, no progress. The UI says "stopped" and offers the
  // one-key restart (zero:redeliver).
  stalled?: string[];
  // Items a tick will spawn as soon as a slot frees: waiting their turn, not
  // forgotten. The row says "queued" so the two are never confused.
  queued?: string[];
  // Of those, the ones being set up or asked for by name, which count as In progress.
  starting?: string[];
  // Of those, only the ones whose folder is being made now.
  settingUp?: string[];
  // Sessions this app holds open between Remote Control turns, which `running` leaves out.
  remoteHeld?: string[];
  // With the cloud on Everything, why a thread runs locally or waits (Supervisor#status).
  whyNotCloud?: Record<string, WhyNotCloud>;
  // Rows nothing can start because their tool is signed out, id -> the tool's
  // name. Said instead of "queued", which would promise an agent that cannot come.
  signInNeeded?: Record<string, string>;
  // Rows nothing can start because every login of their tool is out of usage,
  // id -> the tool's name and when it resets (0 when no login said).
  atLimit?: Record<string, { tool: string; until: number }>;
  // Engine -> its tool's name and reset, for each tool whose work account is out of usage now.
  outOfUsage?: Record<string, { tool: string; until: number }>;
  // Queued rows the last pass could not start, id -> why and the tool's name.
  cannotStart?: Record<string, { why: string; tool: string }>;
  // Rows the app's ship queue still owes a ship (main/ship-queue.mts). Waiting
  // on the app, not on a person: In progress, reading "Shipping".
  shipping?: string[];
  // Of those, the ones pushed with Run now from the three-dot menu: next to
  // start, ahead of every project and tag (supervisor.runNow).
  runNow?: string[];
  // Due later, so neither queued nor forgotten: a third state, and one the
  // user set on purpose.
  scheduled?: string[];
  // ROWS WHOSE LAST RUN ENDED HAVING WRITTEN NOTHING, keyed by item id
  // (`_silentRows` in main/supervisor.mts). Not `stalled`, which is a worker
  // that DIED and is red; this is a run that ended perfectly cleanly and simply
  // said nothing, which used to be indistinguishable from a row nobody had
  // touched. The chosen fix: say it on the row.
  silent?: Record<string, { runs: number; endedAt: number; until: number }>;
  // User-set standing product ranks: 1 high, -1 low, absent = normal.
  productOrder?: string[];
  hiddenProducts?: string[];
  capacity: number;
  // Which Claude accounts are in trouble and what kind. Always current, because
  // the only thing that reads it is a page she chose to open.
  accountTrouble?: Record<string, { cause: TroubleCause; since: number; at?: number }>;
  // THE ONE LINE ABOVE THE LIST, and null unless it is really true and has been
  // for twenty unbroken minutes. Two facts can fill it: tasks nothing has been
  // able to run on (design option four), or nothing being able to start anywhere at
  // all. `mixed` is the first of those with more than one reason behind it.
  // `message` and `remedy` are Agentbox's own sentences, never the tool's text:
  // the raw words stay in the session's trace log, which is where somebody
  // debugging wants them and where she never has to read them.
  spawnTrouble?: {
    since: number;
    cause: TroubleCause | 'mixed';
    message: string;
    remedy: string;
    retryAt: number;
    // The same rows counted PER CAUSE, so a look above the list can say what
    // each failure is instead of only how many there are. Every string is
    // written once, in shared/spawn-trouble.mts; nothing here is worded in the
    // renderer. `act` is null when there is honestly nothing to press, which is
    // true of a limit and of a dropped connection.
    count?: number;
    resetsAt?: string | null;
    byCause?: { cause: TroubleCause; count: number; what: string; next: string; act: string | null; hers: boolean }[];
    // WHICH ROWS THEY ARE, not just how many, so the row that counts them can
    // put them underneath itself instead of claiming, above a list grouped by
    // day, that the rows below are the ones it means.
    ids?: string[];
    // THE SAME ROWS, EACH WITH WHAT IT IS WAITING ON. This is what the opened
    // row reads.
    stopped?: { id: string; cause: TroubleCause }[];
  } | null;
}

// 'interrupted' is a run the machine or the network cut off, and it is the one
// of the five that asks nothing of her. It is kept apart from 'unknown'
// because the generic wording tells her something will keep failing until it
// is fixed, and a Mac that went to sleep is not a thing to fix. 'org-blocked'
// is an account that IS signed in and whose organization has Claude Code
// turned off. It is apart from 'signed-out' because the remedy has a different
// person in it: no login she can type will end it, and being told to type one
// can cost an afternoon. 'subscription-ended' is refused in the same words as
// 'org-blocked', and told apart by the login's own file (refineCause in
// shared/spawn-trouble.mts): its owner renews it, no admin is involved.
// 'model-not-on-plan' is a Codex login whose plan lacks the model the task asks
// for; the fix is another model or another login, not this login.
// 'level-not-offered' is a thinking level the task's model does not offer.
// 'too-old' is a Claude Code older than the worker's command line (2.1.71), and
// 'network' a proxy or company certificate the workers never had; both wait on
// her, and neither is fixed by trying again. 'api-key' is a Codex signed in
// with an API key, which is refused rather than billed; 'codex-config' is a
// config.toml Codex cannot read. 'open-elsewhere' is a Codex conversation
// another Codex window is writing to. 'no-plan' is the same refusal as
// 'signed-out' on a login nobody ever signed into, which is what a person who
// skipped setup meets: the remedy is setting a plan up, not signing back in.
export type TroubleCause = 'signed-out' | 'no-plan' | 'org-blocked' | 'subscription-ended' | 'at-limit' | 'workspace' | 'interrupted' | 'model-not-on-plan' | 'level-not-offered' | 'too-old' | 'network' | 'api-key' | 'codex-config' | 'open-elsewhere' | 'unknown';

// A worker frozen mid-action, waiting on the user's allow/deny.
export interface Approval {
  id: string;
  at: number;
  product: string | null;
  item: string | null;
  tool: string;
  input: Record<string, unknown>;
}

/** The fields of an approval's input the card reads. */
export type ApprovalInput = { description?: string; command?: string; cwd?: string; host?: string; grantRoot?: string };

// One live Claude Code session on this machine, as the main process measured
// it. Not a work item and never in a ledger: `main/agents.mts` reads these off
// `~/.claude/sessions` and `claude agents --json` every couple of seconds.
export interface AgentSession {
  pid: number;
  ppid: number;
  sessionId: string | null;
  name: string;
  cwd: string;
  startedAt: number;
  // The session's own word for what it is doing. 'waiting' is the only one that
  // reaches her inbox; `waitingFor` says whether a reply can clear it.
  status: string | null;
  waitingFor: string | null;
  lastActiveAt: number;
  lastSaid: string;
  // WHAT THE SESSION IS ABOUT, so the card is not three lines about a pid.
  // `about` is the one-line title the session wrote for itself, `lastAsked` is
  // the last thing the USER typed into it, `touched` the files it has had its hands
  // on. All three are read off the transcript tail main/agents.mts was already
  // reading, so none of them costs a model anything.
  about?: string;
  lastAsked?: string;
  touched?: string[];
  // AND EVERY MESSAGE THE USER TYPED, oldest first. The card still did not
  // make a five-day-old session recognisable, because it showed the user's
  // LAST message and never the first. The first is the ask, in every live
  // session measured.
  asked?: { at: number; text: string }[];
  product: string | null;
  productName: string | null;
  // The moment the USER chose to come back to it, and when that was set. Set by
  // the user and by nobody else: an agent row has no ledger and no agent can
  // reach this. Absent or past is "not put off" — main/agent-schedule.mts drops
  // a moment the instant it stops meaning anything.
  runAt?: number;
  runAtSetAt?: number;
  // The moment she closed the row. Any value above zero means closed and it
  // stays closed whatever the session does next (`putAway` in shared/agents.mts).
  doneThrough?: number;
  /** When she last spoke to it from Agentbox. See tookHerReply in shared/agents.mts. */
  repliedAt?: number;
  /** The session's own stamp on its own status. */
  statusAt?: number;
  /** When its newest answer began, which tells her later words from earlier ones. */
  saidAt?: number;
  /** Claude Code when absent. A Codex session has no process here (`pid` is 0). */
  engine?: 'claude' | 'codex';
  /** The tool's own question it is stopped on, with its choices. */
  question?: { question: string; options: string[] }[];
  /** Where it runs, in words: "Codex app", "Codex in a terminal". */
  app?: string | null;
  /** A command it is waiting on permission to run, with its own reason. */
  approval?: { command: string; reason: string } | null;
  // the app's own workers, folded out of everything she sees: they are already in
  // her inbox as work items, and a second row about the same agent is a
  // rejected duplicate picture.
  startedByZero: boolean;
}

// ONE TURN OF A CONVERSATION THE USER OPENED. Hers reads at full strength and
// the agent's is quiet, the same split the pane makes everywhere else. `at` is
// the moment it was written, so a five-day-old thread groups by day like the
// ledger does.
export interface AgentTurn {
  at: number;
  who: 'you' | 'it';
  text: string;
  /** What wrote it, off the ledger (thread-history.ts, `ran`). The thread
   *  signs the message with it instead of "The agent". */
  ran?: { engine?: string; model?: string };
  // Which person wrote it, on a shared project (the team version). A message
  // from a teammate is drawn with their face and name instead of "You".
  by?: string;
  /** An agent teammate that handed this thread work: drawn as an agent's
   *  message under that teammate's name, never as yours. */
  from?: string;
  /** Whose words those were, by id: a person you asked to help draws with their face. */
  fromId?: string;
  /** The agent that wrote this message on its owner's behalf (`by`). */
  voice?: AgentVoice;
  /** A comment on a file: the link that opens the file at it. */
  fileMark?: FileMarkLink;
  /** A teammate's comment, an agent's checkpoint, the app's own note, or an ask handed back (thread-history.ts). */
  says?: 'comment' | 'progress' | 'to-agent' | 'app' | 'hand-back';
  /** On a hand-back, what the asker had asked, drawn under it. */
  asked?: string;
  // THE MESSAGE'S OWN NAME, the uid of the ledger line it was written as. A
  // reaction is stored against it (w-560647d4db), so only a message that has
  // one can wear chips: a message still on its way has not been written down
  // yet, and the one the ask was quoted from lives on another row.
  uid?: string;
  // A REPLY IN A THREAD: the uid of the message it answers (w-920461cbe6).
  // In a chat, `itemThread` lifts these out of the stream into `replies`.
  inReplyTo?: string;
  /** When its author last edited it (shared/message-edits.mts). */
  edited?: number;
  /** A reply set for later: when it goes. */
  sendsAt?: number;
  /** Deleted by its author, drawn only because replies hang off it. */
  deleted?: boolean;
  // A CONTINUATION OF THE BLOCK ABOVE, not a new message. Shape B puts the
  // work between the messages, so a reply that stopped for a tool is drawn as
  // two blocks with the thing it ran between them. They are still one reply:
  // the count says so, and the second block wears no second name and time.
  same?: boolean;
  // THE FIRST BLOCK ON THE FAR SIDE OF THE GAP, set by `threadWindow`. It is
  // still a continuation for counting and no longer one for drawing: what it
  // continued is in the middle she cannot see.
  resumed?: boolean;
  // SHE HAS SENT IT AND THE RUNNING AGENT HAS NOT TAKEN IT YET.
  //
  // The cause is in main/claude-input: a live reply is written to the ledger
  // only after Claude replays it back, which it does at its next break, and the
  // thread draws the ledger. So the message she had just typed was on no screen
  // at all until the agent paused, and the wait before that is allowed to run
  // to 120 seconds.
  //
  // A message wearing this is the user's, in the thread, from the moment she presses
  // send. Nothing about it is stored, and the committed copy takes its place
  // the moment it lands (item-thread.ts).
  pending?: boolean;
  // AND STILL TAKEABLE BACK, which is the first three seconds of that wait
  // (w-5281ef1221). A label saying the message was still sending made it look
  // as if it should be undoable. The difference is real rather
  // than cosmetic: until the window closes nothing has been written anywhere,
  // and after it `steer` has put the user's words on the session's stdin and no undo
  // can reach them. So the message says which of the two it is in.
  held?: boolean;
  // AND, ON THE PHONE WITH THE MAC SHUT, WHY HER MAC DID NOT TAKE IT
  // (renderer/src/cloud-bridge.ts). Absent on every other message.
  refused?: string;
  // Or that Agentbox Cloud took it with the computer shut (shared/cloud-kit.mts).
  cloud?: boolean;
  // Or that it was taken and its thread's copy has not shown it yet (phone-rows.ts `copyShows`).
  sent?: boolean;
  // THE ROW THE WORDS WERE SAID ON, when they came from somewhere other than here.
  //
  // The ask usually lives on the PARENT row, and the pane used to quote it in a
  // grey box above the conversation.So it is an ordinary message now, first in
  // the thread and whole, and this carries the one thing the box had that a
  // message does not: which row those words are on, and the way back to it.
  on?: string;
}

// ONE THING THE AGENT RAN, on its own quiet line between the messages.`lines`
// is how many lines actually came back and `output` is as much of it as is
// kept, so the two disagreeing is how the screen knows to say what it is not
// showing. `more` rides the last line of a run that was cut and says how many
// others there were.
export interface AgentWork {
  kind: 'work';
  // Thread status is a separate event, never part of a group of tool calls.
  standalone?: true;
  at: number;
  verb: string;
  subject: string;
  // THE WHOLE STRING, when `subject` is a shortened form of it. 61% of the
  // work lines on a real machine were cut by the ellipsis and the six worst
  // showed 2% of themselves, so the subject is now shortened on purpose rather
  // than clipped by accident. This is what makes that recoverable: it sits
  // above the output on the line she opened, and it is empty whenever
  // shortening changed nothing.
  full?: string;
  // THE FILE THIS CALL CHANGED, whole and unshortened, when it changed one. It
  // is what turns the path on a work line into a chip that opens the code, and
  // it is empty on every line that did not write a file: a command, a search, a
  // read. `subject` cannot be used for it — the subject has been shortened from
  // the front for the screen, and what this is matched against is the change's
  // own list of paths.
  file?: string;
  output: string;
  lines: number;
  failed: boolean;
  more?: number;
  // SOMETHING SHE DID, not something the agent ran: a snooze, a picked option,
  // a rename, a close (w-49b4e45403). It never folds into the agent's work and
  // is drawn as its own quiet line with its time. `by` is the teammate who did
  // it, on a shared project.
  yours?: true;
  by?: string;
  /** An approval of a file: the link that opens it. */
  fileMark?: FileMarkLink;
}

// ONE SIDE OF THAT UNION, NAMED, because a type guard has to be able to say it
// and `AgentTurn` on its own is not it: without `kind` ruled out, a work line
// satisfies it too. item-thread.ts narrows with this (`isSaid`).
export type AgentSaid = AgentTurn & { kind?: undefined };

export type AgentEvent = AgentSaid | AgentWork;

// What comes back when she opens one. `total` is every readable message in the
// file and `omitted` is how many of them are not on screen: a session with 400
// turns is a scroll bar, not a recall, so the opening and the end are kept and
// the middle is counted out loud rather than dropped quietly.
export interface AgentConversation {
  ok: boolean;
  name?: string | null;
  turns?: AgentEvent[];
  omitted?: number;
  total?: number;
  reason?: string;
}

/**
 * Where Agentbox is in keeping itself current. Written only by main/updater.mts.
 *
 * `idle` nothing has been asked yet, `checking` mid-question, `current` there
 * is nothing newer, `downloading` one is coming, `ready` it is on disk and the
 * restart is hers to press, `error` the last look failed, `unsupported` this
 * copy cannot update itself (and `error` says why), `installing` the restart
 * was pressed on a copy run from source and it is rebuilding first.
 */
export type UpdatePhase = 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'installing' | 'error' | 'unsupported';

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string | null;
  newVersion: string | null;
  percent: number | null;
  error: string | null;
  checkedAt: number | null;
  // WHEN THE DOWNLOAD FINISHED. The inbox row built from this wears it at its
  // right end, where every other row says how old it is (update-row.ts). Null
  // in every phase but `ready`, because there is nothing waiting to be old.
  readyAt: number | null;
  // The one question the screens ask. Kept on the state so no screen has to
  // learn which phase strings mean "there is a button to press".
  ready: boolean;
  // A COPY RUN FROM SOURCE (main/source-updater.mts): that it is one, the
  // newest change titles, how many changes there are in all, and whether the
  // restart was pressed and it is rebuilding. Optional so fixtures written
  // before them still type.
  source?: boolean;
  changes?: string[];
  behind?: number | null;
  installing?: boolean;
  // WHERE THIS COPY IS RUNNING FROM, when that is a place macOS will not let
  // it update itself (shared/where-it-runs-from.mts). `canMove` is the one
  // question the screens ask, `place` is which read-only place it is, and
  // `moveError` is why the last move did not work. All absent, and `canMove`
  // false, on every copy that can update itself, which is nearly all of them.
  canMove?: boolean;
  place?: string | null;
  moveError?: string | null;
}

export interface Snapshot {
  products: Product[];
  items: WorkItem[];
  // ON THE PHONE WITH THE MAC SHUT ONLY (renderer/src/cloud-bridge.ts): her
  // replies from the phone her Mac has not taken yet, or turned down.
  phoneWaiting?: { product: string; id: string; at: number; text: string; refused?: string; cloud?: true; sent?: true }[];
  // On the hosted phone: a line saying what it shows may be out of date (cloud-bridge.ts phoneStatusLine).
  phoneStatus?: string | null;
  // On the hosted phone, signed in to an account no computer has connected to yet (phone-rows.ts phoneConnectState).
  phoneConnect?: { email: string | null } | null;
  // On the hosted phone: who it is signed in as, and when a computer of theirs last wrote (0 for never).
  phoneAccount?: { email: string | null; seenAt: number; cloud: boolean; build?: { sha: string; at: number } | null } | null;
  // The team (main/team/index.mts). Null or absent on a build with no team
  // cloud, which is the single-person app.
  team?: TeamState | null;
  teammates?: TeammatesView | null;
  /** Rooms (on for anyone on a team), AI teammates and multiplayer (main/settings.mts alphaFeatures). */
  alpha?: { rooms: boolean; teammates?: boolean; multiplayer?: boolean };
  agents?: AgentSession[];
  approvals?: Approval[];
  supervisor: SupervisorStatus;
  // Main-process files written since this process read them: code that exists
  // and is not running. ⌘R will not pick it up, only a restart will, and the
  // renderer says so. Null when the running app IS the app on disk.
  restartNeeded?: { files: string[]; since: number } | null;
  /** Where threads run and this month's cloud use, for the cloud button
   *  (renderer/src/cloud-menu.ts). Absent from an older main process. */
  cloud?: import('./cloud-menu').CloudStatus | null;
  /**
   * What was left of her rate limit at the last reading, or null before the
   * first one lands. It rides the snapshot for the same reason `restartNeeded`
   * does: it changes while the app is open. */
  usage?: Usage | null;
  usageByEngine?: Usage[];
  // Whether a newer Agentbox has already downloaded itself and is waiting for a
  // restart (main/updater.mts). It rides the snapshot rather than boot-info for
  // the same reason `restartNeeded` does: it becomes true hours into a session,
  // on a screen she is already looking at.
  update?: UpdateState;
  /**
   * WHETHER THERE ARE TWO CODING AGENTS TO CHOOSE BETWEEN, AND WHICH ONE EACH
   * ROW RUNS ON. Answered whole by `Supervisor#engineFacts`, because the
   * capability gate and the rule that an old default is not a choice being
   * made now are pinned to that one file; a screen that worked either out for
   * itself could draw "Codex" over a row about to run on Claude Code. It rides
   * the snapshot rather than the settings model because the INBOX reads it, on
   * every row.
   *
   *  `choices` is one entry long on every Mac until she opens the gate, and the
   *  three surfaces that read it all say the same thing about that: nothing new
   *  is drawn. `byItem` names only the rows whose engine DIFFERS from
   *  `workspace`, so the read on this side is `byItem[id] ?? workspace` and the
   *  map is usually empty. Optional so an older payload still
   *  typechecks. */
  engines?: {
    choices: Engine[];
    /** Any harness on offer besides Claude Code and Codex, each with its models. Read by the model menu and nothing else. */
    further?: Engine[];
    workspace: string;
    byItem: Record<string, string>;
  };
  /**
   * WHETHER THIS MAC WAS ALREADY SIGNED INTO A CODING AGENT, AND WHICH
   *  (w-e217e577e5, 2026-10-07), for the one line the walk says about it.
   *  Answered whole by `Supervisor#runsOnAccount`, for the reason `engines` is:
   *  which account the fleet spends is `_theOneAccount`'s rule, pinned to that
   *  file. Null, or absent on an older payload, on a Mac where nothing readable
   *  is signed in, and then nothing is said. The words are shared/runs-on.mts.
   *
   *  NO PLAN RIDES HERE. It did for a few hours, so the sidebar could print a
   *  tier; that row and the tier both came out the same day. What somebody pays
   *  for is on each agent's own page in Settings. */
  runsOn?: { engine: string } | null;
  // `outsideAgents` is how many of her own Claude Code sessions the inbox
  // takes: all of them, only the ones stopped on a question, or none. It rides
  // the snapshot because the inbox reads it on every draw. How much of the
  // conversation a card carries is NOT in here, deliberately: one shape was
  // chosen and it is the only one.
  config: {
    outsideAgents?: AgentMode;
    // The mode a project's agents really run in, by project slug, with the
    // workspace answer under the empty-string key. It rides the snapshot
    // because the REPLY BOX prints it on every thread, and the settings model
    // is only fetched while the settings screen is open.
    //
    // Resolved in main by `supervisor.effectivePermission`, which walks the
    // same branches the spawn does. Never computed here: a second resolver in
    // the renderer is a second answer, and the whole point of printing it is
    // that it is the true one.
    permission?: Record<string, PermissionMode>;
  };
}

// FOUR, not five.
export type View = 'inbox' | 'snoozed' | 'progress' | 'done';

// How many of her own Claude Code sessions the inbox takes. 'all' so she can go
// through them once and close them, 'waiting' for only the ones stopped on a
// question, 'off' for somebody who processes their agents somewhere else
// entirely. The values are AGENT_MODES in shared/agents.mts, which is the one
// place that decides what any of them means.
export type AgentMode = 'all' | 'waiting' | 'off';

/* ------------------------------- settings -------------------------------- */
// What a session may do. THESE ARE CLAUDE CODE'S OWN SIX PERMISSION MODES AND
// ITS OWN VALUES FOR THEM, not names of ours: read off `claude --help` and off
// code.claude.com/docs/en/permission-modes on 2026-08-23, and handed to the
// real CLI one by one to check it takes each. `default` is the config value
// Claude Code uses for the mode it labels Manual.
//
// Plus the honest seventh: flags that are none of the six. 'custom' is never
// rounded to the nearest mode, because a screen that says "Accept edits" over
// grants that are not that is a screen lying about the fleet.
/**
 * CODEX'S THREE, and they are not permission modes. Claude Code's six and these
 *  do not map onto each other in either direction: each of these is a SANDBOX
 *  plus an approval policy, which is one choice on that engine and two on this
 *  one. shared/codex-modes.mts is the list and the reasoning; this is only the
 *  type, because .mjs cannot carry one.
 */
export type CodexModeId = 'read-only' | 'auto' | 'full-access';

/**
 * WHAT A ONE-MESSAGE MODE CAN BE, on either engine. A row has one engine, so
 *  only one of the two vocabularies is ever reachable from it; this union is
 *  what the value looks like in transit, between the reply box and the run that
 *  spends it. Each consumer filters by its own list.
 */
export type AnswerMode = PermissionMode | CodexModeId;

export type PermissionMode =
  | 'default'
  | 'acceptEdits'
  | 'plan'
  | 'auto'
  | 'dontAsk'
  | 'bypassPermissions'
  | 'custom';

export interface AccountSetting {
  profile: string;
  label: string;
  dir: string | null;
  // WHOSE SUBSCRIPTION THIS ROW IS. `label` is a folder name and was the only
  // thing the page ever showed, so a row could change account underneath her
  // and read exactly the same. Null when the folder holds no login yet.
  // `accountUuid` is what tells two rows apart when the same person owns both
  // emails.
  email: string | null;
  accountUuid: string | null;
  /** Main's answer. A login with no email on file can still be signed in. */
  signedIn?: boolean;
  /**
   * Whether her work runs on THIS account and no other. False on every row
   * until she picks one, and then every account runs as it always has. */
  chosen?: boolean;
  live: boolean;
  // 'live' and 'resting' are the healthy pair; anything else is the reason this
  // account cannot be used, and 'signed-out' is the only one of them she can do
  // something about from a terminal ('org-blocked' needs an admin of that
  // workspace, which may not be her). `note` is the sentence to print.
  state: 'live' | 'resting' | TroubleCause;
  /** `at` is when it was last seen; `resetsAt` is when a limit said it lets go. */
  trouble: { cause: TroubleCause; since: number; at?: number | null; resetsAt?: number | null; note: string } | null;
  cooldownUntil: number;
  running: number;
  /**
   * The Claude plan this subscription is on, read out of Claude Code's own
   *  config file (main/claude-plan.mts). Null when it cannot be read, and then
   *  no screen says anything about a plan at all. Optional so an older payload
   *  still typechecks. */
  plan?: { label: string | null; max: boolean } | null;
}

export interface ProjectSettings {
  slug: string;
  name: string;
  dir: string;
  repoPath: string | null;
  /** Her mark for this project as a drawable url, or null for the burst. */
  logo: string | null;
  autonomous: boolean;
  /** Its threads go to her account online for her phone with the Mac shut. */
  onPhone?: boolean;
  permission: PermissionMode | 'workspace';
  permissionArgs: string[] | null;
  /** This project's own Codex mode, or 'workspace' when it has no opinion. */
  codexMode: CodexModeId | 'workspace';
  /**
   * The one Claude account this project's agents run on, or 'any' when it has
   * no tie of its own and runs on the account in use. Never a login that has
   * since been signed out: the supervisor answers 'any' for a tie it can no
   * longer honour.
   */
  account?: string;
  // The user's rules for this project, as they sit on disk. Empty means the file does
  // not exist, and a project without one is briefed exactly as it always was.
  instructions: string;
  running: number;
}

export interface WorkspaceSettings {
  /** Every project on her phone, unless she turned it off (shared/phone-snapshot.mts). */
  phoneAll?: boolean;
  agentsRunning: boolean;
  sessionsAtOnce: number;
  /**
   * How many agents we SUGGEST for this Mac, worked out from its memory and its
   * cores (main/machine.mts). It chooses the number somebody starts on and it
   * is what `machineNote` recommends. IT IS NOT A CEILING: these are developers
   * using the tool as they want, and nothing clamps to it. */
  slotsSuggested?: number;
  /**
   * The stepper's own top end, the same number on every Mac. Optional, and the
   * page falls back to 12, so an older payload draws what it always drew. */
  slotsMax?: number;
  /**
   * The one sentence saying what this Mac is and what we would run on it, or
   *  null once somebody is already at or under it. Main's words, not the
   *  page's. */
  machineNote?: string | null;
  /**
   * HOLD HEAVY WORK WHEN MEMORY IS SHORT (w-3958c3753d). `slots` is the number
   * of heavy commands at once somebody picked, null for Auto; `slotsAuto` is
   * what Auto is on this Mac; `now` is one sentence about right now, null while
   * it is off. Optional so an older payload still draws the page it drew. */
  /** Who decides how many agents run: Agentbox from this Mac's memory, or a
   *  number somebody set. `agentsTotal` is what the whole Mac runs at once,
   *  which is what the page shows; the per-account number is arithmetic nobody
   *  is asked to do. w-e5225b62ba. */
  agentsAuto?: boolean;
  agentsTotal?: number;
  agentsAutoTotal?: number;
  agentsNudge?: number;
  memoryGate?: {
    on: boolean; slots: number | null; slotsAuto: number; slotsMax: number; now: string | null;
    /** What the check has measured, for the card the page leads with. Every
     *  field is null when it is not known, and the card leaves those out. */
    reading?: {
      heavy: number | null; waiting: number | null; pressure: string | null; usedPct: number | null;
      asked: number | null; waited: number | null; refused: number | null;
      /** New agents are waiting for memory to free up (main/start-hold.mts). */
      holding?: boolean;
    };
  };
  /**
   * STOP WHAT FINISHED AGENTS LEAVE RUNNING (main/leftovers.mts). `now` is one
   * sentence about what is left right now, null while it is off. */
  leftovers?: { on: boolean; now: string | null };
  capacity: number;
  running: number;
  model: string | null;
  /**
   * WHICH CODING AGENT PICKS A TASK UP when the task says nothing, and which
   * ones she may choose between at all. `engineChoices` is
   * `Supervisor#engineChoices`, so it is one entry long on every Mac until she
   * opens the gate and the Coding agent row is not drawn there. */
  engine?: string;
  engineChoices?: Engine[];
  /**
   * What Codex calls its models on THIS Mac, and what its own config.toml runs.
   *  Both empty/null unless there is a choice, because reading them means
   *  parsing the 199KB cache codex-cli keeps and nothing would read the answer.
   *  See main/codex-models.mts. */
  codexModels?: Array<{ id: string; label: string; levels?: string[]; defaultLevel?: string | null }>;
  codexModelDefault?: string | null;
  /** Set when every Codex login offered is on ChatGPT's free plan; `endedAt` is when the latest paid plan ended. */
  codexFreePlan?: { endedAt: number | null } | null;
  /**
   * What CLAUDE CODE calls its models on THIS Mac, read off the installed
   * binary rather than off the table committed when Agentbox was built, so a
   * `claude update` reaches her picker without a release. `id` is the alias
   * Agentbox sends; `model` is what it resolves to today. Always present and
   * never empty: main falls back to the committed table on a Mac with no
   * Claude Code. See main/claude-models.mts. */
  claudeModels?: Array<{ id: string; label: string; model?: string; defaultLevel?: string | null }>;
  /**
   * What SHE has set for the whole workspace, when she has set anything: the
   *  value the Model row draws once Codex is the coding agent, and the model a
   *  Codex row that names none actually runs on
   *  (`Supervisor#codexThreadParamsFor`). Null means she has set none, and then
   *  nothing is sent and her own ~/.codex/config.toml decides. */
  codexModel?: string | null;
  /**
   * WHETHER THIS MAC HAS ASKED TO HEAR ABOUT CODEX AT ALL, and the three facts
   *  the connection card is drawn from. Absent -- which is every Mac until
   *  somebody writes the opt-in moment into zero.config.json -- means the card
   *  is not drawn and Settings says nothing about Codex anywhere.
   *
   *  It is NOT `engineChoices.length > 1`. That answers "is there a CHOICE",
   *  which is false on the one Mac this card exists for: the gate open and
   *  Agentbox unable to see her Codex. See `Supervisor#engineChoiceOpened`.
   *
   *  `trouble` is why nothing runs on it DESPITE it being here, or null. Being
   *  found is not being usable: a lapsed subscription leaves the binary exactly
   *  where it was and stops every task on that engine.
   *
   *  `account` is who this Mac is signed into Codex as, and every field of it is
   *  independently null: an API-key login has no email and no plan. Null
   *  altogether when nobody is signed in (main/codex-account.mts). */
  codex?: {
    found: boolean; certain: boolean; bin: string; url: string; trouble: string | null;
    /** Whether somebody pointed at this file themselves. See `claudeChosen`. */
    chosen?: boolean;
    account?: { email: string | null; name: string | null; plan: string | null; planNamed?: boolean; mode: string | null; accountId: string | null } | null;
    /**
     * EVERY Codex login on this Mac, one per `codexProfiles` word. The
     * supervisor has run an app-server per CODEX_HOME since a second login
     * became real; this is the first thing that can see them all. `profile`
     * is the word the fleet spawns on. */
    accounts?: Array<{
      profile: string; email: string | null; name: string | null;
      plan: string | null; planNamed?: boolean; accountId: string | null;
      signedIn: boolean; chosen: boolean;
      /** The folder holds an API key and no plan. */
      apiKey?: boolean;
    }>;
  } | null;
  permission: PermissionMode;
  permissionArgs: string[];
  /** The mode cloud runs start in, or 'same' for this computer's. */
  cloudPermission?: PermissionMode | 'same' | null;
  cloudCodexMode?: CodexModeId | 'same';
  /** Settings › Files: kept in the cloud on a paid plan, and the days a film or picture stays unopened (0 is never). */
  files?: { on: boolean; offAfterDays: number };
  /** What a Codex worker may do across the workspace. Never 'workspace' here. */
  codexMode: CodexModeId;
  // One switch over everything that leaves the machine, on at install
  // (legal/privacy.html section 10). `diagnosticsDestination` is whether this
  // copy has anywhere to send to at all: a build from source does not.
  diagnostics: boolean;
  diagnosticsDestination: boolean;
  // Whether the ADHD mode rules ride under "How agents write to you". Off
  // unless she turned it on (w-5737fe67cf).
  adhdMode?: boolean;
  // New Claude Code and Codex chats come in on their own (w-62228098e6).
  importNew?: boolean;
  alpha?: { rooms: boolean; teammates?: boolean; multiplayer?: boolean };
  // The corner tag over other apps (w-dafae58a23). On unless she turned it off.
  cornerTag?: boolean;
  outsideAgents: AgentMode;
  accounts: AccountSetting[];
  /**
   * Set only when two rows turn out to be the same Claude account, which is
   *  two folders and one subscription and therefore no extra capacity. */
  accountsNote: string | null;
  storePath: string;
  /**
   * The home folder, said by main rather than derived from `storePath`.
   * Optional so an older payload still typechecks. */
  homePath?: string;
  claudeBin: string;
  claudeFound: boolean;
  // Whether the search for Claude Code got an answer at all, as opposed to
  // failing to reach the machine. Nothing may say "missing" without it.
  claudeCertain: boolean;
  // Where to send someone who does not have it. One copy, in main/engine-bin.mts.
  claudeInstallUrl: string;
  // Whether somebody pointed at this file themselves rather than it being
  // found. A chosen path is never searched around, so the row that offers the
  // search back has to know. Optional so an older main process typechecks.
  claudeChosen?: boolean;
  // The same two facts about Codex. Either engine is enough to run the app, so
  // the walk's last card shuts the inbox only when both are missing for sure.
  // Optional so an older main process still typechecks.
  codexFound?: boolean;
  codexCertain?: boolean;
  codexInstallUrl?: string;
  standingLines: number;
  // How much of the message rules is left after her edits. Zero means she
  // emptied the box, and no session is briefed with any of them. ONE count
  // since w-3dc46f3a67, where the writing rules and the finishing rules were
  // two documents and two boxes.
  messageRulesLines: number;
  projectsWithInstructions: number;
  projectCount: number;
}

export interface Settings {
  ok: boolean;
  error?: string;
  workspace: WorkspaceSettings;
  projects: ProjectSettings[];
  /** Archived projects, off every list but the one that brings them back.
   *  Absent from a main process older than archiving. */
  archivedProjects?: { slug: string; name: string; dir: string }[];
}

// A repeating task: a RULE, not a work item, so it never runs, is never claimed
// and cannot be finished by a worker. Its runs are ordinary items labelled
// repeat:<id>, which is also how the run log finds them.
// What a schedule IS, apart from the rule that carries it: the composer and the
// reply box hand this shape around before any rule exists.
export interface RepeatShape {
  every: 'day' | 'weekday' | 'week';
  on?: number;
  at: string;
}

export interface RepeatRule {
  id: string;
  product: string;
  productName: string;
  title: string;
  body?: string;
  priority?: number;
  every: 'day' | 'weekday' | 'week';
  on?: number;              // 0..6 when every is 'week'
  at: string;               // 24h local time, "09:00"
  // Which coding agent and which model every run of this rule is marked with.
  // Absent on a rule that names neither, which is every rule written before the
  // picker existed; those runs go to the workspace default like any unmarked row.
  engine?: string;
  model?: string;
  createdAt: number;
  updatedAt?: number;
  served: string;           // the period key last served, "2026-08-12"
  misses: number;
  alerted: number;
  lastOccurrence?: string;
}

/** Which address the phone QR code carries (main/phone-link.mts). */
export type PhoneRoute = 'wifi' | 'tailscale';
export type PhoneDevice = { id: string; name: string; ip: string | null; firstSeen: number; lastSeen: number; live: boolean; alerts: boolean; alertError: string | null };
export type PhoneLink = {
  on: boolean;
  listening: boolean;
  error: string | null;
  port: number;
  /** The code carries an https address (Tailscale's certificate). */
  secure: boolean;
  /** Tailscale is still putting the https address up. */
  settingUp: boolean;
  via: PhoneRoute | null;
  routes: Array<{ via: PhoneRoute; host: string }>;
  url: string | null;
  /** The QR code as an svg document. */
  qr: string | null;
  devices: PhoneDevice[];
};

declare global {
  interface Window {
    zero?: {
      snapshot(ask?: { since?: string; open?: { product: string | null; id: string } | null }): Promise<Snapshot>;
      // The thread on screen, or null anywhere that is not one thread. Optional:
      // a preload from before this channel existed simply never says.
      looking?(p: { product: string | null; id: string | null }): Promise<boolean>;
      // How long this window's own thread held (./window-holds.ts).
      windowHeld?(ms: number): Promise<boolean>;
      // Its long tasks and slow answers to input over the last minute (./window-lag.ts).
      windowLag?(lag: { longMs: number; longest: number; slow: number; worst: number }): Promise<boolean>;
      refreshUsage?(p?: { engine?: 'claude' | 'codex'; ask?: boolean }): Promise<{ ok: boolean; reading?: Usage; error?: string }>;
      accountUsage?(p: { refresh?: boolean; engine?: 'claude' | 'codex' }): Promise<{ readings: AccountUsageReading[] }>;
      // Whether a screen reader is running, which is what decides xterm's
      // accessibility tree. Optional: a preload from before this channel
      // existed has no such function, and `api.assistiveTech` reads that as no.
      assistiveTech?(): Promise<boolean>;
      olderItems?(p: { offset: number; limit: number }): Promise<{ items: WorkItem[]; more: boolean }>;
      crash?(p: { name: string; message: string; stack: string }): Promise<unknown>;
      draftCopy?: { read(): string | null; write(text: string): void };
      windowButtons?(p: { dark: boolean }): Promise<unknown>;
      blankCheck?(p: { thread: string; facts: Record<string, unknown>; lateMs: number; longTaskMs: number }): Promise<string | null>;
      // A count. The name is checked against the approved list in the main
      // process, which attaches everything else; nothing from this side rides along.
      track?(name: string, count?: number): Promise<boolean>;
      agentReply(p: { pid: number; text: string; engine?: string }): Promise<{ ok: boolean; delivered?: boolean; working?: boolean; name?: string; reason?: string }>;
      agentReveal(p: { pid: number; engine?: string; sessionId?: string | null }): Promise<{ ok: boolean; name?: string; reason?: string }>;
      bringInSession?(p: { pid: number; engine?: string; sessionId?: string | null }): Promise<BringInResult>;
      agentConversation(p: { pid: number; sessionId: string | null; cwd: string; engine?: string }): Promise<AgentConversation>;
      dashboard(slug: string): Promise<ProductDashboard | null>;
      terminal<A extends TerminalAction>(p: TerminalAsk<A>): Promise<TerminalAnswer<A>>;
      // Null from the phone's own site, which has no coding agents to update.
      agentUpdate?(p:{engine:string;action:AgentUpdateAction}):Promise<AgentUpdate | true | null>;
      commandCatalog(p: {product: string; id: string}): Promise<string[]>;
      command(p: {product: string; id: string; text: string}): Promise<{state: string; at: number; text?: string; name?: string}>;
      compact(p: { product: string; id: string }): Promise<{state: string; at: number}>;
      remoteControl(p: {product: string; id: string; action?: string}): Promise<{state: string; at: number; text?: string; url?: string; mayBeActive?: boolean} | null>;
      compactionStatus(p: {product: string; id: string}): Promise<{state: string; at: number} | null>;
      answer(p: { product: string; id: string; answer?: string; status?: string; priority?: number; permissionMode?: string | null; model?: string | null; effort?: string | null; now?: boolean; inReplyTo?: string; closeUnshipped?: boolean; runAt?: number; putAway?: boolean; reopenAs?: { status?: string; mine?: boolean }; reopen?: boolean }): Promise<WorkItem>;
      sendNow(p: { product: string; id: string }): Promise<{ ok: boolean; interrupted: boolean }>;
      setProductOrder(p: { order: string[] }): Promise<unknown>;
      setThreadPlaces(p: { places: Record<string, number | null> }): Promise<unknown>;
      setThreadPins?(p: { pins: Record<string, true | null> }): Promise<unknown>;
      seenHere?(p: { seen: Record<string, number> }): Promise<unknown>;
      setThreadOnMac?(p: { onMac: Record<string, boolean | null> }): Promise<unknown>;
      moveToCloud?(p: { ids: string[]; product?: string; id?: string }): Promise<{ moving?: number; ok?: boolean }>;
      setProductHidden(p: { product: string; hidden: boolean }): Promise<unknown>;
      compose(p: { product: string; title: string; body?: string; label?: string; kind?: string; priority?: number; runAt?: number; start?: 'later' | 'now'; labels?: string[]; model?: string; engine?: string; effort?: string; assignee?: string; due?: string; visibility?: 'team' | 'people' | 'private'; visibleTo?: string[]; onMac?: boolean }): Promise<WorkItem>;
      routeThread?(p: { product: string; id: string; to: string }): Promise<{ ok: true }>;
      answerRouteOffer?(p: { product: string; id: string; make: boolean }): Promise<{ ok: true; made: string | null }>;
      // Feedback to the Agentbox team (main/feedback.mts). Optional: an older
      // main process under a newer window has no such door.
      sendFeedback?(p: { text: string; files: { name: string; type: string; size: number; data: string }[] }): Promise<{ ok: boolean; error?: string }>;
      // The team version (main/team/index.mts through main/ipc.mts).
      teamSignIn(): Promise<TeamCallResult>;
      teamSignInCancel(): Promise<TeamCallResult>;
      teamSignInReopen(): Promise<TeamCallResult>;
      teamSignOut(): Promise<TeamCallResult>;
      teamSignInEmail(p: { email: string; password: string }): Promise<TeamCallResult>;
      teamRename(p: { name: string }): Promise<TeamCallResult>;
      teamUpdateMe?(p: { name?: string; photo?: PictureIn | null }): Promise<TeamCallResult>;
      teamSetLogo?(p: { photo: PictureIn | null }): Promise<TeamCallResult>;
      teamRemoveMember(p: { personId: string; handTo?: string | null; mates?: { id: string; to: string | null }[] }): Promise<TeamCallResult>;
      teamLeave(): Promise<TeamCallResult>;
      teamCancelInvite(p: { email: string }): Promise<TeamCallResult>;
      teamSignUp(p: { name: string; email: string; password: string }): Promise<TeamCallResult>;
      teamConfirmation(): Promise<TeamCallResult>;
      teamResendConfirmation(): Promise<TeamCallResult>;
      teamCreate(p: { name: string }): Promise<TeamCallResult>;
      teamAcceptInvite(p: { teamId: string }): Promise<TeamCallResult>;
      teamInvite(p: { email: string }): Promise<TeamCallResult>;
      teamStatus(p: { text: string; hold: string; until?: number }): Promise<TeamCallResult>;
      teamShare(p: { product: string; visibility: 'team' | 'people' | 'private'; people?: string[] }): Promise<TeamCallResult>;
      teamSync(): Promise<TeamCallResult>;
      teamRoute(p: { product: string; id: string; route: 'agent' | 'me' | 'back' }): Promise<TeamCallResult>;
      teamThreadWork(p: { personId: string; threadId: string }): Promise<TeammateThreadWork>;
      findInThreads(p: { query: string; limit?: { lines?: number; files?: number; comments?: number }; opened?: Record<string, number> }): Promise<FoundInThreads>;
      warmFindInThreads(): Promise<boolean>;
      findByDescription?(p: { description: string; candidates: import('../../shared/find-by-description.mts').FindCandidate[] }): Promise<import('../../shared/find-by-description.mts').FindAnswer>;
      fileMark(p: { product: string; id: string; mark: ArtifactMark }): Promise<{ ok: boolean; error?: string }>;
      fileNewVersion?(p: { product: string; id: string; path: string; text: string; since?: string | null }): Promise<{ ok: boolean; path?: string; error?: string }>;
      teamMarkFile(p: { personId: string; threadId: string; mark: ArtifactMark }): Promise<TeamCallResult>;
      connections?(): Promise<ConnectionsList>;
      connectionsConnect?(p: ConnectAsk): Promise<ConnectAnswer>;
      connectionsAdd?(p: { address: string; key?: string }): Promise<ConnectAnswer>;
      connectionsChoose?(p: { id: string; names: string[] }): Promise<ConnectionTile | null>;
      connectionsCopy?(p: CopyAct): Promise<{ ok: boolean; error?: string }>;
      connectionsCancel?(p: { id: string }): Promise<boolean>;
      connectionsCheck?(p: { id: string }): Promise<ConnectionTile | null>;
      connectionsDisconnect?(p: { id: string }): Promise<boolean>;
      connectionsAccept?(p: { id: string }): Promise<boolean>;
      filesPlace?(opts?: { soon?: boolean }): Promise<FilesPlaceList>;
      filesPlaceOpen?(p: { key: string }): Promise<FilesPlaceView | null>;
      filesPlaceEdit?(p: { key: string; text: string }): Promise<{ ok: boolean; error?: string; goes?: 'sent'; to?: string }>;
      filesPlaceMark?(p: { key: string; mark: ArtifactMark }): Promise<{ ok: boolean; error?: string }>;
      filesPlaceFolder?(p: FileFolderAct): Promise<{ ok: boolean; error?: string; folder?: string | null; ids?: string[] }>;
      filesPlaceNew?(p: { project: string; name: string; kind: 'document' | 'table'; folder: string | null }): Promise<{ ok: boolean; error?: string; key?: string }>;
      filesPlaceUpload?(p: { project: string; folder: string | null }): Promise<FilesUploaded>;
      filesPlaceTrash?(p: { keys: string[]; older?: boolean }): Promise<FilesTrashed>;
      filesPlaceUntrash?(p: { token: string }): Promise<{ ok: boolean; back?: number; error?: string }>;
      filesCloud?(): Promise<FilesCloudStatus>;
      fileElsewhere?(p: { product: string; id: string; room?: string; copies: { path: string; file: string }[] }): Promise<FileElsewhere[]>;
      fileLine?(p: { product: string; id: string; room?: string }): Promise<FileLine[]>;
      teamComment(p: { personId: string; threadId: string; text: string }): Promise<TeamCallResult>;
      teamContinueBrief(p: { personId: string; threadId: string }): Promise<{ title: string; body: string; files: { name: string; srcPath: string }[]; from: { personId: string; threadId: string } }>;
      teamContinued(p: { personId: string; threadId: string }): Promise<TeamCallResult>;
      teamReact(p: { product: string; id: string; on: string; emoji: string; off?: boolean }): Promise<TeamCallResult>;
      teamEdit(p: { product: string; id: string; on: string; text?: string; gone?: boolean }): Promise<TeamCallResult>;
      micAccess?(): Promise<'granted' | 'settings'>;
      teamMessage(p: { to: string | string[]; body: string; priority?: number; files?: TeamMessageFile[]; subject?: string }): Promise<TeamCallResult>;
      teamSeen(p: { product: string; id: string }): Promise<boolean>;
      teamMoveToThread(p: { product: string; id: string; on: string }): Promise<TeamCallResult>;
      teamGiveTask(p: { to: string; title?: string; body: string; priority?: number; due?: string; files?: TeamMessageFile[]; visibility?: 'team' | 'people' | 'private'; visibleTo?: string[]; blockedBy?: string[] }): Promise<TeamCallResult>;
      teamMessageMate(p: { owner: string; mate: string; text: string }): Promise<TeamCallResult>;
      teamHandOn(p: { product: string; id: string; to: string; note?: string }): Promise<TeamCallResult>;
      teamAsk(p: { product: string; id: string; to: string; kind: 'help' | 'review'; note?: string; step?: string }): Promise<TeamCallResult>;
      teamHandBack(p: { product: string; id: string; verdict?: 'done' | 'yes' | 'changes'; words?: string }): Promise<TeamCallResult>;
      teamTaskBrief(p: { product: string; id: string }): Promise<{ title: string; body: string; files: { name: string; srcPath: string }[] }>;
      rooms?(p: { op: string; args?: unknown[] }): Promise<RoomsResult>;
      teammates?(p: { op: string; args?: unknown }): Promise<TeammatesResult>;
      threadEdit(p: { product: string; id: string; patch: ThreadEditPatch }): Promise<{ ok: boolean; error?: string }>;
      /** Move a thread to another project (shared/move-thread.mts). Answers
       *  with the row it became there, or with the reason in words. */
      moveItem(p: { product: string; id: string; to: string }): Promise<{ ok: boolean; error?: string; item?: WorkItem; from?: string; to?: string }>;
      schedule(p: { product: string; id: string; runAt: number }): Promise<WorkItem>;
      snooze(p: { product: string; id: string; snoozedUntil: number }): Promise<WorkItem>;
      repeats(): Promise<RepeatRule[]>;
      composeRepeat(p: { product: string; title: string; body?: string; priority?: number; rule: RepeatShape; engine?: string; model?: string; startsNext?: boolean }): Promise<RepeatRule>;
      setRepeat(p: { product: string; id: string; rule: Partial<RepeatShape & { title: string; body: string; priority: number; startsNext: boolean }> }): Promise<RepeatRule>;
      endRepeat(p: { product: string; id: string }): Promise<RepeatRule>;
      pauseSupervisor(paused: boolean): Promise<SupervisorStatus>;
      createProduct(p: { name: string; repoPath?: string | null }): Promise<{ slug: string }>;
      // THE FIRST RUN. Both optional for the same reason chooseFolder is: a
      // page kept alive by ⌘R can be attached to a main process built before
      // either channel existed, and the walk has to fall back rather than
      // throw.
      firstRunAnswer?(p: { product: string; id: string }): Promise<{ item: WorkItem; line: string; found: boolean }>;
      firstRunWalking?(p: { walking: boolean }): Promise<SupervisorStatus>;
      // A second Agentbox as a brand new user, beside this one. Optional for the
      // same reason as the two above: a page kept alive by ⌘R can be attached
      // to a main process packed before this channel existed, and the ⌘K row
      // has to be able to say so rather than throw.
      openFreshUser?(p?: { withAgents?: boolean; withTools?: boolean }): Promise<FreshUser>;
      // The demo inbox, beside this one. Optional for the same reason.
      openDemo?(): Promise<DemoOpened>;
      // Optional: it arrives with a main-process build, and a renderer running
      // against an older one has to be able to say so rather than throw.
      chooseFolder?(p?: { startIn?: string }): Promise<{ path: string | null; refused?: string; browse?: boolean }>;
      // The picker the app draws itself, for a tab with no Mac dialog.
      listFolders?(p?: { at?: string | null; showHidden?: boolean }): Promise<FolderListing>;
      folderExists?(p: { path: string }): Promise<{ exists: boolean }>;
      // `withdraw` is read by the phone's bridges, which take a waiting reply back (phone-rows.ts takeBack).
      stopSession(p: { product: string; id: string; withdraw?: boolean }): Promise<WorkItem>;
      runNow?(p: { product: string; id: string }): Promise<{ ok: boolean; reason?: 'running' | 'missing' | 'paused' | 'scheduled' | 'held' }>;
      reopen(p: { product: string; id: string }): Promise<WorkItem>;
      // The user's standing instructions: one text, briefed to every session.
      instructionRead?(id: string): Promise<{text:string;defaultText:string;storeTools?:boolean;error?:string}>;
      instructionWrite?(id:string,text:string): Promise<{ok:boolean;error?:string}>;
      // Her own earlier versions of one instruction box, newest first.
      instructionHistory?(id:string): Promise<{versions:{ts:number;chars:number}[];error?:string}>;
      instructionVersion?(id:string,at:number): Promise<{text:string;error?:string}>;
      standingRead?(): Promise<{ text: string; error?: string }>;
      standingWrite?(p: { text: string }): Promise<{ ok: boolean; error?: string }>;
      // The message rules: shipped filled in, hers to change or empty. One
      // document since w-3dc46f3a67, where this was writingRules* and
      // finishing* on two channels.
      messageRulesRead?(): Promise<{ text: string; error?: string }>;
      messageRulesWrite?(p: { text: string }): Promise<{ ok: boolean; error?: string }>;
      // The settings screen. Every write answers with the whole settings object
      // again, so the screen redraws from what the main process now believes
      // rather than from what the click assumed.
      settingsRead?(): Promise<Settings>;
      setProjectSetting?(p: { product: string; key: string; value: unknown }): Promise<Settings>;
      setWorkspaceSetting?(p: { key: string; value: unknown }): Promise<Settings>;
      projectInstructionsRead?(p: { product: string }): Promise<{ ok: boolean; text: string; error?: string }>;
      projectInstructionsWrite?(p: { product: string; text: string }): Promise<{ ok: boolean; error?: string }>;
      onEscapeBrowser?(fn: () => void): () => void;
      /**
       * A key the app owns, pressed while the keyboard was inside an open
       *  file. shared/artifact-keys.mts says which keys those are. */
      onKeyInTheFile?(fn: (k: { key: string; meta?: boolean; ctrl?: boolean; alt?: boolean; shift?: boolean; fromGuest?: boolean }) => void): () => void;
      saveAttachments(p: { product: string; files: Array<{ name: string; dataBase64?: string; srcPath?: string }> }): Promise<Array<{ rel: string; name: string; image: boolean }>>;
      pathForFile(file: File): string | null;
      /** Pasted bytes to disk, so the draft carries a path. */
      // Bytes for a paste, a path for a drag. One or the other, never neither.
      // `name` comes back when a TIFF or HEIC was turned into a PNG or JPEG.
      stageAttachment(p: { name: string; dataBase64?: string; srcPath?: string }): Promise<{ path: string; name?: string }>;
      /** One piece of a file with no path, in order from `at: 0`; answers the staged file so far. */
      stageAttachmentPart?(p: { id: string; name: string; at: number; dataBase64: string }): Promise<{ path: string; size: number }>;
      onChanged(fn: () => void): () => void;
      approve?(p: { id: string; allow: boolean; note?: string }): Promise<{ ok: boolean }>;
      // Fired for the button AND for the Cmd+Y/Cmd+N chord that main catches
      // itself, which is the only way the page hears about the chord at all.
      onApprovalAnswered?(fn: (a: { id: string; allow: boolean }) => void): () => void;
      badge?(count: number): Promise<void>;
      // The corner tag over other apps (main/corner-tag.mts).
      cornerTag?(state: {
        ready: { id: string; title: string; says: string; since?: number; open?: string | null }[];
        working: number;
      }): Promise<void>;
      // screenDetail is which set of theme pictures this screen wants, 'soft' or
      // 'sharp' (main/screen-detail.mts). It rides here rather than being
      // pushed because the answer is needed on the first paint.
      bootInfo?(): Promise<{ reloaded: boolean; builtAt: number; recovered?: string | null; revived?: string | null; screenDetail?: string }>;
      onJoinRoom?(fn: () => void): () => void;
      takeJoin?(): Promise<string | null>;
      takeThreadLink?(): Promise<{ owner: string; id: string } | null>;
      onThreadLink?(fn: () => void): () => void;
      // Keeping Agentbox current (main/updater.mts). Look again now, and restart
      // onto the version that already downloaded itself.
      updateCheck(): Promise<UpdateState>;
      updateInstall(): Promise<{ started: boolean }>;
      updateMove(): Promise<{ moved: boolean; error: string | null }>;
      // The window moved to a screen that wants the other set.
      onScreenDetail?(fn: (s: { detail: string }) => void): () => void;
      // The wake sweep's one line: agents put back on the work the lid
      // interrupted, and how many are waiting on her because their session was
      // gone. Startup's version of it rides on bootInfo instead.
      onRecovered?(fn: (r: { text: string }) => void): () => void;
      // A thread opened on the phone, and when.
      onSeenOnPhone?(fn: (s: { id: string; at: number }) => void): () => void;
      // ⌘R is about to reload: write what the grace window is holding first.
      onWriteHeld?(fn: () => Promise<void>): () => void;
      // What arrived. The page does not choose the words and does not choose
      // whether to speak at all; only the main process can see whether she is
      // looking at the window (main/notify.mts).
      notify?(arrivals: Array<{
        id: string;
        title: string;
        product?: string | null;
        productName?: string | null;
        // An approval's thread, by its list name, which heads the phone's alert.
        thread?: string | null;
        // An approval's thread id, which the phone's alert opens.
        item?: string | null;
        kind: string;
      }>, needsYou?: Array<{ id: string; product: string }>): Promise<void>;
      // She clicked the banner: open this row.
      onOpenItem?(fn: (p: { id: string }) => void): () => void;
      onFind?(fn: (p: { step?: number }) => void): () => void;
      onZoomPercent?(fn: (p: { percent?: number }) => void): () => void;
      onPhoneChanged?(fn: () => void): () => void;
      phoneLink?(p: { action: 'status' | 'on' | 'off' | 'reset' | 'via' | 'stop-alerts'; via?: PhoneRoute; device?: string }): Promise<PhoneLink>;
      sessionTrace?(p: { product: string; id: string; whole?: boolean; have?: Record<string, string> }): Promise<{ sessions: Array<{ startedAt: number; text: string }> }>;
      itemHistory?(p: { product: string; id: string; before?: number }): Promise<{ ok: boolean; lines: LedgerLine[]; error?: string }>;
      // `mode`: 'resolve' finds the file without opening it, 'source' opens it in the editor,
      // 'reveal' shows it in Finder. `app` is one `openWith` listed for the file.
      openArtifact?(p: { product: string; src: string; mode?: string; thread?: string; app?: string }): Promise<OpenedFile>;
      openWith?(p: { product: string; src: string; thread?: string }): Promise<AppsThatOpen>;
      folderPictures?(p: { product: string; src: string }): Promise<{ ok: boolean; folder?: string; pictures?: string[]; total?: number; error?: string }>;
      readDoc?(p: { product: string; src: string; thread?: string }): Promise<{ ok: boolean; text?: string; mtime?: number; error?: string; coming?: boolean; waits?: boolean; carry?: CarryState }>;
      writeDoc?(p: { product: string; src: string; text: string; mtime: number; thread?: string }): Promise<{ ok: boolean; mtime?: number; error?: string; stale?: boolean }>;
      fileLink?(p: FileLinkAsk): Promise<FileLinkState>;
      fileLinkShare?(p: FileLinkAsk): Promise<FileLinkState>;
      fileLinkStop?(p: { token: string }): Promise<{ ok: boolean; error?: string }>;
      fileLinks?(): Promise<{ ok: boolean; error?: string; links?: PublicLink[] }>;
      fileLinkComments?(p: { token: string }): Promise<{ ok: boolean; error?: string; comments?: LinkComment[] }>;
      fileLinkComment?(p: { token: string; text: string; place?: NotePlace | null; product?: string; thread?: string; src?: string }): Promise<{ ok: boolean; error?: string; comments?: LinkComment[] }>;
      fileLinkAccess?(p: { token: string; access: LinkAccess; can: LinkCan }): Promise<{ ok: boolean; error?: string }>;
      fileLinkPeople?(p: { token: string }): Promise<{ ok: boolean; error?: string; people?: LinkPerson[] }>;
      fileLinkPerson?(p: { token: string; email: string; can: LinkCan | null }): Promise<{ ok: boolean; error?: string; people?: LinkPerson[] }>;
      bringSharedFile?(p: { link: string; product: string | null }): Promise<{ ok: boolean; error?: string; product?: string; id?: string; src?: string }>;
      takeSharedFile?(): Promise<string | null>;
      onSharedFile?(fn: () => void): () => void;
      retryFile?(p: { product: string; src: string }): Promise<unknown>;
      codeChange?(p: { product: string; src: string; summary?: boolean }): Promise<{ ok: boolean; change?: unknown; error?: string }>;
      codeFile?(p: { product: string; src: string; path: string }): Promise<{ ok: boolean; text?: string; mtime?: number; path?: string; error?: string }>;
      saveCodeFile?(p: { product: string; src: string; path: string; text: string; mtime: number }): Promise<{ ok: boolean; mtime?: number; path?: string; stale?: boolean; error?: string }>;
      railNote?(p: { product: string }): Promise<{ ok: boolean; text?: string; mtime?: number; error?: string }>;
      saveRailNote?(p: { product: string; text: string }): Promise<{ ok: boolean; mtime?: number; error?: string }>;
      scheduleAgent?(p: { key: string; runAt: number }): Promise<{ ok: boolean; runAt: number }>;
      unreplyAgent?(p: { key: string }): Promise<{ ok: boolean; repliedAt: number }>;
      closeAgent?(p: { key: string; through: number }): Promise<{ ok: boolean; doneThrough: number }>;
      resumeAgents?(p?: { ids: string[] }): Promise<{ ok: boolean; cleared?: number }>;
      resumeItems?(p: { ids: string[] }): Promise<{ ok: boolean } & TryAgainOutcome>;
      redeliver?(p: { product: string; id: string }): Promise<{ ok: boolean; error?: string }>;
      claudeRecheck?(): Promise<{ ok: boolean; error?: string; workspace?: { claudeFound?: boolean; claudeCertain?: boolean; claudeInstallUrl?: string } }>;
      codexRecheck?(): Promise<{ ok: boolean; error?: string; workspace?: { found?: boolean; certain?: boolean } }>;
      codexAddAccount?(): Promise<AddedAccount>;
      claudeAddAccount?(): Promise<AddedAccount>;
      engineBin(p: { engine: 'claude' | 'codex'; action?: 'search' }): Promise<Settings & { canceled?: boolean; refused?: string }>;
      engineSetup?(p: { action: 'ready' | 'start' | 'status' | 'again' | 'cancel'; engine: 'claude' | 'codex' }): Promise<EngineSetupAnswer>;
      projectRename?(p: { product: string; name: string }): Promise<Settings>;
      projectIcon(p: { product: string }): Promise<Settings & { canceled?: boolean }>;
      projectIconClear?(p: { product: string }): Promise<Settings>;
      projectSeenBy?(p: { product: string; who: 'private' | 'team' | 'people'; people?: string[] }): Promise<{ ok: boolean; error?: string }>;
      projectArchive?(p: { product: string; archived: boolean }): Promise<Settings>;
      agentFiles?(p: { folder: string | null; product: string | null }): Promise<{ user?: AgentFile[]; project?: AgentFile[]; chosen?: string[] | null }>;
      agentFolders?(): Promise<{ folders?: AgentFolder[] }>;
      importAgents?(p: { product: string; agents: string[] }): Promise<{ added?: number; already?: number }>;
      agentThreads?(): Promise<{ threads?: SessionThread[] }>;
      searchAgentThreads?(p: { again?: boolean }): Promise<{ threads?: SessionThread[]; reached?: number }>;
      importThreads?(p: { product: string; threads: string[]; land?: 'sorted' | 'inbox' }): Promise<{ added?: number; already?: number; done?: number }>;
      firstRunExamples?(p: { product: string }): Promise<{ ids: string[] }>;
      firstRunPractice?(opts?: { bare?: boolean }): Promise<{ slug: string; examples: string[]; backdrop?: string[] }>;
      firstRunPracticeEnd?(): Promise<unknown>;
      onboardingArm?(): Promise<unknown>;
      notifyTest?(): Promise<unknown>;
      notifySettings?(): Promise<unknown>;
      cloudSignIn?(p: { action: 'start' | 'code' | 'cancel' | 'remove'; engine: 'claude' | 'codex'; key?: string | null; code?: string }): Promise<{ ok: boolean; key?: string | null; error?: string }>;
      cloudSendFile?(p: { product: string; id: string; path?: string; choose?: boolean; hold?: boolean; also?: string }): Promise<{ ok: boolean; path?: string; canceled?: boolean; held?: boolean; words?: string; error?: string }>;
      cloudFileInfo?(p: { path: string }): Promise<{ ok: boolean; size?: number; error?: string }>;
      cloudSendCode?(p: { product: string; id: string; about: string; code: string; also?: string }): Promise<{ ok: boolean; error?: string }>;
      cloudKey?(p: { action: 'save' | 'remove'; name: string; value?: string; label?: string; reply?: { product: string; id: string; answer: string } }): Promise<{ ok: boolean; keys?: { name: string; savedAt: number | null; label?: string | null }[]; freed?: string[]; cloudOff?: boolean; error?: string }>;
      cloudAccountSignIn?(p: { method: 'google' | 'email' | 'sign-up' | 'resend' | 'agree' | 'reset' | 'reset-wait' | 'new-password'; email?: string; password?: string; name?: string; acceptTerms?: boolean }): Promise<{ ok: boolean; confirm?: boolean; needsTerms?: boolean; sent?: boolean; opened?: boolean; error?: string; cancelled?: boolean }>;
      cloudAccountCancel?(): Promise<unknown>;
      cloudAccountReopen?(): Promise<unknown>;
      cloudAccountSignOut?(): Promise<unknown>;
      cloudAccountPlan?(): Promise<CloudPlan>;
      cloudAccountPay?(p: { plan: 'pro' | 'plus' | 'max' }): Promise<{ ok: boolean; where?: 'checkout' | 'billing' | 'started'; error?: string; message?: string }>;
      cloudAccountFromTeam?(p: { acceptTerms: boolean }): Promise<{ ok: boolean; error?: string; message?: string }>;
      cloudAccountBilling?(): Promise<{ ok: boolean; error?: string; message?: string }>;
      cloudClipboardCode?(): Promise<{ code: string | null }>;
    };
  }
}

export type AppBridge = NonNullable<Window['zero']>;

/** What a project's dashboard ledger folds to (main/store.mts readDashboard). */
export interface ProductDashboard {
  stage?: string;
  headline?: { label: string; value: string } | null;
  rows?: { label: string; value: string }[];
  intent?: string;
  oneLiner?: string | null;
}

export type TerminalAction = 'open' | 'read' | 'write' | 'resize' | 'close';
export type TerminalAsk<A extends TerminalAction = TerminalAction> = { product: string; id: string; action: A; data?: string; cols?: number; rows?: number; offset?: number; wait?: number };
/** A read of the shell (main/task-terminals.mts TerminalState). `live`: the read waited for output. */
export interface TerminalScreen { token: string; cwd: string; data: string; offset: number; truncated: boolean; exited: boolean; exitCode: number | null; process: string; live?: true }
/** Opening and reading answer the screen; writing, resizing and closing answer `true`. */
export type TerminalAnswer<A extends TerminalAction> = A extends 'open' | 'read' ? TerminalScreen : true;

export type AgentUpdateAction = 'check' | 'recheck' | 'start' | 'status' | 'refresh';
/** One coding agent's update (main/agent-updates.mts UpdateEntry). */
export interface AgentUpdate { engine: string; state: string; message?: string; checkedAt?: number; installed?: string; latest?: string }

/** Where a path in a message resolved to (main/ipc.mts zero:open-artifact). */
export interface OpenedFile { ok: boolean; opened?: string; url?: string; error?: string; coming?: boolean; waits?: boolean; note?: string; carry?: CarryState }
/** What main/ipc.mts zero:open-with answers: the apps, default first, and whether the file can be shown in its folder. */
export interface OpenWithApp { path: string; name: string; isDefault: boolean; icon?: string | null }
export interface AppsThatOpen { ok: boolean; apps: OpenWithApp[]; reveal?: boolean; finder?: boolean }
export interface AddedAccount { ok: boolean; command?: string; home?: string; error?: string }
export interface EngineSetupAnswer {
  ok: boolean; error?: string; phase?: EngineSetupState['phase']; log?: string;
  found?: boolean; signedIn?: boolean; certain?: boolean; bin?: string | null; already?: boolean;
  tooOld?: boolean; version?: string;
}


/**
 * ONE FOLDER'S WORTH OF THE DISK, as the app's own picker reads it.
 *
 *  `at` is always an absolute path: the screen may send `~` or a typed path and
 *  main answers with the real one. `parent` is null at the root and nowhere
 *  else. `refused` is the verdict on `at` ITSELF, so the picker can say whether
 *  the folder she is standing in could be a project before she chooses it.
 */
export type FolderListing = {
  at: string;
  parent: string | null;
  home: string;
  folders: { name: string; path: string }[];
  refused?: string | null;
  unreadable?: string;
};

/** What a person may change on a thread from its summary (main/store.mts threadEdit). */
export type ThreadEditPatch = Partial<{
  problem: string; progress: string; solution: string;
  /** When a person said it shipped; 0 takes that back. */
  shippedAt: number;
  /** A rename: the name every row shows. The title stays the message. */
  label: string;
  /** 'now' is how a thread leaves Later and starts (w-afb66e6661). */
  start: 'later' | 'now';
  visibility: 'team' | 'people' | 'private'; visibleTo: string[]; priority: number;
  blockedBy: string[]; blocks: string[];
}>;

/** Where a file's live room is, and who this copy is in it (main/team/live-room.mjs). */
export interface LiveRoomTicket {
  url: string;
  me: { name: string; person: string; color: string; kind: 'person' | 'agent'; canSave: boolean; owner: boolean };
}
