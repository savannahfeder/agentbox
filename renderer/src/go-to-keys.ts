// PURE. G then a letter goes to a page, as in Superhuman, Linear and Gmail.
import { HOLDS_A_KEY } from './undo-window';

export type GoPage = 'home' | 'inbox' | 'progress' | 'later' | 'done' | 'groups' | 'files' | 'connections' | 'teammates';

/** The letter after G for each page: the page's own first letter, except Done, whose E closes a thread. */
export const GO_TO: Record<GoPage, string> = {
  home: 'H', inbox: 'I', progress: 'P', later: 'L', done: 'D', groups: 'G', files: 'F', connections: 'C', teammates: 'T',
};

// G on its own still finds a group, so it waits this long for a second letter.
// Testers who paused to find the letter took 1.1 to 1.3 s.
export const GO_WAITS_MS = 1500;

type Tab = 'inbox' | 'progress' | 'snoozed' | 'done';
const TAB: Partial<Record<GoPage, Tab>> = { inbox: 'inbox', progress: 'progress', later: 'snoozed', done: 'done' };

/** The tab a page is. With a team on, Later and Done are columns of In progress. */
export function goesToTab(page: GoPage, { team }: { team: boolean }): Tab | null {
  const tab = TAB[page] ?? null;
  return team && (tab === 'snoozed' || tab === 'done') ? 'progress' : tab;
}

const COLUMN: Partial<Record<GoPage, string>> = { inbox: 'waiting', progress: 'running', later: 'scheduled', done: 'done' };

/** On the board every tab is a column, so going to one lands on its first card (as J walks them). */
export function boardColumnStart(columns: readonly { state: string; rows: readonly { item?: unknown }[] }[], page: GoPage): number | null {
  let before = 0;
  for (const c of columns) {
    const cards = c.rows.filter((e) => e.item).length;
    if (c.state === COLUMN[page]) return cards ? before : null;
    before += cards;
  }
  return null;
}

/** The caps ⌘K draws beside a Go to row. */
export const goKeyHint = (page: GoPage): string => `G ${GO_TO[page]}`;

export function pageForKey(key: string): GoPage | null {
  const k = key.toUpperCase();
  return (Object.keys(GO_TO) as GoPage[]).find((p) => GO_TO[p] === k) ?? null;
}

export type GoMeans = { go: GoPage } | 'arm' | 'drop' | 'pass';

/**
 * `free`: no modifier held, no box or card has the keyboard, and the person
 * is not in the middle of typing words. 'drop' ends a waiting G and lets the
 * key do what it does anyway.
 */
export function goToKey({ armedAt, key, now, free, repeat = false }: { armedAt: number | null; key: string; now: number; free: boolean; repeat?: boolean }): GoMeans {
  if (armedAt !== null && now - armedAt <= GO_WAITS_MS) {
    if (HOLDS_A_KEY.has(key)) return 'pass';
    const page = free && !repeat ? pageForKey(key) : null;
    return page ? { go: page } : 'drop';
  }
  if (free && !repeat && (key === 'g' || key === 'G')) return 'arm';
  return armedAt !== null ? 'drop' : 'pass';
}
