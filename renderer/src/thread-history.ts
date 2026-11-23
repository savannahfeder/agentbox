// PURE. Everything that happened on one task, turned into sentences.
//
// Design A: the time under the title is the way into this history. Nothing new
// is stored to make it work. Every write to a work item is already an appended
// line in work-items.jsonl carrying a timestamp and who did it, so this file
// is the mapping from those lines to what a person would say happened, and the
// main process only has to hand the lines over.
//
// THREE RULES CAME OUT OF REVIEWING the first drawing:
//
// So a day is never abbreviated and never sits inside a time: dayHeading
// writes it out and the time column only ever holds a time.
//
// ONE LINE MAKES AT MOST ONE EVENT. A line can patch several fields at once (a
// worker rewriting a row sets title and body together), so the fields are
// ranked and the most newsworthy one speaks. Bookkeeping says nothing at all:
// priority, labels, answeredThrough, epochs, lease heartbeats and releases are
// how the machinery keeps its place, not things that happened to her.

import { hasSpot } from './artifact-pins';
import { readNotes, type Notes, type TraceSession } from './notes';
import { commandPrompt } from '../../shared/claude-commands.mts';
import { DEFAULT_ENGINE } from '../../shared/engines.mts';
import { instructionOf } from '../../shared/repeats.mts';
import { baseName, familyName, filesInLines, fromATeammatesCopy, placeWords, shownName, threadFiles } from '../../shared/artifact-marks.mts';
import { handedFrom } from '../../shared/team-departures.mts';
import { isContinuedNote } from '../../shared/thread-continued.mts';
import { shortTitle } from '../../shared/thread-title.mts';
import { handBackMessage, handBackReadBy, readHandBack, type AskKind } from '../../shared/thread-asks.mts';
import type { Verdict } from '../../shared/work-items.mts';
import { JUST_ITS_NAME } from './media-row';
import { carriedOnIn, saidBeforeTheStop, saysItStopped } from '../../shared/carried-on-outside.mts';
import { Name } from '../../shared/product-name.mjs';
import { forTheAgent } from '../../shared/notes-for-the-agent.mts';
import type { AgentVoice, ArtifactMark, FileMarkLink } from './types';

const fileShownName = (id: string) => id.replace(/#\d+$/, '');

export interface LedgerLine {
  id: string;
  ts: number;
  source: string;                       // 'founder' | 'agent' | 'system'
  patch?: Record<string, unknown> | null;
  claim?: { holder: string; leaseUntil: number } | null;
  heartbeat?: boolean;
  release?: boolean;
  epoch?: number;
  // Who wrote it, on a signed-in Mac (the team version). Absent on every line
  // of the single-person app.
  by?: string;
  // THE LINE'S OWN NAME, stamped where it reaches the disk and the same on
  // every teammate's Mac (main/store/work-items.mts). A reaction is stored
  // against it, because it is the only name a message has that survives the
  // crossing: `ts` does not, since a pulled line takes the cloud's own
  // created_at (shared/team-rules.mts, `asPulled`).
  uid?: string;
}

export interface ThreadEvent {
  at: number;
  // WHICH PERSON SAID IT, when a teammate did: their person id, off the
  // ledger line's `by`. The thread draws their face and name instead of "You".
  by?: string;
  // THE LINE THIS CAME OFF, by its uid. A reaction is put on a message by this
  // name and no other (w-560647d4db); see LedgerLine.uid above for why.
  uid?: string;
  // A REPLY IN A THREAD: the uid of the message it answers, off the same line
  // (w-920461cbe6). The chat draws it in the thread's panel, not in the chat.
  inReplyTo?: string;
  // Hers reads at full strength, an agent's is quiet. The same split the pane
  // already makes everywhere else.
  who: 'you' | 'agent';
  // One sentence in the past tense, the whole event when there are no words.
  said: string;
  // A run started here. Flagged rather than matched on the sentence, because
  // withRuns below hangs a whole session's diary off these and a wording
  // change must never quietly empty it.
  pickup?: true;
  // A move in one person's own inbox (Later, back now, done, sent back). Only
  // they see it; a teammate on the same thread never does.
  personal?: true;
  // SOMEBODY SAID SOMETHING HERE, rather than something merely happening. The
  // ask, her reply, a checkpoint and a result are messages; a rename, a pause
  // and a close are events that carry a fragment ("was \"…\"", "until Tuesday")
  // which is not a message and must never be drawn at reading size.
  //
  // Flagged rather than inferred from `said`, for the same reason `pickup` is:
  // item-thread.ts splits the thread on this, and a reworded sentence must not
  // quietly turn every result on every row into a grey one-liner.
  message?: true;
  // WHICH FIELD OF THE ROW THIS MESSAGE IS, when it is one.
  //
  // Set for the same reason `message` and `pickup` are flagged rather than read
  // back off `said`: item-thread.ts holds the agent's LAST word out of the
  // stream so the pane can draw it in full at the foot of the conversation. A
  // sentence someone rewords must never quietly turn that block off, because a
  // thread with no answer at the end of it still draws.
  field?: 'body' | 'answer' | 'result' | 'note';
  /** Your words to a chat brought in, typed where it started. */
  saidOutside?: true;
  /** When its agent said what is under the line saying it stopped, which is dated when that was seen. */
  saidAt?: number;
  /** The agent teammate who handed this over, on a reply the app wrote for it. */
  from?: string;
  /** Whose that was, by id: a person you asked to help draws with their face. */
  fromId?: string;
  /** The agent that wrote this message on its owner's behalf. */
  voice?: AgentVoice;
  /** A comment or approval on a file: which file, and for a comment where on it. */
  fileMark?: FileMarkLink;
  /** A teammate's comment (reaches the owner, starts nothing), an agent's checkpoint, the app's own note, or an ask handed back. */
  says?: 'comment' | 'progress' | 'to-agent' | 'app' | 'hand-back';
  /** On a hand-back, what the asker had asked, drawn under it. */
  asked?: string;
  // The runs that began at this pickup, oldest first. Set by withRuns, and
  // an array because a session that never got its claim in still has to land
  // somewhere rather than disappear.
  runs?: Notes[];
  // What was actually written, in full. The component shows the beginning and
  // opens the rest in place; nothing here decides how much is shown.
  words?: string;
  /** When its author last edited the words (item-thread.ts, `withEdits`). */
  edited?: number;
  /** A reply set for later: when it goes. */
  sendsAt?: number;
  /** Deleted by its author, kept only because replies hang off it. */
  deleted?: boolean;
  // AN ACTION OF HERS THAT ANSWERED THE AGENT, though it is not a message: a
  // picked option. The conversation treats it as her reply for what comes
  // after it, so the agent's result stays above it instead of being lifted
  // under it.
  answers?: true;
  /**
   * WHAT THIS ANSWER RAN ON, folded off the ledger rather than recorded anew:
   * the row's agent and model are written BEFORE the reply that starts a run
   * (main/store.mts, `answerItem`), so what the row said at this point in the
   * file is what the run that wrote this was spawned with. Absent where the
   * row named neither, because this line never guesses.
   *
   * A result and a checkpoint carry it and the opening ask does not: a row an
   * agent filed was written by a run on ANOTHER row.
   */
  ran?: { engine?: string; model?: string };
}

// '(withdrawn)' is the tombstone an undone send leaves behind, not words.
function words(text: unknown): string | null {
  const clean = typeof text === 'string' ? text.trim() : '';
  return clean && clean !== '(withdrawn)' ? clean : null;
}

function has(patch: Record<string, unknown> | null | undefined, key: string): boolean {
  return !!patch && Object.prototype.hasOwnProperty.call(patch, key);
}

/**
 * "until tomorrow 9:00am", said from the moment of the snooze, not from now.
 *
 * The line already carries when it was snoozed, so the day it runs to is said
 * relative to that: the same day is a bare time, the next is "tomorrow", the
 * rest of the week is a weekday, and further than that gets its date. The full
 * "Fri, Oct 2, 9:00 AM" it used to print on every line is what made three
 * snoozes read as a table rather than as three things you did.
 */
export function snoozeWords(runAt: number, from: number): string {
  const days = Math.round((startOfDay(runAt) - startOfDay(from)) / 86_400_000);
  const time = clock(runAt);
  if (days <= 0) return `until ${time}`;
  if (days === 1) return `until tomorrow ${time}`;
  if (days < 7) return `until ${new Date(runAt).toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return `until ${new Date(runAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
}

// A PICKED OPTION IS WRITTEN AS "Option 2: <its words>" (pickOption in
// App.tsx), one line. A typed reply that merely starts the same way and goes on
// to say more is still a message of hers, so the match is the whole answer.
const PICK = /^Option (\d+): ([^\n]+)$/;

/** A pick's line in the thread, or null when the answer is a typed reply. */
export function pickedLine(answer: string): { said: string; words: string } | null {
  const picked = PICK.exec(answer);
  return picked ? { said: `You picked option ${picked[1]}`, words: picked[2].replace(/\s*\(recommended\)/i, '').trim() } : null;
}

// HOW LONG AFTER YOUR REPLY A LIFTED SNOOZE STILL BELONGS TO IT. The app
// writes the two one after the other, milliseconds apart; a minute leaves room
// for a slow disk and is still far shorter than anyone bringing a thread back
// by hand after answering it.
const REPLY_LIFTS_MS = 60_000;
const REPLY_SETS_ITS_TIME_MS = 5_000;

// HOW CLOSE A TASK'S BIRTH STAMP AND THE PERSON'S OWN LINE ARE WRITTEN. The
// composer writes them milliseconds apart; a minute leaves the same room for a
// slow disk, and anything later is an edit, not the person sending it.
const COMPOSE_GAP_MS = 60_000;

/**
 * The ledger's lines for ONE item, oldest first, as sentences.
 *
 * Lines arrive in the order they were appended, which is the order things
 * happened; nothing is re-sorted, because a ledger that reorders itself is a
 * ledger nobody can check against the file.
 *
 * `engine` IS WHICH CODING AGENT THIS ROW RUNS ON, and exactly one sentence in
 * the whole list depends on it: see `askedACommand` below. It is the word the
 * pane was handed on the snapshot (`byItem[id] ?? workspace`), passed down
 * through `itemThread`. Absent means Claude Code, which is what every Mac with
 * one coding agent answers.
 *
 * `numbers` is each file path's number on its version line (file-numbers.ts),
 * so a note names the version as Files does.
 */
export function threadEvents(lines: LedgerLine[], engine?: string | null, numbers?: Record<string, number> | null): ThreadEvent[] {
  const events: ThreadEvent[] = [];
  // Folded forward as we walk, so a rename can say what the name WAS. The fold
  // keeps only the latest value per field, so this is the one place the old
  // title still exists.
  let title: string | null = null;
  let first = true;
  // Made of someone's work when they left: it opens in their name, not as yours.
  let leaver: string | null = null;
  // WHETHER THE ASK HAS BEEN SAID YET, and it is not the same as `first`.
  //
  // The store writes a new row as TWO lines: the system stamps the title, the
  // kind and the priority, and the user's own line lands a millisecond later
  // carrying the title again and the body. So on every row the user wrote
  // herself, `first` was consumed by the system line, which has no body, and
  // the line that actually held the user's words fell through to the rename
  // branch and came out as `was "…"`. THE ASK WAS NEVER IN THIS LIST AT ALL.
  // Measured on one row: 30 ledger lines, the body on line 2, not one event
  // carrying it.
  //
  // That was invisible while this fed a fold nobody opened. It is not invisible
  // now that the thread IS the page (item-thread.ts), so the first body to
  // arrive opens the row whichever line it arrives on.
  let opened = false;
  // Whether the newest thing she sent was one of Claude Code's eight commands,
  // ON A ROW THAT REALLY RAN IT. Read by the `blocked` branch, which is what a
  // finished command looks like in the ledger, and cleared the moment it is
  // used.
  //
  // THE ENGINE IS HALF OF THE QUESTION AND WAS MISSING FROM IT. `commandPrompt`
  // says the reply is one of the eight WORDS; whether the CLI was ever handed
  // it as a command is the supervisor's test and it guards the same call with
  // the engine (`continuation && engine === DEFAULT_ENGINE ?
  // commandPrompt(...)`). Codex knows none of the eight, so `/usage` reached it
  // as an ordinary message with the brief still attached, and `blocked` on that
  // row means exactly what it means on every other row: it has something to ask
  // her.
  const claudeCode = (engine ?? DEFAULT_ENGINE) === DEFAULT_ENGINE;
  let askedACommand = false;
  // The status before this line's, so an open after a done reads as a reopen.
  let wasStatus = '';
  // When an ask's verdict was written: the close right after it is the hand-back (shared/thread-asks.mts).
  let verdictAt = -Infinity;
  let verdict: Verdict | null = null;
  let approvedFiles: string[] = [];
  let askKind: AskKind | null = null;
  // A file a hand-back names links to it: by the name its message gave it, else by its own.
  const fileAt = new Map<string, string>();
  for (const l of lines) {
    const body = l.patch?.body;
    if (typeof body === 'string') for (const [, name, path] of body.matchAll(/!?\[([^\]\n]+)\]\((attachments\/[^)\s]+)\)/g)) if (!fileAt.has(name)) fileAt.set(name, path);
  }
  for (const f of filesInLines(lines.filter((l) => !l.patch?.from))) if (!fileAt.has(shownName(f.path))) fileAt.set(shownName(f.path), f.path);
  // By name alone: its pictures are on the page already, in the message that sent them.
  const linkTo = (name: string) => (fileAt.has(name) ? `[${name}](<${fileAt.get(name)}> "${JUST_ITS_NAME}")` : name);
  // The newest ask written from your side, for an imported Codex
  // conversation's opening (see the relabel branch in the loop).
  let yourBody: string | null = null;
  // Where a chat brought in started, for your words typed there.
  let startedIn: 'Claude Code' | 'Codex' | null = null;
  let resultAt = 0;
  // A followed chat is read moments after it was said: by its own clock, not ours.
  const saidThen = (chatAt: unknown, at: number) => (Number(chatAt) > 0 && Number(chatAt) < at ? Number(chatAt) : at);
  // The short written name, folded forward like `title`. Read once at the end:
  // see `withTitleSaid`.
  let label: string | null = null;
  // The agent and model the row is on, folded the same way (`ran` above).
  // Both are cleared by writing '', which is how the ledger says "none".
  let ranEngine: string | undefined;
  let ranModel: string | undefined;
  const ranNow = (): { engine?: string; model?: string } | undefined => (
    ranEngine || ranModel ? { ...(ranEngine ? { engine: ranEngine } : {}), ...(ranModel ? { model: ranModel } : {}) } : undefined
  );
  // WHO SAID EACH EVENT, for a teammate's line (the team version). Every event
  // a line produced is tagged with its writer when the next line begins, and
  // once more after the last, which leaves the loop below exactly as it was.
  // AND WHICH LINE IT CAME OFF, tagged in the same sweep and for the same
  // reason: a reaction names the message by its line's uid, and the loop below
  // builds events without ever touching the line again (w-560647d4db).
  let markAt = 0;
  let markBy: string | undefined;
  let markUid: string | undefined;
  // And which message it answers, when the line is a reply in a thread.
  let markReply: string | undefined;
  let markVoice: AgentVoice | undefined;
  // YOUR LAST REPLY, read by the `runAt` branch. A reply lifts a snooze
  // (`replyClearsSchedule`, list-rules), and the app writes that a moment
  // after the answer, so it is part of the reply and not a second thing you
  // did. It read "Brought it back" under a teammate's "Working on it" and
  // they could not think why they had (w-2b0cd0f741).
  let replied: { at: number; by: string | undefined; index?: number } | null = null;
  const pinsSoFar = new Map<string, number>();
  const sentNotes = new Set(lines.flatMap((l) => {
    const a = l.patch?.artifact as ArtifactMark | undefined;
    return (a?.do === 'sent' || a?.do === 'toagent') && Array.isArray(a.on) ? a.on : [];
  }));
  // A version is called by its file's one name and its number, as the big view counts them.
  const versionWords = new Map<string, string>();
  for (const family of threadFiles(filesInLines(lines), numbers)) {
    for (const v of family.versions) versionWords.set(v.id, family.versions.length > 1 || v.n > 1 ? `${family.versions.length > 1 ? familyName(family, v) : baseName(v.name)}, v${v.n}` : v.name);
  }
  const tagWriter = () => {
    for (let k = markAt; k < events.length; k += 1) {
      if (markBy && !events[k].by) events[k].by = markBy;
      if (markUid && !events[k].uid) events[k].uid = markUid;
      if (markReply && events[k].message && !events[k].inReplyTo) events[k].inReplyTo = markReply;
      if (markVoice && events[k].message) events[k].voice = markVoice;
    }
  };

  for (const [at_, line] of lines.entries()) {
    tagWriter();
    markAt = events.length;
    markBy = typeof line.by === 'string' ? line.by : undefined;
    markUid = typeof line.uid === 'string' ? line.uid : undefined;
    const reply = line.patch?.inReplyTo;
    markReply = typeof reply === 'string' && reply ? reply : undefined;
    markVoice = (line.patch?.voice as AgentVoice | undefined) ?? undefined;
    const patch = line.patch ?? null;
    if (has(patch, 'label')) label = String(patch!.label ?? '');
    if (has(patch, 'verdict')) {
      verdictAt = Number(line.ts) || 0;
      verdict = (patch!.verdict as Verdict | undefined) ?? null;
      approvedFiles = Array.isArray(patch!.approvedFiles) ? patch!.approvedFiles.filter((f): f is string => typeof f === 'string') : [];
    }
    if (has(patch, 'ask')) askKind = (patch!.ask as { kind?: AskKind } | null)?.kind ?? null;
    if (has(patch, 'engine')) ranEngine = String(patch!.engine ?? '') || undefined;
    if (has(patch, 'model')) ranModel = String(patch!.model ?? '') || undefined;
    const mine = line.source === 'founder';
    const who: ThreadEvent['who'] = mine ? 'you' : 'agent';
    const at = line.ts;

    // A teammate's comment: their words, under their name, whichever line it
    // lands between. It opens nothing and answers nothing.
    const comment = (patch as { comment?: { text?: unknown } } | null)?.comment;
    if (comment) {
      const text = words(comment.text);
      if (isContinuedNote(comment.text)) events.push({ at, who: 'you', said: 'continued this in their own thread' });
      else if (text) events.push({ at, who: 'you', said: 'They commented', words: text, message: true, says: 'comment' });
      continue;
    }

    // A comment or an approval on a file. Resolving and being seen are not news.
    const mark = patch?.artifact as ArtifactMark | undefined;
    if (mark) {
      if (mark.do === 'note' && mark.id) {
        const n = (pinsSoFar.get(mark.file ?? '') ?? 0) + (mark.place?.kind === 'pin' || hasSpot(mark.place) ? 1 : 0);
        pinsSoFar.set(mark.file ?? '', n);
        // A teammate's note addressed to nobody waits for their reply, which says it (TeammateThread `notesWithYourReply`).
        if (fromATeammatesCopy(line.uid) && mark.wait && !(mark.mentions ?? []).some((m) => m !== line.by)) continue;
        events.push({
          at, who: 'you', said: 'Commented', words: mark.text ?? '', message: true,
          fileMark: { kind: 'note', file: mark.file ?? '', id: mark.id, place: placeWords({ place: mark.place, pin: n }), ...(versionWords.has(mark.file ?? '') ? { shown: versionWords.get(mark.file ?? '') } : {}), ...(mark.wait && !sentNotes.has(mark.id) && !(mark.mentions ?? []).some((m) => m !== line.by) ? { unsent: true as const } : {}) },
        });
      } else if (mark.do === 'reply' && typeof mark.on === 'string') {
        events.push({ at, who: 'you', said: 'Replied', words: mark.text ?? '', message: true, fileMark: { kind: 'note', file: mark.file ?? '', id: mark.on, reply: true, ...(versionWords.has(mark.file ?? '') ? { shown: versionWords.get(mark.file ?? '') } : {}) } });
      } else if (mark.do === 'approve' && mark.file) {
        events.push({ at, who: 'you', said: 'You approved', words: fileShownName(mark.file), fileMark: { kind: 'approved', file: mark.file } });
      } else if (mark.do === 'edit' && mark.path) {
        const name = mark.path.split('/').pop() ?? mark.path;
        const shown = versionWords.get(mark.file ?? name) ?? versionWords.get(name);
        events.push({ at, who: 'you', said: 'Edited', words: name, fileMark: { kind: 'edited', file: name, ...(shown ? { shown } : {}) } });
      }
      continue;
    }

    // The lease. A heartbeat extends it, a release ends it, and neither is
    // news: an agent that held a task for an hour did one thing, not thirty.
    if (line.heartbeat || line.release) continue;
    // A chat brought in, carried on where it started (main/chat-follow.mts): no
    // run of ours, and your words there have lines of their own.
    if (line.claim && carriedOnIn(line.claim.holder)) continue;
    if (line.claim) {
      events.push({ at, who: 'agent', said: 'An agent picked it up', pickup: true });
      continue;
    }

    // The row's birth. Its body is the ask, whoever wrote it: she composes
    // directives, agents file most of the inbox, and putting her name on an
    // agent's words inside her own thread is the one thing this must not do.
    if (first && Array.isArray(patch?.labels)) leaver = handedFrom(patch!.labels as string[]) ?? leaver;
    if (first && has(patch, 'title')) {
      // A PERSON'S OWN APP STAMPED IT (the team version). On a signed-in Mac
      // every line carries who wrote it, so the system's wordless stamp that
      // comes straight before a person's words is that person sending a task,
      // and "An agent opened this" over their face would be false. Their own
      // line opens the thread instead, so the stamp leaves `first` alone. With
      // nobody signed in no line carries `by`, and this reads as it always has.
      //
      // THEIR LINE MAY HOLD ONLY A TITLE. A task typed as one line has no body,
      // and requiring one is what opened a tester's thread as the agent's on
      // 2026-10-01 (tests/team-a-one-line-task-opens-as-yours-not-the-agents).
      //
      // AND WITH NOBODY SIGNED IN, the same pair is still the person sending a
      // task; it just carries no `by`. There the pair is told apart by what
      // `composeItem` writes: their line follows the stamp within moments and
      // carries the same title. A later edit of theirs is not the birth
      // (tests/a-task-you-type-opens-as-yours-with-nobody-signed-in).
      const next = lines[at_ + 1];
      // A thread brought in from a link keeps the link's title on the app's
      // line, so their line carries only their words (main/bring-shared-file.mts).
      const composedTogether = !line.by && !next?.by
        && (String(next?.patch?.title ?? '') === String(patch!.title ?? '') || (!has(next?.patch ?? null, 'title') && !!words(next?.patch?.body)))
        && Math.abs(Number(next?.ts) - Number(line.ts)) <= COMPOSE_GAP_MS;
      const theirs = line.source === 'system' && !words(patch!.body)
        && next?.source === 'founder'
        && (line.by ? next.by === line.by : composedTogether);
      // Their line carries the title too, so it is the birth.
      if (theirs && has(next!.patch, 'title')) continue;
      first = false;
      title = String(patch!.title ?? '');
      if (words(patch!.body)) opened = true;
      // A repeating run opens on the person's own instruction, not the rules
      // the app gives its agent in front of it.
      const asked = words(patch!.body);
      const ruled = !!asked && instructionOf(asked) !== asked;
      const opening = ruled ? words(instructionOf(asked)) : asked;
      // Their words with no title: the ask branch below opens the thread.
      if (theirs && words(next!.patch?.body)) continue;
      // A chat the import brought in from Claude Code was yours, not an agent's,
      // and its row is dated when the chat started there.
      const broughtIn = Array.isArray(patch!.labels) && patch!.labels.includes('thread-import');
      if (broughtIn) startedIn = 'Claude Code';
      events.push({
        at, who: ruled ? 'you' : who,
        said: leaver ? 'Handed over to you' : mine || ruled ? 'You opened this' : broughtIn ? 'Started in Claude Code' : 'An agent opened this',
        ...(leaver ? { by: leaver } : {}),
        ...(opening ? { words: opening, message: true as const, field: 'body' as const } : {}),
      });
      continue;
    }

    if (!patch || !Object.keys(patch).length) continue;

    // THE YES THAT BRINGS A CODEX CONVERSATION IN (w-db6f5e331e). It writes
    // the prompt as yours and then relabels the row a Codex mirror
    // (store.answerCodexImport). The opening was the agent's "Import into …?"
    // with its options, and a body from your side never replaces an agent's,
    // so every imported conversation opened on the question that brought it
    // in. The relabel is the moment the question stops being true: from it
    // on, the conversation opens on what you asked Codex, as yours.
    if (Array.isArray(patch.labels) && patch.labels.includes('codex')
      && patch.labels.some((l) => typeof l === 'string' && l.startsWith('codex:')) && yourBody) {
      const i = events.findIndex((e) => e.field === 'body');
      if (i >= 0 && events[i].who === 'agent') events[i] = { ...events[i], who: 'you', said: 'You opened this', words: yourBody };
      // And the wordless birth line above it says where the row came from,
      // dated when the chat started there (store.importCodexThreads).
      const birth = events.findIndex((e) => e.said === 'An agent opened this' && !e.field);
      if (birth >= 0) events[birth] = { ...events[birth], said: 'Started in Codex' };
      startedIn = 'Codex';
    }

    // The ask, on whichever line it arrived. See `opened` above: on her own
    // rows that is the line after the one this list used to call the birth.
    if (!opened && words(patch.body) && !has(patch, 'answer') && !words(patch.result) && !words(patch.note)) {
      opened = true;
      if (has(patch, 'title')) title = String(patch.title ?? '');
      events.push({
        at, who,
        said: mine ? 'You opened this' : 'An agent opened this',
        words: words(patch.body)!,
        message: true,
        field: 'body',
      });
      continue;
    }

    // THE ASK, REWRITTEN BY THE SIDE THAT WROTE IT.
    //
    // Agents patch the rows they own as a matter of course, and the fold keeps
    // the newest body, so the inbox line and the options strip already read the
    // rewrite. This list did not: a later body line fell through every branch
    // below and the opening kept the words it was born with. The OTHER side's
    // body never lands: the fold ignores an agent's body on a row the user wrote,
    // and the pane must not draw an agent's words under her name.
    if (opened && words(patch.body) && !has(patch, 'answer') && !words(patch.result) && !words(patch.note)) {
      const i = events.findIndex((e) => e.field === 'body');
      if (i >= 0 && events[i].who === who) {
        const next = words(patch.body)!;
        if (events[i].words !== next) events[i] = { ...events[i], words: next };
      }
      if (mine) yourBody = words(patch.body)!;
      // A title on the same line is still a rename, and the branch below says so.
      if (!has(patch, 'title')) continue;
    }

    // Ranked, most newsworthy first. Her reply outranks anything an agent set
    // on the same line; an agent's finished word outranks its progress.
    // A TEAMMATE'S HAND-OFF, which the app wrote as a reply on this thread
    // (main/store.mts, `tellItem`). It is theirs, and never drawn as yours.
    // Notes on a file handed to the agent: the notes are already drawn, as
    // themselves, and only the words typed with them are drawn as a reply.
    const typed = has(patch, 'answer') && Array.isArray(patch!.fromNotes) ? words(patch!.typed) : undefined;
    if (has(patch, 'answer') && Array.isArray(patch!.fromNotes) && !typed) continue;
    const from = line.source === 'system' && has(patch, 'answer') ? (patch!.from as { name?: string } | undefined)?.name : undefined;
    if (from && words(patch.answer)) {
      const fromId = (patch!.from as { teammate?: unknown }).teammate;
      const back = readHandBack(words(patch.answer));
      const shown = back
        ? { words: handBackMessage({ ...back, link: linkTo }), says: 'hand-back' as const, ...(back.asked ? { asked: `You asked: “${back.asked.note}”` } : {}) }
        : { words: handBackReadBy(words(patch.answer)!, 'asker') };
      events.push({ at, who: 'agent', said: `${from} handed this over`, ...shown, message: true, field: 'answer', from, ...(typeof fromId === 'string' ? { fromId } : {}) });
      continue;
    }
    if (has(patch, 'answer')) {
      const said = typed ?? words(patch.answer);
      replied = mine && said ? { at, by: markBy, index: events.length } : null;
      // WAS THE LAST THING SHE SENT ONE OF CLAUDE CODE'S COMMANDS. The blocked
      // line below reads differently after one, and this is the only place that
      // can tell: by the time the status arrives, the ledger line carrying
      // `/usage` is three events back. See that branch for what it cost.
      askedACommand = claudeCode && !!said && commandPrompt(said) !== null;
      // A PICK IS AN ACTION, NOT SOMETHING SHE TYPED (w-49b4e45403). It used to
      // be drawn as her message reading "Option 1: …". It is a quiet line of
      // hers now, the option's own words beside it, and `answers` tells the
      // conversation it still answered the agent (item-thread.ts).
      const picked = said ? pickedLine(said) : null;
      if (picked) {
        events.push({ at, who: 'you', ...picked, field: 'answer', answers: true });
        continue;
      }
      events.push(said
        ? { at, who: 'you', said: 'You replied', words: said, message: true, field: 'answer' }
        : { at, who: 'you', said: 'You withdrew your reply' });
      continue;
    }

    // How far a followed chat has been read: what it dates is the line just above.
    if (line.source === 'system' && has(patch, 'chatAt') && Object.keys(patch!).length === 1) {
      const said = events.at(-1);
      if (said?.saidOutside) events[events.length - 1] = { ...said, at: saidThen(patch!.chatAt, said.at) };
      continue;
    }

    if (words(patch.result)) {
      resultAt = at;
      const then = saidThen((patch as { chatAt?: unknown }).chatAt, at);
      events.push({ ...(saysItStopped(patch.result) ? { at, saidAt: then } : { at: then }), who: 'agent', said: 'It came back to you', words: words(patch.result)!, message: true, field: 'result', ...(ranNow() ? { ran: ranNow() } : {}) });
      continue;
    }

    const fromLink = (patch as { linkComment?: { name?: unknown; file?: unknown; text?: unknown; shared?: unknown; place?: { kind?: unknown; s?: unknown } } } | null)?.linkComment;
    if (fromLink && typeof fromLink.name === 'string' && typeof fromLink.file === 'string' && fromLink.shared === true) {
      events.push({ at, who: 'agent', said: `${fromLink.name} shared ${fromLink.file} by its link` });
      continue;
    }
    if (fromLink && typeof fromLink.name === 'string' && typeof fromLink.file === 'string') {
      const s = fromLink.place?.kind === 'time' && typeof fromLink.place.s === 'number' ? Math.floor(fromLink.place.s) : null;
      const moment = s === null ? '' : ` at ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      events.push({ at, who: 'agent', said: `${fromLink.name} commented on ${fromLink.file}${moment}`, ...(words(fromLink.text) ? { words: words(fromLink.text)! } : {}) });
      continue;
    }

    // Written by the app, as yours, only ever on the founder's side of the ledger.
    const there = mine ? words((patch as { saidOutside?: unknown } | null)?.saidOutside) : undefined;
    if (there) {
      events.push({ at, who: 'you', said: `You replied in ${startedIn ?? 'Claude Code'}`, words: there, message: true, saidOutside: true });
      continue;
    }

    const toLink = (patch as { linkReply?: { file?: unknown; text?: unknown } } | null)?.linkReply;
    if (toLink && typeof toLink.file === 'string' && words(toLink.text)) {
      events.push({ at, who: 'you', said: 'You replied on the link page', words: words(toLink.text)! });
      continue;
    }

    if (words(patch.note)) {
      // Trouble the app is seeing to by itself is for the next run, not the person.
      if (line.source === 'system' && forTheAgent(words(patch.note)!)) continue;
      // The app's own news on the row is the app's quiet line, never a
      // checkpoint signed with the model the agent runs on
      // (tests/the-apps-own-note-is-never-signed-as-the-agents).
      const signed = line.source === 'system' ? { says: 'app' as const, from: Name } : { says: 'progress' as const, ...(ranNow() ? { ran: ranNow() } : {}) };
      events.push({ at, who: 'agent', said: 'It checked in', words: words(patch.note)!, message: true, field: 'note', ...signed });
      continue;
    }

    // THE SAME TITLE AGAIN IS NOT A RENAME. It falls through, so whatever else
    // the line set (a close, a pause) still speaks. "You renamed it" over a
    // name that never changed is what sat above a tester's agent's first
    // steps on 2026-10-01.
    if (has(patch, 'title') && String(patch.title ?? '') !== title) {
      const was = title;
      title = String(patch.title ?? '');
      events.push({
        at, who,
        said: mine ? 'You renamed it' : 'It renamed itself',
        ...(was ? { words: `was "${was}"` } : {}),
      });
      continue;
    }

    // runAt lines remain readable as legacy snoozes; new reminders have
    // their own field so the worker never mistakes one for an instruction.
    if (has(patch, 'snoozedUntil') || has(patch, 'runAt')) {
      const runAt = Number(has(patch, 'snoozedUntil') ? patch.snoozedUntil : patch.runAt) || 0;
      if (!runAt) {
        // Her waiting reply's time taken off: it goes now, and says so itself.
        const waited = mine && replied && replied.by === markBy && replied.index !== undefined ? replied.index : -1;
        if (events[waited]?.sendsAt) {
          const { sendsAt: _went, ...now } = events[waited];
          events[waited] = now;
          continue;
        }
        if (mine && replied && replied.by === markBy && at - replied.at <= REPLY_LIFTS_MS) continue;
        events.push({ at, who, said: mine ? 'You brought it back' : 'It let this run now', ...(mine ? { personal: true as const } : {}) });
      } else {
        // A reply set for later: its time is written a moment after its words
        // (main/ipc.mts), and is the reply's, not a move of the thread.
        const reply = mine && has(patch, 'runAt') && replied && replied.by === markBy && at - replied.at <= REPLY_SETS_ITS_TIME_MS
          ? events[replied.index ?? -1] : undefined;
        if (reply?.field === 'answer') {
          events[replied!.index!] = { ...reply, sendsAt: runAt };
          continue;
        }
        events.push({
          at, who,
          said: mine ? 'You moved it to Later' : 'It paused this',
          words: snoozeWords(runAt, at),
          ...(mine ? { personal: true as const } : {}),
        });
      }
      continue;
    }

    if (has(patch, 'status')) {
      const status = String(patch.status ?? '');
      // 'claimed' with no claim beside it is a lease line that lost its claim,
      // and the pickup above already said it.
      if (status === 'claimed') continue;
      const before = wasStatus;
      wasStatus = status;
      if (status === 'done') {
        // Handing it over closes your copy; "Given to …" just above already says what happened.
        const prev = events.at(-1);
        if (mine && prev?.field === 'answer' && /^Given to /.test(prev.words ?? '') && at - prev.at < 2000) continue;
        const handedBack = Number(line.ts) - verdictAt < 2000;
        // An ask handed back is a message to its asker: the verdict, the words
        // written with it and the files approved, as their thread reads it.
        if (handedBack && askKind) {
          const prev = events.at(-1);
          const said = prev?.field === 'answer' && prev.message && !prev.from && prev.at >= verdictAt ? prev.words ?? '' : '';
          if (said) { events.pop(); replied = null; }
          const named = new Set(approvedFiles);
          for (let k = events.length - 1; k >= 0; k -= 1) {
            const m = events[k].fileMark;
            if (m?.kind === 'approved' && named.has(shownName(fileShownName(m.file)))) events.splice(k, 1);
          }
          markAt = events.length;
          events.push({ at, who, said: mine ? 'You handed it back' : 'It was handed back', words: handBackMessage({ kind: askKind, verdict, words: said, approved: approvedFiles, link: linkTo }), message: true, field: 'answer', says: 'hand-back' });
          continue;
        }
        // Filed in Done as it came in, its agent having finished there.
        if (mine && startedIn && resultAt && at - resultAt <= 10) {
          events.push({ at, who: 'agent', said: `It finished in ${startedIn}` });
          continue;
        }
        events.push({ at, who, said: handedBack ? (mine ? 'You handed it back' : 'It was handed back') : mine ? 'You marked it done' : 'It closed this', ...(mine ? { personal: true as const } : {}) });
        continue;
      }
      if (status === 'blocked') {
        // recordSessionResult delivers the agent's answer, then parks the
        // thread with a system status. That is delivery, not a question.
        if (line.source === 'system' && !askedACommand && events.at(-1)?.field === 'result') {
          askedACommand = false;
          continue;
        }
        // Nor is a teammate's hand-back, which holds the thread for you the same way.
        if (line.source === 'system' && events.at(-1)?.from && events.at(-1)?.field === 'answer') continue;
        // HER OWN BLOCKED IS NOT THE AGENT STOPPING. She has no control that
        // writes it; the one thing that does is a Z putting a row back where
        // her reply found it (`withdrawReply`), and it read as "It stopped and
        // asked you" under the agent's name (w-c78d1e1607).
        if (mine) continue;
        // BLOCKED AFTER A SLASH COMMAND IS NOT A STOP AND IS NOT A QUESTION.
        // `blocked` is the one status that carries a finished answer back into
        // her inbox (`recordSessionResult`, main/store.mts), and the supervisor
        // now uses it for a command on every install.
        events.push({ at, who: 'agent', said: askedACommand ? 'It answered you' : 'It stopped and asked you' });
        askedACommand = false;
        continue;
      }
      if (status === 'open') {
        // THE APP DELIVERING ITS OWN NOTE IS NOT A HAND-BACK. A run that died
        // before doing anything gets the app's sentence as its result, then a
        // system line reopening the row; drawn as "It handed this back", that
        // repeated once per attempt over a thread out of usage
        // (tests/an-out-of-usage-thread-does-not-say-it-handed-this-back).
        if (line.source === 'system' && events.at(-1)?.field === 'result') continue;
        // Nor is the app reopening the row for a teammate's words (`tellItem`).
        if (line.source === 'system' && events.at(-1)?.from && events.at(-1)?.field === 'answer') continue;
        const said = mine ? (before === 'done' ? 'You reopened it' : 'You sent it back') : 'It handed this back';
        // One press can write the reopening twice (the notes path does), so the same words within a second are one.
        const last = events.at(-1);
        if (last?.said === said && Math.abs(at - last.at) < 1000) continue;
        events.push({ at, who, said, ...(mine ? { personal: true as const } : {}) });
        continue;
      }
    }
    // Anything else is bookkeeping and stays silent.
  }
  tagWriter();

  // A question there is read once it is answered, by when it was put up.
  const shown = stopsAnswered(events);
  const told = theAskComesFirst(waitingReplies(startedIn ? shown.sort((a, b) => a.at - b.at) : shown));
  // A chat brought in has the name Claude Code or Codex gave it, which nobody typed.
  return startedIn ? told : withTitleSaid(told, title, label);
}

// WHERE A CHAT STOPPED ON ITS OWN WINDOW IS NEWS ONLY UNTIL YOU ARE THERE: once
// something follows, the question itself is on the thread (main/chat-follow.mts).
function stopsAnswered(events: ThreadEvent[]): ThreadEvent[] {
  const lastMessage = events.findLastIndex((e) => e.message);
  return events.flatMap((e, i) => {
    const next = events[i + 1];
    // Back from Done as it stopped (store.chatAsksAgain): the line says why, and nobody sent it.
    if (e.said === 'You sent it back' && next?.field === 'result' && saysItStopped(next.words) && next.at - e.at <= 5) return [];
    if (i >= lastMessage || e.field !== 'result' || !saysItStopped(e.words)) return [e];
    const before = saidBeforeTheStop(e.words ?? '');
    return before ? [{ ...e, words: before, at: e.saidAt ?? e.at }] : [];
  });
}

// A REPLY SET FOR LATER GOES WITH THE NEXT REPLY OF HERS, at that one's time:
// the run that carries the newest reply reads the whole conversation. One
// taken back with Z no longer waits.
function waitingReplies(events: ThreadEvent[]): ThreadEvent[] {
  const out = [...events];
  // Each person's own, on a shared thread.
  const waiting = new Map<string, number[]>();
  const at = (k: number, sendsAt: number | undefined) => {
    const { sendsAt: _was, ...rest } = out[k];
    out[k] = sendsAt ? { ...rest, sendsAt } : rest;
  };
  for (const [k, e] of out.entries()) {
    if (e.who !== 'you') continue;
    const theirs = waiting.get(e.by ?? '') ?? [];
    if (e.said === 'You withdrew your reply') {
      const undone = theirs.pop();
      if (undone !== undefined) at(undone, undefined);
      continue;
    }
    if (e.field !== 'answer' || !e.message) continue;
    for (const w of theirs) at(w, e.sendsAt);
    waiting.set(e.by ?? '', e.sendsAt ? [...theirs, k] : []);
  }
  return out;
}

// NOTHING HAPPENED ON A THREAD BEFORE YOU ASKED FOR IT.
//
// The one exception to "nothing is re-sorted", and it is narrow on purpose: a
// single event moves, to the top, and the rest keep the ledger's order.
//
// A thread you compose is two lines, the stamp that makes the row and then
// your words (store.composeItem), and a worker can claim the row between them
// and write before your words land. A tester's brand new thread opened on "Now
// looking at how the open thread handles keys" with her own message under it
// (power-test-2, issue 21). The clock is right and the reading is wrong: she
// typed before any of it existed.
function theAskComesFirst(events: ThreadEvent[]): ThreadEvent[] {
  const bodied = events.findIndex((e) => e.field === 'body');
  const i = bodied >= 0 ? bodied : events.findIndex((e) => /opened this$/.test(e.said));
  if (i <= 0) return events;
  return [events[i], ...events.slice(0, i), ...events.slice(i + 1)];
}

// WHEN THE HEADER SHOWS THE SHORT NAME, THE TITLE IS SAID IN THE OPENING.
//
// An opened task is now headed by the same name as its row
// (`rowTitle`, w-b8c8958a12), not by its title. On a lot of user-written rows
// the title is the only place the first sentence lives: measured on a real
// store, over a quarter of them had a title that appears nowhere in the body,
// usually because the body is just a pasted picture. Unsaid here, those words would be
// on no screen at all. So the opening message carries the title above the body
// whenever the header is showing something else and the body does not already
// contain it.
function withTitleSaid(events: ThreadEvent[], title: string | null, label: string | null): ThreadEvent[] {
  const said = (title ?? '').trim();
  if (!said) return events;
  // Her rows open twice, the system's stamp and then her own line; the one
  // carrying the body is the opening she reads.
  const bodied = events.findIndex((e) => e.field === 'body');
  const i = bodied >= 0 ? bodied : events.findIndex((e) => /opened this$/.test(e.said));
  if (i < 0) return events;
  // What the header shows: the app's name for the thread, or, on your own until it has one, a few words cut from the title.
  const named = (label ?? '').trim() || (events[i].who === 'you' ? shortTitle(said) : '');
  // AND A THREAD TYPED AS ONE LINE HAS NOTHING ELSE TO SAY (w-326fb83c0e). It
  // is saved as a title with no body, so until the app writes the row a short
  // name — fifteen seconds to a minute — the rule above left the opening
  // wordless and what you asked for was in the header and nowhere else. Your
  // own opening only: a thread an agent filed keeps its own words.
  const wordless = !events[i].words && events[i].who === 'you';
  if (!wordless && (!named || named === said)) return events;
  const squash = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const head = squash(said.replace(/…$/, '')).slice(0, 40);
  const body = events[i].words ?? '';
  if (head && squash(body).includes(head)) return events;
  const out = events.slice();
  out[i] = { ...events[i], words: body ? `${said}\n\n${body}` : said, message: true, field: 'body' };
  return out;
}

// A run's notes, read once for as long as the window holds the same log
// object: an open thread is drawn on every push, and its finished runs'
// logs do not change (shared/trace-delta.mts keeps their objects).
const notesOfRun = new WeakMap<TraceSession, Notes | null>();
function notesOf(session: TraceSession): Notes | null {
  if (!notesOfRun.has(session)) notesOfRun.set(session, readNotes([session]));
  return notesOfRun.get(session) ?? null;
}

/**
 * The runs, hung under the pickups that started them.
 *
 * Design A, one door and one list: the run log is not a peer of this
 * history, it is the inside of one line of it. So a session's diary belongs to
 * the pickup it began at, and the history's spine puts the eight runs on this
 * row into the order and the days they actually happened in — which the
 * flattened header fold could not do, and why its clock read 5:01am, 12:15am,
 * 4:29am, 7:11pm.
 *
 * THE MATCH IS BY TIME, AND THE DIRECTION IS NOT OBVIOUS. A worker claims its
 * row as its first action, so the claim line always lands AFTER the session
 * started, and the gap is not small: measured across the nine sessions of
 * one row it was 10s, 18s and 32s six times, and 52 minutes and 1h40m
 * twice, when the laptop slept before the agent got its first call away. So
 * each pickup takes the LATEST session that had already started when it
 * happened, oldest pickup first; matching the nearest session AFTER a pickup
 * instead credits every run to the wrong one.
 *
 * A pickup with nothing left to take shows no run at all, which is the truth:
 * this row has a claim at 13:12 whose session left no trace on disk. Sessions
 * older than every pickup hang under the first one rather than vanish.
 */
export function withRuns(events: ThreadEvent[], sessions: TraceSession[]): ThreadEvent[] {
  const pickups = events.filter((e) => e.pickup);
  const ordered = [...sessions].filter((s) => s && s.text).sort((a, b) => a.startedAt - b.startedAt);
  if (!pickups.length || !ordered.length) return events;

  const taken = ordered.map(() => false);
  const mine = new Map<ThreadEvent, TraceSession[]>();
  for (const pickup of pickups) {
    for (let i = ordered.length - 1; i >= 0; i -= 1) {
      if (taken[i] || ordered[i].startedAt > pickup.at) continue;
      taken[i] = true;
      mine.set(pickup, [ordered[i]]);
      break;
    }
  }

  const orphans = ordered.filter((_, i) => !taken[i]);
  if (orphans.length) {
    const first = [...orphans, ...(mine.get(pickups[0]) ?? [])].sort((a, b) => a.startedAt - b.startedAt);
    mine.set(pickups[0], first);
  }

  return events.map((event) => {
    const its = mine.get(event);
    if (!its?.length) return event;
    const runs = its
      .map(notesOf)
      .filter((notes): notes is Notes => !!notes);
    return runs.length ? { ...event, runs } : event;
  });
}

/**
 * A quote, not a rendering. Workers write markdown, and inside a ledger line
 * the syntax is noise: an image is a filename in brackets nobody can read, a
 * link prints its own URL beside itself. This is the words with the format's
 * punctuation taken off, and it keeps the line breaks, because a reply she
 * wrote as a list is not one paragraph.
 *
 * The message itself is never far: it is the row, in the pane.
 */
export function readable(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')          // images: unreadable as text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')       // links: keep what it said
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')            // heading marks
    .replace(/^\s{0,3}>\s?/gm, '')                 // quote marks
    .replace(/\*\*|`/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The day an event belongs to, written out.
 *
 * Never abbreviated, and never inside the time. "Yest 6:07pm" was misread as
 * "yes to 6:07 p.m.", and it was the drawing's only right-aligned row, so
 * both problems had one cause.
 */
export function dayHeading(ts: number, now = Date.now()): string {
  const days = Math.floor((startOfDay(now) - startOfDay(ts)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The time column, which only ever holds a time. */
export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    .replace(/\s?([AP])M/i, (_m, p) => p.toLowerCase() + 'm');
}

// Anything with a moment on it groups the same way, because the two lists that
// do this — the ledger behind a task's time, and an agent's conversation — are
// the same reading problem and a five-day-old thread with no day headings is
// forty times of day in a column.
export function byDay<T extends { at: number }>(events: T[], now = Date.now()): Array<{ day: string; events: T[] }> {
  const days: Array<{ day: string; events: T[] }> = [];
  for (const event of events) {
    const day = dayHeading(event.at, now);
    if (days[days.length - 1]?.day !== day) days.push({ day, events: [] });
    days[days.length - 1].events.push(event);
  }
  return days;
}

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
