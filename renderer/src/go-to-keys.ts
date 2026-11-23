// PURE. G then a letter goes to a page, as in Superhuman, Linear and Gmail.
import { HOLDS_A_KEY } from './undo-window';

export type GoPage = 'home' | 'inbox' | 'progress' | 'later' | 'done' | 'groups' | 'files' | 'connections' | 'teammates';

/** The letter after G for each page: the page's own first letter, except Done, whose E closes a thread. */
export const GO_TO: Record<GoPage, string> = {
  home: 'H', inbox: 'I', progress: 'P', later: 'L', done: 'D', groups: 'G', files: 'F', connections: 'C', teammates: 'T',
};

// G on its own still finds a group, so it waits this long for a second letter.
export const GO_WAITS_MS = 800;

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
