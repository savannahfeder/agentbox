// SPACE SCROLLS AN OPEN THREAD A SCREEN AT A TIME.
//
// "I want agentbox to be keyboard only but I have to reach for my mouse to
// scroll on every thread" (w-5e1f79a14f). Nothing on an open thread scrolled
// it: Space fell through every branch of the window's key handler, and the
// browser's own scrolling went to whatever box was clicked last, usually the
// list behind the thread. The arrows were taken by the options strip.
//
// Space and ⇧Space are what a browser, Apple Mail and Superhuman use. The
// arrows scroll too when the thread offers no options, and PageUp, PageDown,
// Home and End do what they say.

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { aControlHasTheKeys, threadScrollKey, scrollTheThread } from '../renderer/src/thread-scroll-keys';
import { HER_GESTURES, KEYS_SCROLLED } from '../renderer/src/thread-bottom';
import { SHORTCUTS } from '../shared/shortcuts.mts';
import { capsOf, chordOf } from '../shared/key-caps.mts';

const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');

/** A thread box: 800px tall on screen, 5000px of thread. */
function box(top = 0, { height = 800, total = 5000 } = {}) {
  const heard: string[] = [];
  const b = {
    scrollTop: top,
    clientHeight: height,
    scrollHeight: total,
    went: null as number | null,
    heard,
    scrollTo({ top: t }: { top: number }) { b.went = t; },
    dispatchEvent(e: Event) { heard.push(e.type); return true; },
  };
  return b;
}

describe('which keys scroll the thread', () => {
  it('Space goes a screen down and ⇧Space a screen up', () => {
    expect(threadScrollKey({ key: ' ' })).toBe('PageDown');
    expect(threadScrollKey({ key: ' ', shift: true })).toBe('PageUp');
  });

  it('Space scrolls even with options offered, which the arrows walk instead', () => {
    expect(threadScrollKey({ key: ' ', hasOptions: true })).toBe('PageDown');
    expect(threadScrollKey({ key: 'ArrowDown', hasOptions: true })).toBeNull();
    expect(threadScrollKey({ key: 'ArrowUp', hasOptions: true })).toBeNull();
  });

  it('the arrows scroll a thread that offers no options', () => {
    expect(threadScrollKey({ key: 'ArrowDown' })).toBe('ArrowDown');
    expect(threadScrollKey({ key: 'ArrowUp' })).toBe('ArrowUp');
  });

  it('PageUp, PageDown, Home and End do what they say', () => {
    for (const key of ['PageUp', 'PageDown', 'Home', 'End']) expect(threadScrollKey({ key })).toBe(key);
  });

  it('a button the keyboard reached keeps Space, to press it', () => {
    expect(threadScrollKey({ key: ' ', onAControl: true })).toBeNull();
  });

  it('only a button the keyboard reached keeps Space; one a click left focused would be pressed twice', () => {
    const button = (matches: string[]) => ({ closest: () => ({ matches: (s: string) => matches.includes(s) }) });
    expect(aControlHasTheKeys(button([':focus-visible']) as unknown as EventTarget)).toBe(true);
    expect(aControlHasTheKeys(button([]) as unknown as EventTarget)).toBe(false);
    expect(aControlHasTheKeys(button([':focus-visible', '[data-clicked]']) as unknown as EventTarget)).toBe(false);
    expect(aControlHasTheKeys({ closest: () => null } as unknown as EventTarget)).toBe(false);
    expect(aControlHasTheKeys(null)).toBe(false);
  });

  it('letters, Enter and the sideways arrows are not scrolling', () => {
    for (const key of ['j', 'k', 'Enter', 'ArrowLeft', 'ArrowRight', 'Escape', '1']) expect(threadScrollKey({ key })).toBeNull();
  });
});

describe('how far it goes', () => {
  it('a screen less two lines, so the last lines read stay in sight', () => {
    const b = box(1000);
    expect(scrollTheThread(b, { key: ' ' }, 0)).toBe(true);
    expect(b.went).toBe(1000 + 800 - 80);
  });

  it('⇧Space at the top stays at the top, and Space at the end stays at the end', () => {
    const top = box(0);
    scrollTheThread(top, { key: ' ', shift: true }, 0);
    expect(top.went).toBe(0);
    const end = box(4200);
    scrollTheThread(end, { key: ' ' }, 0);
    expect(end.went).toBe(4200);
  });

  it('End goes to the very end and Home to the top', () => {
    const b = box(1000);
    scrollTheThread(b, { key: 'End' }, 0);
    expect(b.went).toBe(4200);
    scrollTheThread(b, { key: 'Home' }, 10_000);
    expect(b.went).toBe(0);
  });

  it('two quick presses go two screens, not one and a bit of a glide', () => {
    const b = box(0);
    scrollTheThread(b, { key: ' ' }, 0);
    // The glide has only got part of the way when the second press lands.
    b.scrollTop = 300;
    scrollTheThread(b, { key: ' ' }, 100);
    expect(b.went).toBe(720 * 2);
  });

  it('a press long after the last one starts from where the thread is', () => {
    const b = box(0);
    scrollTheThread(b, { key: ' ' }, 0);
    b.scrollTop = 2000;
    scrollTheThread(b, { key: ' ' }, 5000);
    expect(b.went).toBe(2720);
  });

  // A made-up keydown was tried first: every capture listener on the way to the
  // box heard it too, and the stray-letter one threw reading its missing key.
  it('tells the box it was the person, under a name no key listener answers', () => {
    const b = box(4200);
    scrollTheThread(b, { key: ' ', shift: true }, 0);
    expect(b.heard).toEqual([KEYS_SCROLLED]);
    expect(KEYS_SCROLLED).not.toBe('keydown');
  });

  it('every hold on a thread box lets go when the keys scroll it', () => {
    expect(HER_GESTURES).toContain(KEYS_SCROLLED);
    const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
    expect(read('renderer/src/components/Focus.tsx')).toContain('const HERS = HER_GESTURES;');
    expect(read('renderer/src/thread-bottom.ts')).toContain('const HERS = HER_GESTURES;');
    expect(read('renderer/src/threads/TeammateThread.tsx')).toContain("'touchstart', KEYS_SCROLLED]) pane.addEventListener");
  });

  it('does nothing without a box or for a key that is not scrolling', () => {
    expect(scrollTheThread(null, { key: ' ' }, 0)).toBe(false);
    const b = box(0);
    expect(scrollTheThread(b, { key: 'j' }, 0)).toBe(false);
    expect(b.went).toBeNull();
    expect(b.heard).toEqual([]);
  });
});

describe('the app hands these keys to the thread on screen', () => {
  const focused = app.slice(app.indexOf('      if (focused) {'), app.indexOf('      if (openCard && teamShown) {'));
  const card = app.slice(app.indexOf('      if (openCard && teamShown) {'), app.indexOf('      switch (e.key) {'));

  it('on a thread of your own, after the arrows have had their turn at the options', () => {
    const scroll = focused.indexOf('scrollTheThread(');
    expect(scroll).toBeGreaterThan(-1);
    expect(scroll).toBeGreaterThan(focused.indexOf("e.key === 'ArrowUp' && opts.length"));
    expect(focused).toContain('threadPane(focused.id)');
  });

  it('on a teammate’s thread', () => {
    expect(card).toContain('scrollTheThread(');
    expect(card).toContain('threadPane(openCard.threadId)');
  });
});

describe('the shortcuts page says so', () => {
  const opened = SHORTCUTS.find((g) => g.label === 'In a task you have opened')!;
  it('lists Space and ⇧Space', () => {
    expect(opened.keys.some((k) => k.keys.includes('Space') && k.keys.includes('⇧Space'))).toBe(true);
  });

  it('draws Space as one cap on either keyboard', () => {
    expect(capsOf('Space')).toEqual(['Space']);
    expect(capsOf('Space', false)).toEqual(['Space']);
    expect(chordOf('⇧Space')).toBe('⇧Space');
    expect(chordOf('⇧Space', false)).toBe('Shift+Space');
  });
});
