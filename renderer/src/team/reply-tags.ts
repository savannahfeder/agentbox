// PURE. A teammate tagged in a reply to an agent: "@Margaret can you check the
// headline?" goes to Margaret, not to the agent, and lands in her inbox
// (w-d4fd997910). The words go to the thread's agent unless they tag someone.
import { matchesQuery, mentionQuery } from './agent-mentions';
import { asksOnThread, handedBackBy, type AskRow } from '../../../shared/thread-asks.mts';

export interface Taggable { id: string; name: string }
export interface Tag { start: number; end: number; person: Taggable }

const firstOf = (p: Taggable) => p.name.trim().split(/\s+/)[0] || p.name;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The @ being typed at the caret, or null. It must start a word, so an email address never opens the list. */
export const tagQuery = mentionQuery;

/** The people the list offers for what was typed after the @. */
export const tagRows = (people: readonly Taggable[], query: string): Taggable[] => people.filter((p) => matchesQuery(p.name, query));

/** What picking someone writes into the box. */
export const tagWords = (p: Taggable): string => `@${firstOf(p)} `;

/** Every tag in the text: "@" and a first name, as a whole word, in any case. */
export function findTags(text: string, people: readonly Taggable[]): Tag[] {
  const names = [...new Set(people.map(firstOf))].sort((a, b) => b.length - a.length);
  if (!names.length) return [];
  const re = new RegExp(`(^|[\\s(])@(${names.map(escape).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  const out: Tag[] = [];
  for (const m of String(text ?? '').matchAll(re)) {
    const start = (m.index ?? 0) + m[1].length;
    const person = people.find((p) => firstOf(p).toLowerCase() === m[2].toLowerCase());
    if (person) out.push({ start, end: start + 1 + m[2].length, person });
  }
  return out;
}

/** Each person the text tags, once, in the order first tagged. */
export function taggedPeople(text: string, people: readonly Taggable[]): Taggable[] {
  const seen = new Set<string>();
  return findTags(text, people).map((t) => t.person).filter((p) => !seen.has(p.id) && !!seen.add(p.id));
}

/** The words with the tags taken out: nothing left means there is nothing to send. */
export function wordsBeyondTags(text: string, people: readonly Taggable[]): string {
  let out = String(text ?? '');
  for (const t of findTags(out, people).reverse()) out = out.slice(0, t.start) + out.slice(t.end);
  return out.replace(/\s+/g, ' ').trim();
}

/** Whether a reply on a thread you were tagged on tags its owner back, which answers them. */
export const goesBackTo = (text: string, owner: Taggable | null): boolean => !!owner && findTags(text, [owner]).length > 0;

const HANDED_BACK = /^\S+ handed this back\.\n\n(?:(\S+) asked: “([\s\S]*?)”(?:\n\n|$))?([\s\S]*)$/;

export interface Answer {
  /** "You" or the asker's first name, as shared/thread-asks.mts handBackReadBy wrote it for this reader. */
  asker: string | null;
  asked: string | null;
  words: string;
}

/**
 * A help hand-back split into what was asked, by whom, and the answer, so each
 * is drawn as its own person's message. Null for anything else, and for an
 * answer with no words, whose stored line is then all there is to say.
 */
export function splitAnswer(text: string): Answer | null {
  const m = HANDED_BACK.exec(String(text ?? ''));
  if (!m || !m[3].trim()) return null;
  return { asker: m[1] ?? null, asked: m[2] ?? null, words: m[3] };
}

/** When what a teammate answered was sent to them: the newest ask to them with those words before their answer. */
export function askedAtFor(rows: readonly { assignee?: string | null; createdAt?: number; ask?: { note?: string } | null }[], asked: string, helper: string | null, before: number): number | null {
  const times = rows.filter((r) => helper && r.assignee === helper && r.ask?.note?.trim() === asked.trim() && (r.createdAt ?? 0) <= before).map((r) => r.createdAt ?? 0);
  return times.length ? Math.max(...times) : null;
}

/** Who your thread is with, so its box starts with their tag: whoever answered your tag last, else whoever has it now. */
export function withWhom(item: NonNullable<Parameters<typeof handedBackBy>[0]> & { id: string; answer?: string | null }, rows: readonly AskRow[], me: string | null): string | null {
  const open = asksOnThread(rows, me, item.id).filter((a) => a.open && a.ask.kind === 'help').sort((x, y) => y.at - x.at)[0];
  const back = /^\S+ handed this back\./.test(String(item.answer ?? '')) ? handedBackBy(item, open?.at ?? 0) : null;
  return back ?? open?.to ?? null;
}

/** A hand-back without what was asked, for a page that already shows the asking message. */
export const withoutAsked = (text: string): string => String(text ?? '').replace(/^(\S+ handed this back\.)\n\n\S+ asked: “[\s\S]*?”(?=\n\n|$)/, '$1');

/** The send button while someone is tagged. */
export function sendToWords(people: readonly Taggable[]): string {
  const names = people.map(firstOf);
  return `Send to ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? ''}`;
}
