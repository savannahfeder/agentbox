// A FINISHED CHANGE CAN BE SHIPPED EVEN WHEN THE AGENT ASKED SOMETHING ELSE
// (2026-11-16).
//
// On the QA box all four finished Claude threads left a change, wore the
// +/- chip, and had no Ship it or Discard anywhere: the app's own offer is drawn
// only when the agent offered nothing, and these agents had ended on "Implement
// clamp / Keep the stub" or "Merge into main / Leave unmerged". The strip stays
// the agent's. The thread's menu and ⌘K now carry the app's Ship and Discard
// whenever a change is waiting and the agent's options say nothing about it.
// Measured on rows shaped like the reported threads.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHIP_LABEL, shipOfferBeside, shipOfferLive } from '../renderer/src/ship-offer.ts';
import { threadMenuRows } from '../renderer/src/threads/ThreadMenu.tsx';
import { threadCommands } from '../renderer/src/thread-commands.ts';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const row = (options: string[], extra: Record<string, unknown> = {}) => ({
  status: 'open',
  labels: [],
  body: 'Add a clamp function.',
  result: `I added clamp() with a stub for the edge cases.\n\n## Options\n${options.map((o, i) => `${i + 1}. ${o}`).join('\n')}`,
  wrote: { body: { ts: 100 }, result: { ts: 400 } },
  ...extra,
});
const left = { change: true, running: false };

describe('a change waiting under an agent\'s question about something else', () => {
  it('is offered beside the agent\'s options, and the strip stays the agent\'s', () => {
    const item = row(['Implement clamp (recommended)', 'Keep the stub']);
    expect(shipOfferBeside(item, left)).toBe(true);
    expect(shipOfferLive(item, left)).toBe(false);
  });

  it('not when the agent already offers to ship, merge or throw it away', () => {
    for (const asked of [
      ['Ship it (recommended)', 'Change something first'],
      ['Merge into main (recommended)', 'Leave unmerged'],
      ['Commit it and ship (recommended)', 'Keep it as is'],
      ['Keep the change (recommended)', 'Discard the change'],
      ['Keep it on the branch'],
    ]) expect(shipOfferBeside(row(asked), left), asked.join(' / ')).toBe(false);
  });

  it('not when the agent asked nothing, since the strip itself offers it then', () => {
    const quiet = { ...row([]), result: 'Added clamp().' };
    expect(shipOfferLive(quiet, left)).toBe(true);
    expect(shipOfferBeside(quiet, left)).toBe(false);
  });

  it('not without a change, while it runs, once it is done or queued to ship', () => {
    const item = row(['Implement clamp (recommended)', 'Keep the stub']);
    expect(shipOfferBeside(item, { change: false, running: false })).toBe(false);
    expect(shipOfferBeside(item, { change: true, running: true })).toBe(false);
    expect(shipOfferBeside({ ...item, status: 'done' }, left)).toBe(false);
    expect(shipOfferBeside({ ...item, labels: [SHIP_LABEL] }, left)).toBe(false);
  });

  it('not once the person has answered the agent', () => {
    const item = row(['Implement clamp (recommended)', 'Keep the stub'], { answer: 'Option 1: Implement clamp', wrote: { body: { ts: 100 }, result: { ts: 400 }, answer: { ts: 500 } } });
    expect(shipOfferBeside(item, left)).toBe(false);
  });
});

describe('where it is drawn', () => {
  const offer = [{ n: 1, text: 'Ship it', recommended: true }, { n: 2, text: 'Discard the change', recommended: false }];

  it('the menu carries the offer\'s own words, above Mark done', () => {
    const rows = threadMenuRows({ change: false, terminal: null, finish: true, ship: offer });
    expect(rows.map((r) => [r.id, r.label])).toEqual([['ship', 'Ship it'], ['discard', 'Discard the change'], ['done', 'Mark done']]);
  });

  it('and ⌘K the same words', () => {
    const rows = threadCommands({ ship: offer });
    expect(rows.map((r) => r.label)).toEqual(['Ship it', 'Discard the change']);
    expect(rows.map((r) => r.does)).toEqual([{ act: 'ship-offer', option: offer[0] }, { act: 'ship-offer', option: offer[1] }]);
  });

  it('nothing when there is no offer', () => {
    expect(threadMenuRows({ change: false, terminal: null, finish: true }).map((r) => r.id)).toEqual(['done']);
    expect(threadCommands({})).toEqual([]);
  });

  it('a press answers with the offer\'s words, not as the agent\'s numbered option', () => {
    const app = read('renderer/src/App.tsx');
    expect(app).toMatch(/beside \? option\.text\.replace/);
  });
});
