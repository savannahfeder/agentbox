// TAGGING SOMEONE AGAIN SENDS THE THREAD BACK OUT (w-d4fd997910, 2026-11-23).
//
// Margaret answered Jordan's tag, and her answer held his thread in Needs you.
// Jordan wrote "@Margaret good idea, I added the March line. One last look?"
// and it reached her, but his thread stayed in Needs you reading "Answered":
// the old hold beat every open ask, the new one included. Found taking the
// pictures on two copies of the app on one stand-in team. A hold now beats
// only the asks made before it.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import { heldSinceBefore } from '../shared/answers.mts';

const held = { status: 'blocked', answer: 'Margaret handed this back.\n\nReads well.', wrote: { answer: { ts: 200, source: 'system', from: 'Margaret', teammate: 'margaret' }, status: { ts: 201, source: 'system' } } };

it('an ask made before her answer stays behind the hold', () => {
  expect(heldSinceBefore(held, 100)).toBe(true);
  expect(heldSinceBefore(held, 201)).toBe(true);
});

it('an ask made after her answer sends the thread back out', () => {
  expect(heldSinceBefore(held, 202)).toBe(false);
  expect(heldSinceBefore(held, 900)).toBe(false);
});

it('a thread not held is never held, whenever the ask was', () => {
  const replied = { ...held, status: 'open', wrote: { ...held.wrote, answer: { ts: 300, source: 'founder' }, status: { ts: 300, source: 'founder' } } };
  expect(heldSinceBefore(replied, 100)).toBe(false);
});

it('is what keeps a thread out of the asked-out set', () => {
  const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
  expect(app).toContain('return a && askIsOpen(r) && !(thread && heldSinceBefore(thread, r.wrote?.ask?.ts ?? r.createdAt ?? 0)) ? [a.thread] : [];');
});
