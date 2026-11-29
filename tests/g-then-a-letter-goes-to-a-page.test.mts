// G THEN A LETTER GOES TO A PAGE (w-e3ad11d8e3).
//
// Asked for as "like in superhuman we should def have shortcuts for going to
// pages. esp inbox", over a picture of ⌘K's Go to rows. Measured before the
// change: no key reached Home, Inbox, In progress, Groups, Files, Connections
// or Teammates; each was two clicks or ⌘K and a word. G alone already opened
// the group finder, so G now waits a moment for a letter and opens the finder
// only when none comes.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { boardColumnStart, goesToTab, goToKey, pageForKey, goKeyHint, GO_TO, GO_WAITS_MS } from '../renderer/src/go-to-keys';
import { Palette } from '../renderer/src/components/Palette';
import { StrayLetters, strayLetters, installStrayLetters } from '../renderer/src/stray-letters';

const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
const at = 1_000_000;

describe('what a key means to the go-to sequence', () => {
  const press = (key: string, o: { armedAt?: number | null; now?: number; free?: boolean; repeat?: boolean } = {}) =>
    goToKey({ armedAt: o.armedAt ?? null, key, now: o.now ?? at, free: o.free ?? true, repeat: o.repeat });

  it('G waits for a letter, capital or not', () => {
    expect(press('g')).toBe('arm');
    expect(press('G')).toBe('arm');
  });

  it('the letter after G goes to its page, inbox above all', () => {
    expect(press('i', { armedAt: at - 100 })).toEqual({ go: 'inbox' });
    expect(press('I', { armedAt: at - 100 })).toEqual({ go: 'inbox' });
    for (const [page, letter] of Object.entries(GO_TO)) expect(press(letter.toLowerCase(), { armedAt: at })).toEqual({ go: page });
  });

  it('G then G goes to Groups rather than waiting again', () => {
    expect(press('g', { armedAt: at - 100 })).toEqual({ go: 'groups' });
  });

  it('still goes at the edge of the wait, and not a moment after it', () => {
    expect(press('i', { armedAt: at - GO_WAITS_MS })).toEqual({ go: 'inbox' });
    expect(press('i', { armedAt: at - GO_WAITS_MS - 1 })).toBe('drop');
  });

  it('a letter that names no page ends the wait and does its own job', () => {
    for (const k of ['j', 'e', 'Enter', 'Escape', '1']) expect(press(k, { armedAt: at - 100 })).toBe('drop');
  });

  it('Shift on its way to a capital keeps G waiting', () => {
    expect(press('Shift', { armedAt: at - 100 })).toBe('pass');
  });

  it('starts nothing while typing, over a box, or with a key held down', () => {
    expect(press('g', { free: false })).toBe('pass');
    expect(press('g', { repeat: true })).toBe('pass');
    expect(press('i', { armedAt: at - 100, free: false })).toBe('drop');
  });

  it('every other key, with no G waiting, is left alone', () => {
    for (const k of ['i', 'h', 'j', 'Enter']) expect(press(k)).toBe('pass');
  });

  it('Later and Done are In progress with a team on, where they are its columns', () => {
    expect(goesToTab('later', { team: false })).toBe('snoozed');
    expect(goesToTab('done', { team: false })).toBe('done');
    expect(goesToTab('later', { team: true })).toBe('progress');
    expect(goesToTab('done', { team: true })).toBe('progress');
    expect(goesToTab('inbox', { team: true })).toBe('inbox');
    expect(goesToTab('files', { team: false })).toBeNull();
  });

  it('on the board, the first card of the column, counted the way J walks', () => {
    const col = (state: string, n: number, headers = 0) => ({ state, rows: [...Array(headers).fill({}), ...Array(n).fill({ item: {} })] });
    const board = [col('waiting', 3, 1), col('running', 2), col('scheduled', 0), col('done', 4, 2)];
    expect(boardColumnStart(board, 'inbox')).toBe(0);
    expect(boardColumnStart(board, 'progress')).toBe(3);
    expect(boardColumnStart(board, 'done')).toBe(5);
    expect(boardColumnStart(board, 'later')).toBeNull();
    expect(boardColumnStart(board, 'files')).toBeNull();
  });

  it('gives every page its own letter', () => {
    const letters = Object.values(GO_TO);
    expect(new Set(letters).size).toBe(letters.length);
    expect(pageForKey('x')).toBeNull();
  });
});

// Driven in the browser copy: G then I 120 ms apart did nothing, because the
// guard against typing into nothing took two different letters inside 250 ms
// for a sentence and dropped the I.
describe('a quick G then a letter is not taken for typing', () => {
  const loose = (key: string, now: number, s: StrayLetters) => s.decide({ key, inInput: false, chord: false, now, boxThere: false, openingThere: false });
  it('lets the page letter through however fast it follows', () => {
    const s = new StrayLetters();
    expect(loose('g', at, s)).toBe('shortcut');
    expect(loose('i', at + 60, s)).toBe('shortcut');
  });
  it('still drops a word that starts with G', () => {
    const s = new StrayLetters();
    loose('g', at, s);
    expect(loose('o', at + 80, s)).toBe('drop');
    expect(loose('i', at + 160, s)).toBe('drop');
  });
  it('drops the letters typed on after the page letter', () => {
    const s = new StrayLetters();
    loose('g', at, s);
    loose('i', at + 60, s);
    expect(loose('f', at + 120, s)).toBe('drop');
  });
  it('still drops a page letter in the middle of other typing', () => {
    const s = new StrayLetters();
    loose('a', at, s);
    loose('g', at + 60, s);
    expect(loose('i', at + 120, s)).toBe('drop');
  });
});

// Driven in the browser copy: ⌘K, "shortcuts", Enter, then G then I a second
// later did nothing. The letters typed into ⌘K made the next 1.5 s typing too.
describe('choosing a ⌘K row with Enter ends the typing', () => {
  let off: (() => void) | undefined;
  afterEach(() => { off?.(); vi.restoreAllMocks(); strayLetters.reset(); });
  const page = () => {
    const keydown: ((e: object) => void)[] = [];
    const win = {
      document: { querySelector: () => null },
      addEventListener: (t: string, fn: (e: object) => void) => { if (t === 'keydown') keydown.push(fn); },
      removeEventListener: () => {},
    };
    const press = (key: string, target: object) => {
      let stopped = false;
      for (const fn of keydown) fn({ key, target, metaKey: false, ctrlKey: false, altKey: false, preventDefault() {}, stopImmediatePropagation() { stopped = true; } });
      return !stopped;
    };
    return { win, press };
  };
  const box = (cls: string) => ({ tagName: 'INPUT', isContentEditable: false, matches: (s: string) => s === `.${cls}` });
  const body = { tagName: 'BODY' };

  it('G reaches the app a moment after Enter in ⌘K', () => {
    let now = 50_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { win, press } = page();
    off = installStrayLetters(win as unknown as Window);
    const palette = box('palette-input');
    for (const k of 'shortcuts') { press(k, palette); now += 60; }
    press('Enter', palette);
    now += 400;
    expect(press('g', body)).toBe(true);
  });

  it('but Enter in a reply box is a new line, and the letters after it are still typing', () => {
    let now = 50_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { win, press } = page();
    off = installStrayLetters(win as unknown as Window);
    const reply = box('dock-input');
    for (const k of 'hello') { press(k, reply); now += 60; }
    press('Enter', reply);
    now += 400;
    expect(press('g', body)).toBe(false);
  });
});

describe('the app answers it', () => {
  const HANDLER = app.indexOf('    const onKey = (e: KeyboardEvent) => {');
  const seq = app.indexOf('const goMeans = goToKey(', HANDLER);
  // Both testers pressed G then I on Settings > Shortcuts, reading the keys, and stayed there.
  it('above every page that keeps its own keys, Settings and the sign-in page included', () => {
    expect(seq).toBeGreaterThan(app.indexOf('if (signInGateRef.current) return;', HANDLER));
    for (const page of ['if (settingsOpen) return;', 'if (newProject) {', 'if (roomShown && e.key', 'if (teammatesShown && e.key', 'if (connectionsShown && e.key', 'if (filesShown && e.key', '      if (focused) {']) {
      expect(seq, page).toBeLessThan(app.indexOf(page, HANDLER));
    }
  });

  it('not while typing, over a card, with a modifier, or while letters are still going into a box', () => {
    const free = app.slice(seq, app.indexOf('});', seq));
    for (const gate of ['!inInput', '!newProject', '!roomsUi.dialogOpen', '!e.metaKey', '!e.ctrlKey', '!e.altKey', '!waitingKey.current', '!chatWaiting.current', 'typedIntoBoxAt.current >= STILL_TYPING_MS', 'nowhereAt.current >= STILL_TYPING_MS']) {
      expect(free, gate).toContain(gate);
    }
  });

  // A tester left a reply with Escape, pressed G then H, and the H went into the reply.
  it('with a reply box open and the caret out of it, as the other keys are', () => {
    expect(app.slice(seq, app.indexOf('});', seq))).toContain("(!modal || modal === 'reply')");
  });

  it('goes the way ⌘K goes, and only to pages that are there', () => {
    const go = app.slice(app.indexOf('const goToPage = (page: GoPage)'), app.indexOf('const goToPageNow'));
    for (const call of ["if (modal === 'reply') setModal(null);", 'setSettingsOpen(false); setSettingsPane(null);', 'const tab = goesToTab(page, { team: !!teamTabs });', 'openView(tab);', "if (homeOn) goHome();", 'if (roomsUi.live) roomsUi.openTab();', 'openFiles(null)', 'openConnectionsPage(null)', "if (teammatesUi.live) teammatesUi.go('team');"]) {
      expect(go, call).toContain(call);
    }
  });

  // A tester Shift-Tabbed to the sidebar's Codex button, pressed G then I, and Enter opened Codex settings.
  it('lets go of a button the keyboard was on, so Enter means the new page', () => {
    const go = app.slice(app.indexOf('const goToPage = (page: GoPage)'), app.indexOf('const goToPageNow'));
    expect(go).toContain('(document.activeElement as HTMLElement | null)?.blur?.();');
  });

  it('on the board, lands on the first card of the column it names', () => {
    const go = app.slice(app.indexOf('const goToPage = (page: GoPage)'), app.indexOf('const goToPageNow'));
    expect(go).toContain('const card = boardCols ? boardColumnStart(boardCols, page) : null;');
    expect(go).toContain('if (card !== null) setSelected(card);');
  });

  it('G alone still finds a group, or the chat search on Teammates, once no letter came', () => {
    const arm = app.slice(seq, app.indexOf("if (typeof goMeans === 'object')", seq));
    expect(arm).toContain("document.querySelector<HTMLInputElement>('.cx-search input')");
    expect(arm).toContain('roomsUi.findGroup');
    expect(arm).toContain('if (screenWas.current === screen) alone?.();');
    expect(arm).toContain('GO_WAITS_MS');
  });

  it('leaves no second G that would open the finder at once', () => {
    expect(app).not.toMatch(/e\.key === 'g' \|\| e\.key === 'G'/);
    expect(app).not.toContain("k === 'g' && roomsUi.findGroup");
  });
});

describe('⌘K shows the keys on its Go to rows', () => {
  const noop = () => {};
  const draw = (props = {}) => renderToStaticMarkup(createElement(Palette, {
    products: [], supervisorPaused: false, look: 'dark', onSetLook: noop, onOpenFilter: noop, onClearFilter: noop,
    onView: noop, onPause: noop, onResume: noop, onRankFirst: noop, onNewProject: noop, onNewThread: noop,
    onStanding: noop, onSettings: noop, onShortcuts: noop, keyHints: true, onSetKeyHints: noop,
    onFirstRun: noop, onTutorial: noop, onImportAgents: noop, onClose: noop, onCheckUpdate: noop, onFlipView: noop,
    findThreads: () => [], onHome: noop, onConnections: noop, roomsOn: true, onGroups: noop,
    teammates: [], onTeammates: noop, filePages: [{ id: 'all', title: 'Go to Files', run: noop }, { id: 'project-a', title: 'Files in A', run: noop }],
    typed: 'go to', ...props,
  }));
  const capsOf = (html: string, label: string) => {
    const row = html.split('class="palette-label">').find((r) => r.startsWith(`${label}<`)) ?? '';
    return [...row.slice(0, row.indexOf('</div>')).matchAll(/class="palette-key">([^<]+)</g)].map((m) => m[1]);
  };

  it('each page with its letter, G first', () => {
    const html = draw({ teamLayout: true });
    expect(capsOf(html, 'Go to Home')).toEqual(['G', 'H']);
    expect(capsOf(html, 'Go to Inbox')).toEqual(['G', 'I']);
    expect(capsOf(html, 'Go to In progress')).toEqual(['G', 'P']);
    expect(capsOf(html, 'Go to Groups')).toEqual(['G', 'G']);
    expect(capsOf(html, 'Go to Files')).toEqual(['G', 'F']);
    expect(capsOf(html, 'Go to Connections')).toEqual(['G', 'C']);
    expect(capsOf(html, 'Go to Teammates')).toEqual(['G', 'T']);
    expect(html).toContain('class="palette-then">then<');
  });

  it('Later and Done have theirs where they are pages', () => {
    const html = draw({ teamLayout: false });
    expect(capsOf(html, 'Go to Later')).toEqual(['G', 'L']);
    expect(capsOf(html, 'Go to Done')).toEqual(['G', 'D']);
  });

  it('a project’s files row has no key, since none goes there', () => {
    expect(capsOf(draw({ typed: 'files' }), 'Files in A')).toEqual([]);
  });

  it('a one-key row is still one cap', () => {
    expect(capsOf(draw({ typed: 'new thread' }), 'New thread')).toEqual(['N']);
    expect(goKeyHint('inbox')).toBe('G I');
  });
});
