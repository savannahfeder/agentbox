// Work items: the neutral substrate under a self-driving product.
//
// This module is the PURE core, zero-dep ESM, so every writer shares one set of
// rules: the MCP server (many processes at once), the app's main process, and a
// renderer that folds the same lines to draw the same list. No filesystem, no
// network, no Date.now except as an injected default.
//
// What lives here is MECHANISM ONLY: identity, lifecycle, claiming, leases,
// fencing. What a work item MEANS (a milestone, a question, a bug, a next move,
// whether a category has earned the right to act without asking) is deliberately
// NOT here. That judgment belongs to the surface above this one, which is going
// to iterate hard, and a substrate that encoded this week's theory of work would
// have to be rewritten every time the theory moved.
//
// The storage shape is the ledger the dashboard already uses: append-only jsonl,
// folded newest-wins per field. There is no read-modify-write, so a dozen server
// processes cannot lose each other's writes. Two rules make that safe rather
// than merely likely:
//
//   FENCING    Every claim takes a monotonically increasing epoch. Every later
//              agent line carries the epoch it was written under, and the fold
//              DISCARDS any agent line whose epoch is below the current one.
//              Without it, lease expiry is a zombie-writer bug: worker A's lease
//              expires mid-task, B claims, then A (alive, just slow) appends
//              "done" and newest-wins believes A. With it, breaking a lease is
//              safe rather than mostly safe.
//
// AUTHORITY The founder is not a worker, so a founder line carries NO epoch, is
// never discarded as stale, and outranks any agent line for the fields it sets.
// This is what lets the app write an answer while a worker still holds the
// claim: the answer lands, the worker's own status keeps flowing under its
// epoch, and neither erases the other. Same rule as beats in
// shared/dashboard.mts.

import { resolveEdits } from './message-edits.mts';
import { cleanVoice } from './agent-voice.mts';
import { cleanMark, cleanPlace, isBookkeepingMark, marksOf, type NotePlace, type RawPlace } from './artifact-marks.mts';
import { isContinuedNote } from './thread-continued.mts';
import { wordWaits, type AnsweredItem } from './answers.mts';
import type { AgentVoice } from './agent-voice.mts';
import type { EditLine, MessageEdit } from './message-edits.mts';
import { cleanSignIn, cleanSignInAnswer, type SignInAnswer, type SignInAsk } from './sign-in-ask.mts';

export { wordWaits };

export type WorkItemStatus = typeof WORK_ITEM_STATUSES[number];
export type WorkItemSource = typeof WORK_ITEM_SOURCES[number];
export type Visibility = 'team' | 'people' | 'private';

export interface WorkItemClaim { holder: string; leaseUntil: number }
export interface Reaction { on: string; emoji: string; off?: true }
/** `gains`: the three lines the card draws, what this teammate would learn, carry on and then do. */
export interface RouteOffer { role: string; why: string; gains?: string[]; answered?: 'made' | 'no' }
export interface Routed { to?: string; ask?: string[]; why: string; at: number; by: 'auto' | 'you'; offer?: RouteOffer }
export interface SaidAt { said: string; at: number }
export interface TeammateFrom { teammate: string; name: string }
/** A thread owner asking one teammate for something on it (shared/thread-asks.mts). */
export interface AskPatch { kind: 'help' | 'review'; owner: string; thread: string; product: string; step?: string; note?: string }
export type Verdict = 'done' | 'yes' | 'changes';
export type MessageEditPatch = { on: string; gone: true; text?: undefined } | { on: string; text: string; gone?: undefined };
/** `place`: where in the file it points, as an in-app note does (shared/artifact-marks.mts). */
export interface LinkComment { name: string; file: string; text: string; place?: NotePlace }
export type ArtifactMarkPatch = NonNullable<ReturnType<typeof cleanMark>>;

// A type rather than an interface so a patch passes where `Record<string, unknown>` is asked for.
export type WorkItemPatch = {
  title?: string;
  label?: string;
  body?: string;
  kind?: string;
  labels?: string[];
  priority?: number;
  parent?: string;
  status?: WorkItemStatus;
  result?: string;
  note?: string;
  answer?: string;
  product?: string;
  runAt?: number;
  snoozedUntil?: number;
  answeredThrough?: number;
  engine?: string;
  model?: string;
  effort?: string;
  start?: 'later' | 'now';
  assignee?: string;
  runner?: string;
  due?: string;
  people?: string[];
  visibility?: Visibility;
  visibleTo?: string[];
  problem?: string;
  progress?: string;
  solution?: string;
  blockedBy?: string[];
  blocks?: string[];
  react?: Reaction;
  inReplyTo?: string;
  edit?: MessageEditPatch;
  from?: TeammateFrom;
  voice?: AgentVoice;
  forAgent?: AgentVoice;
  fromNotes?: string[];
  typed?: string;
  fromPhone?: string;
  fromALink?: true;
  routed?: Routed;
  shippedAt?: number;
  waitEnded?: SaidAt;
  handedOver?: SaidAt;
  linkComment?: LinkComment;
  linkReply?: { file: string; text: string };
  saidOutside?: string;
  chatAt?: number;
  comment?: { text: string; name?: string };
  artifact?: ArtifactMarkPatch;
  putAway?: boolean;
  signIn?: SignInAsk;
  signInAnswer?: SignInAnswer;
  ask?: AskPatch;
  verdict?: Verdict;
  approvedFiles?: string[];
};
export type WorkItemField = keyof WorkItemPatch;
export type PatchInput = { readonly [K in WorkItemField]?: unknown };
type PatchValue = NonNullable<WorkItemPatch[WorkItemField]>;
type PatchEntry = { [K in WorkItemField]-?: [K, NonNullable<WorkItemPatch[K]>] }[WorkItemField];

// Marks on one line, not values the row holds, so the fold never keeps them as fields.
type LineMark = 'react' | 'inReplyTo' | 'edit' | 'from' | 'voice' | 'forAgent' | 'fromNotes' | 'typed' | 'comment' | 'artifact' | 'putAway' | 'linkReply';

export interface FieldWrite {
  ts: number;
  source: WorkItemSource;
  by?: string;
  from?: string;
  teammate?: string;
  voice?: AgentVoice;
  forAgent?: AgentVoice;
}

/** `cut`: the words ran past what the record keeps, so `text` is their start. */
export interface TalkLine { by: string; ts: number; text: string; voice?: AgentVoice; forAgent?: AgentVoice; cut?: true }
export interface TalkThread { by: string; text: string; voice?: AgentVoice; replies: TalkLine[] }
export interface Talk {
  chat: TalkLine[];
  threads: Record<string, TalkThread>;
  settled?: Record<string, number>;
}
export interface WaitingComment { by: string; ts: number; text: string }

export type WorkItem = Omit<WorkItemPatch, LineMark> & {
  id: string;
  status: WorkItemStatus;
  title: string;
  kind: string;
  labels: string[];
  priority: number;
  epoch: number;
  claim: WorkItemClaim | null;
  claimExpired: boolean;
  createdAt: number;
  updatedAt: number;
  createdBy: string | null;
  wrote: Record<string, FieldWrite | undefined>;
  placedAt?: number;
  waitingComments?: WaitingComment[];
  /** Comments on this thread's shared links its owner has not yet dealt with. */
  linkComments?: (LinkComment & { ts: number })[];
  reactions?: Record<string, Record<string, string[]>>;
  edits?: Record<string, MessageEdit>;
  artifacts?: ReturnType<typeof marksOf>;
  talk?: Talk;
};

interface Press { ts: number; off: boolean; who: string; on: string; emoji: string }
interface Said {
  uid: string | null;
  by: string;
  ts: number;
  text: string;
  inReplyTo: string | null;
  body: boolean;
  crossed?: number;
  voice?: AgentVoice;
  forAgent?: AgentVoice;
  cut?: true;
}
interface Close { by: string; ts: number; done: boolean; spoke: boolean }
type ArtifactLine = ArtifactMarkPatch & { by: string | null; ts: number; uid: string | null };

export type FoldingItem = Omit<WorkItem, 'claimExpired'> & {
  claimExpired?: boolean;
  reacts?: Map<string, Press>;
  artifactLines?: ArtifactLine[];
  editLines?: EditLine[];
  said?: Said[];
  closes?: Close[];
  closedFrom?: { at: number; by: string | null };
  snoozedFrom?: { at: number; by: string | null };
};

export interface WorkItemLine {
  id: string;
  ts: number;
  source: WorkItemSource;
  by: string | null;
  uid: string | null;
  epoch: number | null;
  // Unchecked: the fold reads `holder` and `leaseUntil` defensively.
  claim: Record<string, unknown> | null;
  heartbeat: boolean;
  release: boolean;
  patch: WorkItemPatch;
}

export interface PatchLine { id: string; ts: number; source: WorkItemSource; patch: WorkItemPatch; epoch?: number }
export interface ClaimLine {
  id: string;
  ts: number;
  source: 'agent';
  epoch: number;
  claim: WorkItemClaim;
  patch: WorkItemPatch;
  heartbeat?: true;
}
export interface ReleaseLine { id: string; ts: number; source: 'agent'; epoch: number; release: true }

export interface ThreadTurn {
  ts: number;
  source: WorkItemSource;
  /** `comment` is a teammate's words on a shared thread (main/team/thread-share.mts). */
  field: typeof THREAD_FIELDS[number] | 'comment';
  text: string;
  from?: string;
}

export interface WorkItemFilter { status?: string | null; kind?: string | null; product?: string | null; parent?: string | null; labels?: readonly string[] | null }

/* ------------------------------- lifecycle ------------------------------- */
// The only states the claim machinery reasons about. Everything else about what
// a work item is (kind, labels) is free-form text the layer above interprets.
//
// blocked is not a synonym for "hard": it means this item cannot proceed until
// something outside it changes, which is the one distinction a puller has to
// make, since claiming a blocked item wastes a whole session.
export const WORK_ITEM_STATUSES = ['open', 'claimed', 'done', 'blocked'] as const;

// Claimable states. done is terminal; claimed belongs to someone until its lease
// lapses; blocked is skipped by a filter-based pull but can still be claimed by
// id, because a worker sent specifically to unblock something should not be told
// no by its own queue.
const PULLABLE: readonly WorkItemStatus[] = ['open'];

export const WORK_ITEM_SOURCES = ['agent', 'founder', 'system'] as const;

// CLAUDE CODE'S OWN SIX PERMISSION MODES, by its own values. Read off
// `claude --help` on 2.1.241 and off code.claude.com/docs/en/permission-modes,
// 2026-08-23, and every one of them handed to the real CLI to check it starts.
// The renderer, main/settings.mts and main/answer-modes.mts each have their own
// reason to know this list. IT IS NOT A LEDGER FIELD ANY MORE: what one reply is
// allowed to do moved out of this file entirely; the note further down says
// why. This list stays here because it is a plain browser-safe constant and
// everything that needs it already imports this module.
export const CLAUDE_PERMISSION_MODES = [
  'default', 'acceptEdits', 'plan', 'auto', 'dontAsk', 'bypassPermissions',
];

// THE ONE FIELD THAT WAS A GRANT RATHER THAN AN OPINION HAS LEFT THIS FILE.
//
// `answerMode` used to live on the ledger: what one reply is allowed to do on
// the founder's Mac, turned straight into `--permission-mode` on a real process
// by spawnPlan. A guard here stripped it off any line that did not claim to be
// the founder's, which closed the STRUCTURED path, the MCP and the app.
//
// IT COULD NOT CLOSE THE FILE, AND NOTHING WRITTEN HERE EVER COULD. `source` is
// a plain string in a line and nothing checks it. A worker with Bash could
// append one line saying `"source":"founder"` and grant its own next run
// bypassPermissions; the rule and the forgery lived in the same file. Proved on
// a scratch ledger, 2026-08-24.
//
// So the grant left rather than being guarded harder. It is kept in the app's
// own storage now, written by main and by nothing else (main/answer-modes.mts),
// which is the convention Claude Code uses for its standing policy. Everything
// on the ledger today is a claim about the WORK, and a forged line can still
// fake the founder's archive or answer, which is true of any append-only log
// nobody signs, and is filed as a known issue rather than papered over here. What it can no longer do is hand
// anything a permission.
//
// If a future field is a grant rather than an opinion, the answer is the same
// one: it does not go on the ledger.

// Fields a patch may set. An unrecognized key is DROPPED rather than stored: the
// ledger is a contract, not a bag, and a typo'd field that silently becomes
// state is worse than one that visibly does nothing.
// `label` IS THE NAME ON THE ROW, AND IT EXISTS BECAUSE `title` CANNOT BE ONE.
//
// A dictated message becomes an item whose title is its first line, verbatim
// (message-split.ts). Such titles run long, are often cut off mid sentence with
// an ellipsis, and many open with "I", "I've been", "Can you" or "We". Eleven
// of those in a column is eleven rows that look like one row.
//
// The obvious fix, having a session write a better title, does not work and
// never did: `beats` below makes the founder outrank an agent per field, so
// nearly every such title is the founder's and an agent's rewrite of one is
// accepted here and then dropped on the floor, silently. That is the whole
// reason this is a second field rather than a better-behaved writer.
//
// So `title` stays exactly what the user typed and nothing about who owns it
// changes. `label` is the short written name a session puts beside it, and the
// LIST prefers it (`rowTitle`, list-rules.ts). Everything else still reads the
// title, so the user's own words are what they find when they open the row, and
// search matches either name.
export const WORK_ITEM_FIELDS: readonly WorkItemField[] = [
  'title', 'label', 'body', 'kind', 'labels', 'priority', 'parent',
  'status', 'result', 'note', 'answer', 'product', 'runAt', 'snoozedUntil', 'answeredThrough',
  'engine', 'model', 'effort',
  // WHETHER THIS HAS BEEN STARTED AT ALL. 'later' is a thread written down and
  // deliberately not begun: it waits for a person, not for a clock, and
  // `isDue` below is where that becomes true of the whole app. 'now' is how it
  // is started, and a thread without the field at all is an ordinary one that
  // started the moment it was sent.
  'start',
  // THE TEAM FIELDS. All four are about PEOPLE on a shared project, and a
  // private project never sets them, so a row without them reads as before.
  //   assignee  the person who has to act next, or 'agent' once a person has
  //             handed it back to the agents
  //   runner    the person whose Mac runs agents on this row; without one it
  //             is whoever started it (`createdBy`)
  //   due       a calendar day, YYYY-MM-DD, or with a time, YYYY-MM-DDTHH:MM, or 'none' to clear one
  //   people    who is on the conversation
  'assignee', 'runner', 'due', 'people',
  // THE THREAD'S OWN FIELDS (the team version, approved 2026-10-01).
  //   visibility  'team' (the default), 'people' or 'private': whether every
  //               teammate sees this thread's summary on the Team board, only
  //               the people named in `visibleTo`, or nobody but you
  //   visibleTo   the people a 'people' thread reaches, by id. Ignored on the
  //               other two, and a 'people' thread naming nobody reaches
  //               nobody (shared/thread-cards.mts says why it fails closed)
  //   problem, progress, solution
  //               the SUMMARY, one short sentence each (an agent's is held to
  //               SUMMARY_WORDS, shared/thread-cards.mts). The agent keeps it
  //               current and the person can edit it in place, so these are
  //               the fields where the later write wins whoever wrote it
  //               (SHARED_FIELDS below)
  //   blockedBy, blocks
  //               other threads' ids, the summary's Linked part
  'visibility', 'visibleTo', 'problem', 'progress', 'solution', 'blockedBy', 'blocks',
  // A REACTION, AND IT IS THE ONE FIELD ON THIS LIST THAT IS A DELTA RATHER
  // THAN A VALUE: `{ on, emoji }` to put one on, `{ on, emoji, off: true }` to
  // take yours back, where `on` is the uid of the line the message was written
  // as. Every other field here keeps the latest write and drops the rest, which
  // for a reaction would mean your 👀 erasing the one a teammate put on the same
  // message a second earlier. The fold accumulates these per person instead and
  // reads them back as `reactions` (see foldWorkItems); nothing ever reads a
  // bare `react` off an item.
  'react',
  // A REPLY IN A THREAD (w-920461cbe6): the uid of the message line it answers,
  // written on the same line as the reply's own `answer`. Like `react` it is a
  // mark on ONE line rather than a value the row holds, so the fold skips it;
  // the chat reads it per line (renderer/src/thread-history.ts).
  'inReplyTo',
  // AN EDIT OR A DELETION OF ONE MESSAGE: `{ on, text }` or `{ on, gone: true }`,
  // where `on` is the message's line uid. A delta like `react`, read back as
  // `edits` and only from the message's own author (shared/message-edits.mts).
  'edit',
  // A TEAMMATE'S WORDS ON A THREAD: `{ teammate, name }`, on the line of the
  // `answer` the app wrote for it. A mark on one line like `inReplyTo`. The
  // reply is the teammate's, so it starts a turn as yours does, but it is not
  // yours: the line is the app's, and it carries none of your authority.
  'from',
  // AN AGENT'S MESSAGE, ON THE LINE ITS OWNER'S COPY WROTE: `{ id, name, run }`
  // (shared/agent-voice.mts), and SOMEONE'S MESSAGE MEANT FOR AN AI TEAMMATE:
  // `{ id, name }`. Marks on one line, like `from`.
  'voice', 'forAgent',
  // THE NOTES ON A FILE THIS ANSWER HANDS THE AGENT, by note id. A mark on one
  // line: the thread draws the notes themselves, not the instruction made of them.
  'fromNotes',
  // On an answer with `fromNotes`, the words the person typed after the notes:
  // the thread draws these as their reply, the agent gets the whole answer.
  'typed',
  // WHICH COMMAND FROM HER PHONE WROTE THIS LINE (docs/cloud/PHONE-PLAN.md):
  // the command's id, on the line of the reply or the new thread it made. It
  // is how the computer, starting again after stopping half way through a
  // command, knows for certain whether that command already landed, rather
  // than guessing from the words (Codex's third review of step 1, finding 5).
  'fromPhone',
  // A THREAD BROUGHT IN FROM A SHARED LINK (main/bring-shared-file.mts): its
  // first message and title are the link's words, never the person's say-so.
  // Only true is kept, so no line takes it off.
  'fromALink',
  // WHO A THREAD SENT TO AUTO WENT TO, AND WHY, as one line on the thread:
  // `{ to: 'mate:<id>' | 'agent', why, at, by }`, or `{ ask: [two of those], ... }`
  // while it waits for the person to pick (shared/auto-route.mts).
  'routed',
  // WHEN A PERSON SAID THIS THREAD SHIPPED (shippedAtOf, shared/thread-cards.mts).
  // 0 is a person taking it back, which also outranks the app's merge note.
  'shippedAt',
  // WHAT ENDED A WAIT A PERSON SET: `{ said, at }`. It puts the thread back in
  // its owner's Needs you, saying so, until they next act on it (shared/thread-waits.mts).
  'waitEnded',
  // WHERE A THREAD WENT WHEN SOMEONE LEFT THE TEAM: `{ said, at }`, the line
  // each copy writes on what it moved (main/team/departures.mts).
  'handedOver',
  // SOMEONE'S COMMENT ON THE THREAD'S FILE THROUGH ITS PUBLIC LINK:
  // `{ name, file, text }`, beside the note that says it (main/team/link-comments.mts).
  'linkComment',
  // THE OWNER'S ANSWER TO THOSE, POSTED ON THE LINK PAGE: `{ file, text }`. It
  // answers the comments before it and starts no agent.
  'linkReply',
  // WHAT YOU TYPED TO A CHAT BROUGHT IN, WHERE IT STARTED (main/chat-follow.mts),
  // written by the app as yours. Like `linkReply` it starts no agent: the agent
  // it was typed to already has it.
  'saidOutside',
  // HOW FAR THAT CHAT HAS BEEN READ, in its own times: the row's last write is
  // no measure, since the write-up of one answer lands after the next message.
  'chatAt',
  // WORDS A TEAMMATE LEFT ON A SHARED THREAD: `{ text }`, on a line the sync
  // writes from the cloud's own comment (main/team/thread-share.mts). A delta
  // like `react`, read back as `waitingComments` until the owner deals with
  // them. Nothing starts an agent on it, and a pulled line may not carry it.
  'comment',
  // A COMMENT, RESOLVE, APPROVAL OR "SEEN" ON ONE FILE OF THE THREAD
  // (shared/artifact-marks.mts). A delta like `react`, read back as `artifacts`.
  'artifact',
  // E ON A TASK BETWEEN PEOPLE: true puts it out of the writer's own Needs you
  // until someone else writes, false takes that back. Never the task's status,
  // which both people share (`settledBy`); a pulled line may not carry it.
  'putAway',
  // A SIGN-IN LINK A RUNNING AGENT IS WAITING ON, AND THE ANSWER TO IT
  // (shared/sign-in-ask.mjs). Latest wins on both, whoever wrote it.
  'signIn', 'signInAnswer',
  // A TASK THAT ASKS FOR HELP OR A REVIEW ON ONE THREAD, and what its holder
  // said when they handed it back (shared/thread-asks.mts).
  'ask', 'verdict',
  // The files they approved while the ask was on them, by name, on the verdict's line.
  'approvedFiles',
];

// THE SUMMARY IS SHARED BETWEEN THE PERSON AND THE AGENT. Everywhere else the
// founder's word outranks an agent's forever, which here would mean one edit
// of hers freezes the summary the agent is meant to keep up to date. So on
// these fields the later write wins, whoever made it, and the source is still
// recorded so the panel can say who touched it last.
const SHARED_FIELDS = new Set(['problem', 'progress', 'solution', 'blockedBy', 'blocks', 'signIn', 'signInAnswer']);
const MAX_SUMMARY = 1200;

type Fields = { readonly [key: string]: unknown };
type Unchecked = string | number | boolean | null | undefined | unknown[] | Fields;

const ROUTE_TO = /^(agent|mate:[A-Za-z0-9_-]{1,64})$/;
/** The `routed` field as it is kept, or undefined for anything else. */
export function cleanRouted(value: Unchecked): Routed | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const why = typeof value.why === 'string' ? value.why.slice(0, 200) : '';
  const at = Number.isFinite(value.at) ? Math.trunc(value.at as number) : 0;
  const by = value.by === 'you' ? 'you' : 'auto';
  if (Array.isArray(value.ask)) {
    const ask = [...new Set(value.ask.filter((x): x is string => typeof x === 'string' && ROUTE_TO.test(x)))].slice(0, 3);
    return ask.length ? { ask, why, at, by } : undefined;
  }
  if (typeof value.to !== 'string' || !ROUTE_TO.test(value.to)) return undefined;
  const offer = cleanOffer(value.offer as Unchecked);
  return { to: value.to, why, at, by, ...(offer ? { offer } : {}) };
}

function cleanOffer(value: Unchecked): RouteOffer | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const role = typeof value.role === 'string' ? value.role.trim().slice(0, 40) : '';
  if (!role) return undefined;
  const why = typeof value.why === 'string' ? value.why.slice(0, 200) : '';
  const gains = Array.isArray(value.gains) ? value.gains.filter((g: unknown): g is string => typeof g === 'string' && !!g.trim()).slice(0, 3).map((g: string) => g.trim().slice(0, 120)) : [];
  const answered = value.answered === 'made' || value.answered === 'no' ? value.answered : undefined;
  return { role, why, ...(gains.length ? { gains } : {}), ...(answered ? { answered } : {}) };
}

// A person id or a line id: short, plain, never an object a writer slipped in.
const MAX_PERSON_CHARS = 64;
function shortId(value: unknown): string | null {
  return typeof value === 'string' && value && value.length <= MAX_PERSON_CHARS ? value : null;
}
// A day, or a day and a time on the reader's clock: "2026-11-01T10:00".
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T([01]\d|2[0-3]):([0-5]\d))?$/;
function calendarDay(value: unknown): string | undefined {
  if (value === 'none') return 'none';
  const m = typeof value === 'string' ? DAY_RE.exec(value) : null;
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? value as string : undefined;
}

// How long a claim survives without a heartbeat. The MCP server heartbeats on a
// timer while it holds any claim, so this is a liveness signal about the PROCESS
// (session dies, child dies, heartbeats stop) rather than anything the model has
// to remember to do. Generous on purpose: a worker wrongly losing a claim
// mid-task is a worse failure than an abandoned item sitting idle a few minutes.
export const LEASE_MS = 5 * 60 * 1000;

/* --------------------------------- limits -------------------------------- */
// Every budget here is in BYTES, because the only ceiling that actually breaks
// is a byte one: the disk writer refuses a line over MAX_LINE_BYTES outright,
// and a refused write loses a whole report rather than its tail.
const MAX_TITLE = 200;
const MAX_SHORT = 200;
// A busy link waits as one row; its oldest comments still read in the thread.
const MAX_LINK_COMMENTS = 100;
// ONE budget for every long text, because a result is the answer to a body and
// there is no reason an answer may be shorter than the question. It used to be
// a quarter of it, and on 2026-08-11 three of the founder's finished research
// answers reached her reading pane cut mid-sentence for no reason she could
// see. Four fields at this size still leave a line at half the append ceiling.
export const MAX_TEXT_BYTES = 32 * 1024;
const MAX_LABELS = 20;
// How long one emoji may be, in code points. 👩🏽‍🚀 is five; eight leaves room
// for the longest sequence anyone picks and refuses a sentence pasted in.
const MAX_EMOJI = 8;
const MAX_ID_CHARS = 64;
// A single line longer than this is treated as torn or hostile and skipped
// rather than parsed. Matches the ceiling records.mjs already uses.
export const MAX_LINE_BYTES = 256 * 1024;

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function isWorkItemId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

/* --------------------------------- lines --------------------------------- */
// One appended line. Kept as a builder rather than an object literal at each
// call site so the MCP and the app cannot drift on shape, and so validation runs
// once, here, before anything reaches disk.
export function buildLine({ id, patch, source = 'agent', epoch = null, now = Date.now() }: {
  id: string; patch: PatchInput; source?: string; epoch?: number | null; now?: number;
}): PatchLine {
  if (!isWorkItemId(id)) throw new Error(`invalid work item id: ${id}`);
  const src = (WORK_ITEM_SOURCES as readonly string[]).includes(source) ? source as WorkItemSource : 'agent';
  const clean = pickFields(patch);
  if (!clean || !Object.keys(clean).length) throw new Error('patch had no recognized work item fields');
  const line: PatchLine = { id, ts: Number.isFinite(now) ? now : Date.now(), source: src, patch: clean };
  // Only an agent is fenced. A founder line carrying an epoch would be claiming
  // to be a worker, so the epoch is dropped rather than honored.
  if (src === 'agent' && Number.isFinite(epoch)) line.epoch = epoch as number;
  return line;
}

// A claim line is its own shape: it is the thing that MINTS an epoch rather than
// being fenced by one, so it never goes through buildLine.
interface ClaimInput { id: string; epoch: number; holder?: string | null; now?: number; leaseMs?: number }

export function buildClaimLine({ id, epoch, holder, now = Date.now(), leaseMs = LEASE_MS }: ClaimInput): ClaimLine {
  if (!isWorkItemId(id)) throw new Error(`invalid work item id: ${id}`);
  if (!Number.isFinite(epoch) || epoch < 1) throw new Error(`invalid epoch: ${epoch}`);
  const ts = Number.isFinite(now) ? now : Date.now();
  return {
    id, ts, source: 'agent', epoch, claim: {
      holder: String(holder ?? 'unknown').slice(0, MAX_ID_CHARS),
      leaseUntil: ts + (Number.isFinite(leaseMs) ? leaseMs : LEASE_MS),
    },
    patch: { status: 'claimed' },
  };
}

// A heartbeat extends the lease and nothing else. Written by the server on a
// timer, never by a model.
//
// It carries NO patch, and that is the whole point: built from buildClaimLine it
// inherited `status: 'claimed'`, so every tick restated a status the worker may
// have moved on from, and one landed three seconds after the founder archived an
// item and pulled it back out of her archive. The fold ignores a heartbeat's
// patch too, for the lines already written.
export function buildHeartbeatLine({ id, epoch, holder, now = Date.now(), leaseMs = LEASE_MS }: ClaimInput): ClaimLine {
  const line = buildClaimLine({ id, epoch, holder, now, leaseMs });
  line.heartbeat = true;
  line.patch = {};
  return line;
}

// Release: hand the item back without completing it. Fenced like any agent line,
// so a zombie cannot release its successor's claim.
//
// A RELEASE GIVES UP A CLAIM AND SAYS NOTHING ABOUT STATUS. It used to carry
// patch:{status:'open'}, which made a clean shutdown erase a status the worker
// had deliberately set: mark an item blocked, exit tidily, and the goodbye
// handler released the still-held claim and reopened it, so the queue spawned
// another worker onto work that could not proceed (four times on one item). The
// tidier the exit, the worse the outcome, since a worker killed outright kept
// its blocked status. Handing back an UNFINISHED claim still reads open,
// because the fold derives that from the claim being gone rather than from
// anyone writing it down.
export function buildReleaseLine({ id, epoch, now = Date.now() }: { id: string; epoch: number; now?: number }): ReleaseLine {
  if (!isWorkItemId(id)) throw new Error(`invalid work item id: ${id}`);
  return { id, ts: Number.isFinite(now) ? now : Date.now(), source: 'agent', epoch, release: true };
}

/* -------------------------------- reading -------------------------------- */
// One line, defensively read. Anything unparseable returns null so a corrupt
// ledger degrades to an older picture rather than a broken list.
export function normalizeLine(line: unknown): WorkItemLine | null {
  let raw = line as Unchecked;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return null;
    try { raw = JSON.parse(text); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!isWorkItemId(raw.id)) return null;
  const patch = raw.patch;
  if (patch != null && (typeof patch !== 'object' || Array.isArray(patch))) return null;
  const source = (WORK_ITEM_SOURCES as readonly unknown[]).includes(raw.source) ? raw.source as WorkItemSource : 'agent';
  // Validate on READ, not only on write. buildLine cleans what WE append, but
  // the file is the contract and anything can be in it: a line from an older
  // build, a hand edit, a future writer that learned a field we do not know.
  // A garbled field must leave the older value standing rather than become
  // state, so coercion happens here, where every reader passes.
  // Stripped on READ as well as on write, because the file is the contract and
  // anything can be in it: an older build, a hand edit, or a writer that is not
  // us. A grant a non-founder line carries never becomes state.
  const cleanPatch = pickFields(patch) ?? {};
  return {
    id: raw.id,
    ts: Number.isFinite(raw.ts) ? raw.ts as number : 0,
    source,
    // WHO WROTE IT and the line's own id. Stamped where a line reaches the
    // disk on a signed-in Mac (main/store/work-items.mts), absent everywhere
    // else, and a line without them reads exactly as it always did.
    by: shortId(raw.by),
    uid: shortId(raw.uid),
    // A founder line is never fenced, so its epoch is ignored even if present.
    epoch: source === 'agent' && Number.isFinite(raw.epoch) ? raw.epoch as number : null,
    claim: raw.claim && typeof raw.claim === 'object' ? raw.claim as Record<string, unknown> : null,
    heartbeat: raw.heartbeat === true,
    release: raw.release === true,
    patch: cleanPatch,
  };
}

// Keep only recognized fields, coerced. Returns null when nothing survives, so a
// caller can refuse the write instead of appending a line that means nothing.
export function pickFields(patch: unknown): WorkItemPatch | null {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
  const out: Partial<Record<WorkItemField, PatchValue>> = {};
  for (const [field, value] of Object.entries(patch)) {
    if (!(WORK_ITEM_FIELDS as readonly string[]).includes(field)) continue;
    const clean = coerceField(field, value);
    if (clean !== undefined) out[field as WorkItemField] = clean;
  }
  return Object.keys(out).length ? out as WorkItemPatch : null;
}

// Over-long text is CUT WITH A MARK, never silently. Five digest rows sit in
// the founder's ledger because workers appending to a nearly-full note could
// not tell whether the store would keep what they wrote, and correctly refused
// to risk dropping news she had not read; each opened a fresh row instead
// (2026-08-06). A writer that can see it lost 400 characters can summarise and
// try again. One that cannot has to guess, and guessing is what flooded her.
const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).length;

function str(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (byteLength(trimmed) <= max) return trimmed;
  const mark = (n: number) => `\n\n[truncated: ${n} characters dropped by the store]`;
  const fits = (keep: number) => byteLength(trimmed.slice(0, keep) + mark(trimmed.length - keep)) <= max;
  // The longest prefix that still leaves room for the mark describing the cut,
  // since the mark must not itself overflow the field it is describing. Cost
  // rises with every character kept and the count it removes from the mark
  // never adds a byte, so the edge is a clean one and a search finds it exactly.
  let lo = 0;
  let hi = trimmed.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid; else hi = mid - 1;
  }
  // Never end on half of a surrogate pair: the budget is bytes, but the cut is
  // made in code units, and an emoji split down the middle is a broken glyph in
  // her reading pane on top of the loss the mark is already reporting.
  const high = lo > 0 && lo < trimmed.length ? trimmed.charCodeAt(lo - 1) : 0;
  if (high >= 0xd800 && high <= 0xdbff) lo -= 1;
  return trimmed.slice(0, lo) + mark(trimmed.length - lo);
}

// A text field whose empty string MEANS something: nothing chosen. Only a
// string may clear it, so a `null` that reached here without going through
// `answerItem` is still dropped rather than guessed at.
function clearable(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim() ? str(value, max) : '';
}

function coerceField(field: string, value: Unchecked): PatchValue | undefined {
  switch (field) {
    case 'title': return str(value, MAX_TITLE);
    // The written name the list draws. Bounded the same way the title is and no
    // tighter: what a NAME may be (three to seven words, 64 characters) is a
    // rule about how the app writes, and it lives with the writer in
    // main/row-label.mts. This module holds no taxonomy, only storage.
    case 'label': return str(value, MAX_TITLE);
    case 'body': case 'result': case 'note': case 'answer': case 'typed': case 'saidOutside': return str(value, MAX_TEXT_BYTES);
    // kind and product are free strings on purpose: the taxonomy of work is the
    // caller's to invent and change without a migration here.
    //
    // `engine` (WHICH CODING AGENT PICKS THIS UP) and `model` join them for the
    // same stated reason: the list of engines is the layer above's to grow, and
    // this module holds no taxonomy. Nothing here has to validate them because
    // nothing here reads them — `engineFor` in shared/engines.mts falls back to
    // Claude Code for any name it does not know, so an unrecognised value is a
    // working session rather than a row that silently never runs. `effort` (HOW
    // HARD IT THINKS) is the same kind of word: the five the CLI takes live in
    // shared/effort-levels.mts, and the spawn gates on them, so a value this
    // module does not recognise is a run at Claude Code's own choice rather
    // than a row that never runs.
    case 'kind': case 'product': case 'parent': return str(value, MAX_SHORT);
    // THESE TWO ARE CLEARED BY WRITING '' AND SO '' IS A REAL VALUE, exactly
    // as runAt's 0 and start's 'now' are, and for the same reason: a field that
    // coerces to undefined is dropped by the fold, so without a falsy value
    // that survives, a model could be chosen and never unchosen.
    //
    // They used to sit on the line above, which cost us the most common crash
    // of launch week. The reply box's drawer hands a pick back as null for
    // "nothing chosen" and sends `{ model, effort }` whenever it was touched at
    // all; `answerItem` turns null into '' because `modelForEngine` reads the
    // empty string as nothing chosen. `str()` then dropped it, `pickFields`
    // answered null, and `buildLine` threw — before the answer was written,
    // because the model is written first on purpose. So opening the drawer,
    // picking a model and pressing send lost the message, with nothing on
    // screen to say so. Five of the 14 crashes since the Oct 6 launch, on two
    // installs (PostHog, 2026-10-08).
    //
    // `engine` JOINED THEM WHEN A REPLY COULD FIRST CARRY ONE (w-c9da359466).
    // It is written beside the model by the same call, so clearing it back to
    // the workspace default would have thrown in exactly the place described
    // above, before the answer was written, losing the message.
    case 'model': case 'effort': case 'engine': return clearable(value, MAX_SHORT);
    case 'status': return (WORK_ITEM_STATUSES as readonly unknown[]).includes(value) ? value as WorkItemStatus : undefined;
    case 'priority': return Number.isFinite(value) ? Math.trunc(value as number) : undefined;
    // When this item may next be acted on, in epoch ms. 0 means unscheduled,
    // and it is a REAL value rather than a missing one on purpose: a field
    // that coerces to undefined is dropped by the fold, so without a falsy
    // sentinel a schedule could be set and never cleared.
    case 'runAt': return Number.isFinite(value) ? Math.trunc(value as number) : undefined;
    // An inbox reminder, independent of when work may start. 0 brings it back.
    case 'snoozedUntil': return Number.isFinite(value) ? Math.max(0, Math.trunc(value as number)) : undefined;
    // 'later' or 'now', and 'now' is the falsy sentinel for the same reason
    // runAt keeps 0: a field that coerces to undefined is dropped by the fold,
    // so without a real value for "started" nothing could ever clear it.
    case 'start': return value === 'later' || value === 'now' ? value : undefined;
    // WHICH ANSWER A SESSION HAS ALREADY ACTED ON, as that answer's own ts.
    //
    // An answer had two states and the ledger recorded one. A worker finishes
    // acting on the founder's words and leaves the row where it found it, open
    // and still carrying them, because the thread is alive and closing it is
    // the wrong move. Nothing on disk said the words had been DEALT WITH, so a
    // finished thread and a worker that died mid-sentence were the same item,
    // and every reader guessed: the app kept them out of her inbox, printed them
    // red as "stopped", and respawned workers on them forever (one row took 23
    // sessions on the same two-day-old word, every one a successful no-op).
    //
    // A ts rather than a flag, so her NEXT answer outdates it by carrying a
    // later one, with nothing to clear and nobody who has to remember to.
    case 'chatAt': case 'answeredThrough': return Number.isFinite(value) ? Math.trunc(value as number) : undefined;
    // An empty list is a real value: it is how the last label, `ship` above
    // all, comes off.
    case 'labels': {
      if (!Array.isArray(value)) return undefined;
      return (value.map((l) => str(l, MAX_SHORT)).filter(Boolean) as string[]).slice(0, MAX_LABELS);
    }
    case 'assignee': case 'runner': return shortId(value) ?? undefined;
    case 'due': return calendarDay(value);
    case 'people': {
      if (!Array.isArray(value)) return undefined;
      const people = [...new Set(value.map(shortId).filter(Boolean) as string[])].slice(0, MAX_LABELS);
      return people.length ? people : undefined;
    }
    // WHICH MESSAGE AND WHICH EMOJI. `on` is a line uid, bounded like any other
    // id; the emoji is counted in CHARACTERS rather than bytes, because a flag
    // or a person with a skin tone is several code points joined and cutting one
    // mid-sequence stores a glyph nobody chose.
    case 'react': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const on = shortId(value.on);
      const emoji = typeof value.emoji === 'string' ? [...value.emoji.trim()].slice(0, MAX_EMOJI).join('') : '';
      if (!on || !emoji) return undefined;
      return value.off === true ? { on, emoji, off: true } : { on, emoji };
    }
    case 'inReplyTo': return shortId(value) ?? undefined;
    case 'comment': {
      const text = value && typeof value === 'object' ? str((value as Fields).text, MAX_TEXT_BYTES) : undefined;
      const name = text ? str((value as Fields).name, MAX_SHORT) : undefined;
      return text ? { text, ...(name ? { name } : {}) } : undefined;
    }
    case 'artifact': return cleanMark(value);
    case 'from': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const teammate = shortId(value.teammate);
      const name = str(value.name, MAX_SHORT);
      return teammate && name ? { teammate, name } : undefined;
    }
    case 'voice': case 'forAgent': return cleanVoice(value) ?? undefined;
    case 'fromNotes': {
      const ids = Array.isArray(value) ? (value.map(shortId).filter(Boolean) as string[]).slice(0, MAX_LABELS) : [];
      return ids.length ? ids : undefined;
    }
    case 'edit': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const on = shortId(value.on);
      if (!on) return undefined;
      if (value.gone === true) return { on, gone: true };
      const text = str(value.text, MAX_TEXT_BYTES);
      return text ? { on, text } : undefined;
    }
    case 'fromPhone': return typeof value === 'string' && /^[0-9a-f-]{8,64}$/i.test(value) ? value : undefined;
    case 'fromALink': return value === true ? true : undefined;
    case 'visibility': return value === 'private' || value === 'team' || value === 'people' ? value : undefined;
    // An empty list is a real value: it is how the last chosen person comes
    // off a thread, and the thread then reaches nobody until she names one.
    case 'visibleTo': {
      if (!Array.isArray(value)) return undefined;
      return [...new Set(value.map(shortId).filter(Boolean) as string[])].slice(0, MAX_LABELS);
    }
    // An empty string is a real value here: it is how a person clears a line
    // of the summary, and a field that coerces to undefined cannot be cleared.
    case 'problem': case 'progress': case 'solution':
      return typeof value === 'string' ? value.trim().slice(0, MAX_SUMMARY) : undefined;
    case 'blockedBy': case 'blocks': {
      if (!Array.isArray(value)) return undefined;
      return [...new Set(value.map(shortId).filter(Boolean) as string[])].slice(0, MAX_LABELS);
    }
    case 'routed': return cleanRouted(value);
    case 'signIn': return cleanSignIn(value);
    case 'signInAnswer': return cleanSignInAnswer(value);
    case 'putAway': return typeof value === 'boolean' ? value : undefined;
    case 'ask': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const kind = value.kind === 'help' || value.kind === 'review' ? value.kind : null;
      const owner = shortId(value.owner);
      const thread = shortId(value.thread);
      const product = str(value.product, MAX_SHORT);
      const step = str(value.step, MAX_SUMMARY);
      const note = str(value.note, MAX_SUMMARY);
      return kind && owner && thread && product ? { kind, owner, thread, product, ...(step ? { step } : {}), ...(note ? { note } : {}) } : undefined;
    }
    case 'verdict': return value === 'done' || value === 'yes' || value === 'changes' ? value : undefined;
    case 'approvedFiles': {
      if (!Array.isArray(value)) return undefined;
      return [...new Set(value.map((v) => str(v, MAX_SHORT)).filter(Boolean) as string[])].slice(0, MAX_LABELS);
    }
    case 'shippedAt': return Number.isFinite(value) && (value as number) >= 0 ? Math.trunc(value as number) : undefined;
    case 'linkComment': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const name = str(value.name, MAX_SHORT);
      const file = str(value.file, MAX_SHORT);
      const text = str(value.text, MAX_TEXT_BYTES);
      const place = cleanPlace(value.place as RawPlace | null | undefined);
      return name && file && text ? { name, file, text, ...(place ? { place } : {}) } : undefined;
    }
    case 'linkReply': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
      const file = str(value.file, MAX_SHORT);
      const text = str(value.text, MAX_TEXT_BYTES);
      return file && text ? { file, text } : undefined;
    }
    case 'waitEnded': case 'handedOver': {
      if (!value || typeof value !== 'object' || !Number.isFinite((value as Fields).at)) return undefined;
      const said = str((value as Fields).said, MAX_SUMMARY);
      return said ? { said, at: Math.trunc((value as Fields).at as number) } : undefined;
    }
    default: return undefined;
  }
}

/* --------------------------------- folding ------------------------------- */
// Fold every line into the current picture: a Map of id to work item.
//
// Each item carries `wrote`: per field, WHO set the value that survived and
// WHEN. It is the fold's own bookkeeping (it is how founder-outranks-agent is
// enforced) and it used to be deleted on the way out, on the grounds that no
// reader needed it. Two readers did, and both failures were silent:
//
//   WHO   An agent's `done` and the founder's archive are the same word for
//         opposite events. Her own ask, ended by an agent, is an answer she has
//         not received; ended by her, it is filed. the app's inbox could not tell
//         them apart, so every answer to a question the founder asked went
//         straight to the archive, and it reasonably looked as though the work
//         never happened, so the same question got asked again and again.
//   WHEN  Two identical nudges are two asks. A delivery keyed on the words
//         alone treats the second as already handled and swallows it.
//
// Order of business per line, and the order matters:
//   1. skip anything unparseable
//   2. skip an agent line fenced out by a newer epoch (the zombie writer)
//   3. apply the claim, if this line carries one
//   4. apply the patch field by field, founder outranking agent
// THE CHIPS UNDER A MESSAGE, out of the presses the ledger holds. Message by
// message, emoji by emoji, the people still on it — oldest press first, so the
// chips do not reorder themselves under somebody's pointer as a teammate's
// lines arrive. Returns null when every press has been taken back, which is
// what leaves a row with no `reactions` at all.
function rollUpReactions(presses: Map<string, Press>): Record<string, Record<string, string[]>> | null {
  const live = [...presses.values()].filter((p) => !p.off).sort((a, b) => a.ts - b.ts);
  if (!live.length) return null;
  const out: Record<string, Record<string, string[]>> = {};
  for (const press of live) {
    const message = out[press.on] ?? (out[press.on] = {});
    (message[press.emoji] ?? (message[press.emoji] = [])).push(press.who);
  }
  return out;
}

// Lease expiry is computed at READ time, never written. A held claim whose
// lease has lapsed reads as open again, which is what makes an abandoned item
// recoverable without anyone having to notice it was abandoned.
//
// The same derivation covers a released claim, and that is the point: only an
// item still sitting at `claimed` with nobody holding it goes back to open.
// Any status a worker or the founder actually chose (done, blocked, or one we
// have not invented yet) is theirs, and nothing about giving a claim back
// overwrites it.
export function finishItem(raw: FoldingItem, now = Date.now()): WorkItem {
  // A copy, one level deep, so the raw item can be folded on and a finished
  // one handed out is never changed under its holder.
  const item = {} as FoldingItem;
  for (const [k, v] of Object.entries(raw)) {
    (item as Record<string, unknown>)[k] = Array.isArray(v) ? [...v]
      : v instanceof Map ? new Map(v)
        : v instanceof Set ? new Set(v)
          : v && Object.getPrototypeOf(v) === Object.prototype ? { ...(v as object) } : v;
  }
  item.claimExpired = !!(item.claim && item.claim.leaseUntil < now);
  if (item.status === 'claimed' && (!item.claim || item.claimExpired)) item.status = 'open';
  if (item.reacts) {
    const chips = rollUpReactions(item.reacts);
    delete item.reacts;
    if (chips) item.reactions = chips;
  }
  if (item.artifactLines) {
    item.artifacts = marksOf(item.artifactLines);
    delete item.artifactLines;
  }
  delete item.closedFrom;
  delete item.snoozedFrom;
  const closes = item.closes;
  delete item.closes;
  const editLines = item.editLines;
  delete item.editLines;
  const edits = editLines ? resolveEdits(item.said ?? [], editLines) : null;
  if (edits?.size) item.edits = Object.fromEntries(edits);
  if (item.said) {
    const said = edits?.size ? item.said.flatMap((s) => {
      const e = s.uid ? edits.get(s.uid) : null;
      if (!e) return [s];
      if (e.gone) return [];
      const { text, cut } = talkText(e.text!);
      return [{ ...s, text, cut }];
    }) : item.said;
    delete item.said;
    if (Array.isArray(item.people) && item.people.length) {
      item.talk = talkOf(said);
      const settled = settledBy(closes ?? [], said);
      if (settled) item.talk.settled = settled;
      reopenIfWrittenPastTheClose(item, said);
    }
  }
  return item as WorkItem;
}

// The owner replied, closed it or put it off. Read in ledger order, not by
// clock, because a comment's time is the cloud's and a reply's is this Mac's.
function dealsWithComments({ source, patch }: WorkItemLine): boolean {
  if (source !== 'founder' || !patch) return false;
  return (typeof patch.answer === 'string' && !!patch.answer.trim() && patch.answer !== WITHDRAWN)
    || patch.status === 'done' || patch.start === 'later'
    || Number(patch.runAt) > 0 || Number(patch.snoozedUntil) > 0;
}

/** A line that writes the row's short name, or who has seen what, and nothing else (see the fold's foot). */
function isNotNews(line: WorkItemLine): boolean {
  if (line.claim || line.release || line.heartbeat) return false;
  const fields = Object.keys(line.patch ?? {});
  if (fields.length !== 1) return false;
  return fields[0] === 'label' || fields[0] === 'putAway' || (fields[0] === 'artifact' && isBookkeepingMark(line.patch.artifact));
}

/** Lines folded onto `items` in place, unfinished: `finishItem` makes each one readable. */
export function foldRawInto(items: Map<string, FoldingItem>, lines: unknown, touched: Set<string> | null = null): void {
  for (const raw of Array.isArray(lines) ? lines : []) {
    const line = normalizeLine(raw);
    if (!line) continue;
    touched?.add(line.id);

    let item = items.get(line.id);
    if (!item) {
      item = {
        id: line.id, status: 'open', title: '', kind: '', labels: [],
        priority: 0, epoch: 0, claim: null, createdAt: line.ts, updatedAt: line.ts,
        createdBy: line.by, wrote: {},
      };
      items.set(line.id, item);
    }
    // Who started the row is whoever wrote its EARLIEST line, not the first
    // line this Mac happened to receive: a teammate's lines arrive late.
    if (line.ts < item.createdAt || (line.ts === item.createdAt && !item.createdBy)) {
      if (line.by) item.createdBy = line.by;
    }

    // Fencing. An agent line written under a superseded epoch is the whole
    // reason this field exists: it is a live worker whose lease lapsed, and
    // everything it has to say about this item is now someone else's business.
    if (line.source === 'agent' && line.epoch != null && line.epoch < item.epoch) continue;

    if (line.claim) {
      // A claim at or above the current epoch takes the item. A heartbeat only
      // extends a lease it still legitimately holds.
      const renewsHeldClaim = !line.heartbeat || (item.claim
        && line.epoch === item.epoch && line.claim.holder === item.claim.holder);
      // A claim line without an epoch (not written by buildClaimLine) compares as 0 and sets it null.
      if ((line.epoch as number) >= item.epoch && renewsHeldClaim) {
        item.epoch = line.epoch as number;
        item.claim = {
          holder: String(line.claim.holder ?? ''),
          leaseUntil: Number.isFinite(line.claim.leaseUntil) ? line.claim.leaseUntil as number : line.ts,
        };
      }
    }

    if (line.release && line.epoch != null && line.epoch >= item.epoch) item.claim = null;

    // A HEARTBEAT EXTENDS A LEASE AND NOTHING ELSE, which is what its own
    // comment always said. It is built from buildClaimLine, so it carried that
    // line's `patch: { status: 'claimed' }`, and a timer tick has therefore
    // been quietly rewriting status: over an item a live worker had just set to
    // 'blocked', and, three seconds after the founder archived one, over that.
    // Enforced on READ as well as at the write, because the lines that did it
    // are already in her ledger and will be there forever.
    const patch: WorkItemPatch = line.heartbeat ? {} : line.patch;

    // WHO SAID WHAT, AND WHERE, for a conversation between people
    // (w-920461cbe6). Every person's message, kept in a list of its own because
    // the fold below keeps only the newest answer, and a busy chat needs to know
    // who spoke last in the chat itself and in each thread. Only a person's own
    // words count (a line with a writer), and only rows with people on them keep
    // the result (see the end of the fold).
    const words = patch.fromNotes ? (typeof patch.typed === 'string' ? patch.typed : null)
      : typeof patch.answer === 'string' && patch.answer !== WITHDRAWN ? patch.answer
        : typeof patch.body === 'string' ? patch.body : null;
    // A teammate's reply, written by the app on this Mac and so stamped with
    // this person's `by`, is not something this person said.
    const told = line.source === 'system' && patch.from && typeof patch.answer === 'string' ? patch.from : null;
    if (line.by && words && words.trim() && !told) {
      const close = item.status === 'done' ? item.wrote.status : null;
      const crossed = close?.by && close.by !== line.by && line.ts < close.ts && !item.said?.some((s) => s.uid && s.uid === line.uid);
      (item.said ??= []).push({ uid: line.uid ?? null, by: line.by, ts: line.ts, ...talkText(words), inReplyTo: patch.inReplyTo ?? null, body: typeof patch.answer !== 'string', ...(crossed ? { crossed: close.ts } : {}), ...(patch.voice ? { voice: patch.voice } : {}), ...(patch.forAgent ? { forAgent: patch.forAgent } : {}) });
    }
    // Who closed the chat and when, so `whatWaits` can tell a reopen by your own
    // message (still settled) from an undo of the close (not).
    if (line.by && typeof patch.status === 'string') {
      (item.closes ??= []).push({ by: line.by, ts: line.ts, done: patch.status === 'done', spoke: !!(words && words.trim()) });
    }
    if (line.by && typeof patch.putAway === 'boolean') (item.closes ??= []).push({ by: line.by, ts: line.ts, done: patch.putAway, spoke: false });

    for (const [field, value] of Object.entries(patch) as PatchEntry[]) {
      // A REACTION IS ACCUMULATED, NOT HELD. Every other field below keeps one
      // value and the newest writer owns it; a reaction belongs to the person
      // who pressed it, so two people on one message have to survive each other.
      // The key is the message, the emoji and the person, and within that one
      // key the newest press wins — by its own timestamp, because a page pulled
      // from the cloud is not promised in the order anybody pressed anything.
      if (field === 'react') {
        if (!item.reacts) item.reacts = new Map();
        const who = line.by || 'you';
        const key = `${value.on}\u0000${value.emoji}\u0000${who}`;
        const was = item.reacts.get(key);
        if (!was || line.ts >= was.ts) {
          item.reacts.set(key, { ts: line.ts, off: value.off === true, who, on: value.on, emoji: value.emoji });
        }
        continue;
      }
      // WHICH MESSAGE A REPLY ANSWERS belongs to that reply's line alone. Held
      // as a value, the row would carry the newest reply's parent forever.
      if (field === 'inReplyTo' || field === 'from' || field === 'voice' || field === 'forAgent' || field === 'fromNotes' || field === 'typed' || field === 'putAway' || field === 'linkReply') continue;
      if (field === 'comment') {
        if (line.by && teammateComment(line)) (item.waitingComments ??= []).push({ by: line.by, ts: line.ts, text: value.text });
        continue;
      }
      if (field === 'linkComment') {
        const kept = (item.linkComments ??= []);
        kept.push({ ...value, ts: line.ts });
        if (kept.length > MAX_LINK_COMMENTS) kept.splice(0, kept.length - MAX_LINK_COMMENTS);
        continue;
      }
      if (field === 'artifact') {
        (item.artifactLines ??= []).push({ ...value, by: line.by ?? null, ts: line.ts, uid: line.uid ?? null });
        continue;
      }
      if (field === 'edit') {
        (item.editLines ??= []).push({ on: value.on, by: line.by ?? null, ts: line.ts, ...(value.gone ? { gone: true } : { text: value.text }) });
        continue;
      }
      const held = item.wrote[field];
      // There used to be an exception here, for machinery spending a one-off
      // permission mode over the founder's own grant. That field is not on the
      // ledger any more (see the note beside WORK_ITEM_FIELDS), so
      // the plain rule is the only rule: a weaker writer never overwrites a
      // stronger one's value.
      // The newest reply is the one a turn answers, whoever wrote it, so a
      // teammate's later reply moves past one of yours. Yours still always
      // moves past a teammate's.
      const toldNow = told && field === 'answer';
      if (held && !(toldNow && line.ts >= held.ts) && !beats(line, held, field)) continue;
      (item as Record<string, unknown>)[field] = value;
      item.wrote[field] = { ts: line.ts, source: authorityOf(line, field, value) };
      if (line.by) item.wrote[field].by = line.by;
      if (toldNow) Object.assign(item.wrote[field], { from: told.name, teammate: told.teammate });
      // On the field the words are held in, so a row can say who wrote its newest.
      if ((field === 'answer' || field === 'body') && line.by) {
        if (patch.voice) item.wrote[field].voice = patch.voice;
        if (patch.forAgent) item.wrote[field].forAgent = patch.forAgent;
      }
    }

    // THE APP WRITING A ROW'S NAME IS NOT NEWS ABOUT THE ROW. Lists break ties
    // on `updatedAt`, so every unnamed thread the namer reached climbed to the
    // top reading "updated just now". Read here rather than at the write, as
    // the heartbeat rule above is, because the lines that did it are in the
    // ledger already. Only the name ALONE: a line that carries it with anything
    // else carries that too.
    //
    // NOR, FOR WHERE A ROW SITS, IS A CLOSE TAKEN STRAIGHT BACK. A bare reopen
    // by whoever closed it, with no news between, sets `placedAt` to where the
    // close found the row, and the lists sort on it. `updatedAt` still only
    // moves forward: team sync and the caches read it as "something changed".
    // Later taken straight back is the same: a bare `snoozedUntil` of 0.
    const bare = line.source === 'founder' && Object.keys(patch).length === 1;
    const bareStatus = bare ? patch.status : undefined;
    const bareLater = bare && 'snoozedUntil' in patch ? Number(patch.snoozedUntil) || 0 : undefined;
    if (bareStatus === 'open' && item.closedFrom && item.closedFrom.by === line.by) {
      item.placedAt = item.closedFrom.at;
      delete item.closedFrom;
    } else if (bareLater === 0 && item.snoozedFrom && item.snoozedFrom.by === line.by) {
      item.placedAt = item.snoozedFrom.at;
      delete item.snoozedFrom;
    } else if (!isNotNews(line)) {
      if (bareStatus === 'done') item.closedFrom ??= { at: item.placedAt ?? item.updatedAt, by: line.by };
      else delete item.closedFrom;
      if (bareLater !== undefined && bareLater > 0 && !item.snoozedFrom) item.snoozedFrom = { at: item.placedAt ?? item.updatedAt, by: line.by };
      else delete item.snoozedFrom;
      delete item.placedAt;
    }
    if (!isNotNews(line)) item.updatedAt = Math.max(item.updatedAt, line.ts);
    if (item.waitingComments && dealsWithComments(line)) delete item.waitingComments;
    if (item.linkComments && (dealsWithComments(line) || (line.source === 'founder' && line.patch?.linkReply))) delete item.linkComments;
    if (line.ts < item.createdAt) item.createdAt = line.ts;
  }

}

export function foldWorkItems(lines: unknown, now = Date.now()): Map<string, WorkItem> {
  const raw = new Map<string, FoldingItem>();
  foldRawInto(raw, lines);
  const items = new Map<string, WorkItem>();
  for (const [id, item] of raw) items.set(id, finishItem(item, now));
  return items;
}

// A reply taken back reads as this, and is nobody's news.
const WITHDRAWN = '(withdrawn)';
// How much of a message the record keeps: enough for a row's one line.
export const TALK_TEXT = 280;
const talkText = (words: string): { text: string; cut?: true } => {
  const all = words.trim();
  return all.length > TALK_TEXT ? { text: all.slice(0, TALK_TEXT), cut: true } : { text: all };
};
// How many of the newest messages the record keeps, in the chat and in each
// thread. The counts it answers stop at your own newest word, which in a chat
// you are part of is never this far back.
const TALK_KEEP = 100;

/**
 * THE CHAT AND ITS THREADS, AS WHO SPOKE WHERE (w-920461cbe6): `chat` is the
 * main conversation, oldest first, and `threads` the replies under each message
 * they answer, with who wrote that message and its words. Pure bookkeeping for
 * `whatWaits` (shared/team-rules.mts) and the row's one line; the messages
 * themselves are read off the ledger by the thread view, as before.
 */
/**
 * For each person, the moment they last marked the chat done, or nothing if
 * they reopened it since without saying anything (an undo). A reopen that
 * carries their words keeps the moment: speaking is not taking the close back.
 * So does one that follows their words since the close, because sending
 * writes the message and the reopen as two lines (`answerItem`, main/store.mts).
 */
function settledBy(closes: Close[], said: Said[] = []): Record<string, number> | null {
  const at: Record<string, number> = {};
  const spokeSince = (by: string, from: number, to: number) => said.some((s) => s.by === by && !s.body && s.ts > from && s.ts <= to);
  for (const c of [...closes].sort((a, b) => a.ts - b.ts)) {
    if (c.done) at[c.by] = c.ts;
    else if (!c.spoke && !spokeSince(c.by, at[c.by], c.ts)) delete at[c.by];
  }
  return Object.keys(at).length ? at : null;
}

/** The mark on a task given to a person (shared/team-rules.mts). */
export const GIVEN_TASK = 'given-task';
/** The mark on a thread about one piece of work, started with a subject in a message record. */
export const WORK_THREAD = 'work-thread';

/** A task closed by whoever gave it: taken back. Like a hand-back, words on it after are a message, not the task again. */
export function takenBack(item: { status?: string; labels?: readonly string[]; assignee?: string | null; wrote?: Record<string, { by?: string } | undefined> }): boolean {
  const by = item.status === 'done' ? item.wrote?.status?.by : null;
  return !!by && !!item.assignee && by !== item.assignee && (item.labels ?? []).includes(GIVEN_TASK);
}

// A reply reopens a closed chat only if its sender's Mac saw the close, since
// that is what writes the reopen. One that did not (stamped after the close, or
// before it but reaching this Mac after) reopens it here, or it is on no list.
function reopenIfWrittenPastTheClose(item: FoldingItem, said: Said[]): void {
  const close = item.status === 'done' ? item.wrote.status : null;
  if (!close?.by) return;
  // An ask handed back (shared/thread-asks.mts) stays handed back: a thank-you after it is a message, not more work.
  if (item.ask && item.verdict) return;
  if (takenBack(item)) return;
  const others = said.filter((s) => s.by !== close.by && !s.body);
  const crossed = others.filter((s) => s.crossed === close.ts);
  if (!crossed.length && !others.some((s) => s.ts > close.ts)) return;
  item.status = 'open';
  if (crossed.length && item.talk!.settled?.[close.by]) item.talk!.settled[close.by] = Math.min(...crossed.map((s) => s.ts)) - 1;
}

function talkOf(said: Said[]): Talk {
  const lines = [...said].sort((a, b) => a.ts - b.ts);
  const chat: TalkLine[] = [];
  const threads: Record<string, TalkThread> = {};
  const parents = new Map<string, TalkLine>();
  const bodies = new Set<string>();
  for (const s of lines) {
    // A rename that sends the same opening words again is not a new message.
    if (s.body) { if (bodies.has(s.text)) continue; bodies.add(s.text); }
    const said1: TalkLine = { by: s.by, ts: s.ts, text: s.text, ...(s.voice ? { voice: s.voice } : {}), ...(s.forAgent ? { forAgent: s.forAgent } : {}), ...(s.cut ? { cut: true } : {}) };
    const parent = s.inReplyTo ? parents.get(s.inReplyTo) : null;
    if (parent) {
      (threads[s.inReplyTo!] ??= { by: parent.by, text: parent.text, replies: [], ...(parent.voice ? { voice: parent.voice } : {}) }).replies.push(said1);
      continue;
    }
    // A reply to a message this chat does not hold is drawn in the chat, so it
    // counts there too.
    chat.push(said1);
    if (s.uid) parents.set(s.uid, said1);
  }
  for (const t of Object.values(threads)) t.replies = t.replies.slice(-TALK_KEEP);
  return { chat: chat.slice(-TALK_KEEP), threads };
}

/* -------------------------------- the thread ----------------------------- */
// EVERY TURN OF ONE ROW, OLDEST FIRST. The fold answers "what does this item
// say now"; this answers "what has been said here", which is a different
// question and nothing could ask it before.
//
// There was a real hole here. Every reply the user wrote spawned a fresh session
// holding one field, `answer`, with no sight of their earlier answers on the same
// row and no sight of the work it was replying about. One session built
// thirty-nine images off a bare line asking for more options, because cold that
// is what the line says. The whole exchange was on disk the entire time: the
// ledger is append-only, so every superseded answer, result, note and rewritten
// body is still a line in it. Only the fold was throwing them away.
//
// FOUR FIELDS ARE THE CONVERSATION and the rest are bookkeeping. Her answers,
// the results sessions wrote back, the checkpoints they left her, and the body
// each round rewrote to ask the next question. status, labels, priority and
// claims are how the row moves, not anything anyone said.
const THREAD_FIELDS = ['body', 'note', 'result', 'answer'] as const;

/** A teammate's words on a shared thread, as the sync writes them (main/team/thread-share.mts), or null. */
function teammateComment(line: WorkItemLine): { text: string; name: string } | null {
  const c = line?.patch?.comment;
  if (!line.by || !String(line.uid ?? '').startsWith('comment-') || typeof c?.text !== 'string' || !c.text.trim() || isContinuedNote(c.text)) return null;
  return { text: c.text, name: typeof c.name === 'string' ? c.name.trim() : '' };
}

export function threadOf(lines: unknown, id: string): ThreadTurn[] {
  const turns: ThreadTurn[] = [];
  for (const raw of Array.isArray(lines) ? lines : []) {
    const line = normalizeLine(raw);
    if (!line || line.id !== id) continue;
    // A heartbeat carries a patch it never meant (see the fold), so it would
    // otherwise put a stale body into the transcript every five minutes.
    if (line.heartbeat) continue;
    for (const field of THREAD_FIELDS) {
      const text = line.patch?.[field];
      if (typeof text !== 'string' || !text.trim()) continue;
      const from = field === 'answer' && line.source === 'system' ? line.patch.from?.name : null;
      turns.push({ ts: line.ts, source: authorityOf(line, field, text), field, text, ...(from ? { from } : {}) });
    }
    const said = teammateComment(line);
    if (said) turns.push({ ts: line.ts, source: 'system', field: 'comment', text: said.text, from: said.name || 'A teammate' });
  }
  // Stable by time. Within one millisecond THREAD_FIELDS order decides, so an
  // append that sets a body and a result reads body-then-result rather than in
  // whatever order Object.entries happened to hand them over.
  turns.sort((a, b) => a.ts - b.ts);
  // THE SAME TEXT TWICE IS ONE THING SAID ONCE. A patch that rewrites a title
  // and re-sends an unchanged body is the ordinary case, and the second copy is
  // not a turn: it is the store's shape leaking into what reads as a transcript.
  const out: ThreadTurn[] = [];
  const seen = new Set<string>();
  for (const turn of turns) {
    const key = `${turn.field}:${turn.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(turn);
  }
  return out;
}

// How much authority a write actually claims over the field it sets.
//
// The founder's word wins per field, and for a status that has to mean her
// terminal word: an item she archived is archived, whatever a worker still
// running on it writes next. But 'open' from her is not a verdict, it is a
// HANDBACK, and holding the field with it would freeze the very machinery
// she just handed it to: the claim, the blocked, the done that follow could
// never land. So a handback claims no authority, and the item moves again
// as it should.
function authorityOf(line: WorkItemLine, field: string, value: unknown): WorkItemSource {
  if (line.source === 'founder' && field === 'status' && value === 'open') return 'system';
  // Her clearing a moment is not a moment she set, so the agent may book one again.
  if (line.source === 'founder' && field === 'runAt' && !value) return 'system';
  return line.source;
}

// Does the incoming line outrank the one already holding this field? The founder
// wins over any agent regardless of time; between equals, later wins.
function beats(incoming: WorkItemLine, held: FieldWrite, field: string): boolean {
  if (SHARED_FIELDS.has(field)) return incoming.ts >= held.ts;
  if (held.source === 'founder' && incoming.source !== 'founder') return false;
  if (incoming.source === 'founder' && held.source !== 'founder') return true;
  return incoming.ts >= held.ts;
}

/* --------------------------------- queries ------------------------------- */
// Can this item be pulled right now by a worker that holds nothing?
// Whether an item's scheduled moment has arrived. A `runAt` in the future means
// nothing happens with this item yet: it is not claimable, it does not spawn,
// and it is not in the founder's inbox.
//
// A MISSED MOMENT NEEDS NO CATCH-UP. Nothing fires, so nothing can be missed:
// once the moment passes this is true forever, and the first read after the
// machine wakes is as good as the one that would have happened at 6am. That is
// the whole reason this is a predicate over the clock rather than a timer, and
// it is what makes a schedule survive an app restart, a reboot, and a store
// restored onto another machine (the founder's requirement, 2026-08-06).
// AND A THREAD IN LATER WAITS FOR A PERSON RATHER THAN A CLOCK (w-afb66e6661).
// "Add it to Later" on the card writes `start: 'later'`, which means exactly
// what a future moment means and never arrives on its own: not claimable, no
// session, not in the inbox. Pressing start on the thread writes 'now'.
type Schedulable = AnsweredItem & { start?: string; runAt?: number };

export function isDue(item: Schedulable | null | undefined, now = Date.now()): boolean {
  if (item?.start === 'later') return false;
  return !item?.runAt || item.runAt <= now || wordWaits(item);
}

/** Written down and deliberately not begun. */
export function notStarted(item: { start?: string } | null | undefined): boolean {
  return item?.start === 'later';
}

export function isClaimable(item: WorkItem | null | undefined, now = Date.now()): boolean {
  if (!item) return false;
  if (!PULLABLE.includes(item.status)) return false;
  if (!isDue(item, now)) return false;
  return !item.claim || item.claim.leaseUntil < now;
}

// The list, in the order a puller should consider it: highest priority first,
// then oldest, so nothing starves behind a stream of new arrivals.
export function sortForPull<T extends { priority?: number; createdAt: number }>(items: Iterable<T>): T[] {
  return [...items].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.createdAt - b.createdAt);
}

export function matchesFilter(item: Partial<Pick<WorkItem, 'status' | 'kind' | 'product' | 'parent' | 'labels'>> | null | undefined, filter: WorkItemFilter = {}): boolean {
  if (!item) return false;
  if (filter.status && item.status !== filter.status) return false;
  if (filter.kind && item.kind !== filter.kind) return false;
  if (filter.product && item.product !== filter.product) return false;
  if (filter.parent && item.parent !== filter.parent) return false;
  if (Array.isArray(filter.labels) && filter.labels.length) {
    const has = new Set(item.labels ?? []);
    if (!filter.labels.every((l) => has.has(l))) return false;
  }
  return true;
}
