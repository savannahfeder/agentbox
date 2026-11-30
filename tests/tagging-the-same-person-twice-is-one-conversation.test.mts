// TAGGING THE SAME PERSON TWICE IS ONE CONVERSATION (w-d4fd997910, rounds three and four of the team testers).
//
// Dana tagged Priya three times on one thread before Priya answered. Each tag
// opened its own ask: Priya's Needs you held "three identical Checkout failure
// states mockup rows", Dana's Tasks you gave listed "three identical reviews as
// separate tasks", and Priya's one answer closed only the ask it was sent on,
// so the other two stayed open and drew Dana's questions under Priya's answer
// ("her 3:28 reply is above my 3:27 message"). Measured on two copies of the
// app on one team, and here on two computers on the in-memory cloud.
//
// Now the open tags from one person on one thread are one conversation: one
// row, every question drawn in order, one answer that closes them all and
// comes back as one message carrying each question.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as disk from '../main/store/work-items.mts';
import { Store } from '../main/store.mts';
import { createMemoryCloud, signUpMemory, memoryBackend } from '../main/team/memory-cloud.mts';
import { createTeamService } from '../main/team/index.mts';
import { memorySession } from '../main/team/session.mts';
import { createAsks } from '../main/team/asks.mts';
import { askOnMe, asksOnMe, handedBackWords, readHandBack } from '../shared/thread-asks.mts';
import { GIVEN_TASK } from '../shared/team-rules.mts';
import { askedLines } from '../renderer/src/team/reply-tags.ts';
import { Thread } from '../renderer/src/components/Thread.tsx';
import { TeamContext } from '../renderer/src/team/people.tsx';
import { youWaitOn } from '../renderer/src/team/everything/place.ts';
globalThis.React = React;

async function aMac(cloud: unknown, personId: string, tellThread: unknown) {
  const storeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tag-twice-'));
  const accountRoot = path.join(storeRoot, 'accounts', 'a');
  fs.mkdirSync(path.join(accountRoot, 'api'), { recursive: true });
  fs.writeFileSync(path.join(accountRoot, 'api', 'project.json'), JSON.stringify({ schemaVersion: 1, id: 'api', name: 'Payments API', seenBy: 'team' }));
  const store = await new Store({ storeRoot, accountId: 'a', accountRoot, products: [] }).init();
  const service = createTeamService({ session: memorySession(() => memoryBackend(cloud as never, personId)), store, disk, accountRoot, stateFile: path.join(storeRoot, '.team-sync.json'), intervalMs: 3_600_000, tellThread } as never);
  return { personId, store, service };
}

describe('on two computers', () => {
  let cloud: ReturnType<typeof createMemoryCloud>, dana: Awaited<ReturnType<typeof aMac>>, priya: Awaited<ReturnType<typeof aMac>>, told: Array<{ text: string; hold?: boolean }>;
  beforeEach(async () => {
    disk._internals.forgetFolds();
    cloud = createMemoryCloud(); told = [];
    dana = await aMac(cloud, signUpMemory(cloud, { email: 'dana@cf.test', name: 'Dana Whitfield' }), (_slug: string, _id: string, o: { text: string; hold?: boolean }) => { told.push(o); });
    priya = await aMac(cloud, signUpMemory(cloud, { email: 'priya@cf.test', name: 'Priya Shah' }), vi.fn());
    await dana.service.signIn(); await dana.service.createTeam('Clinicflow');
    await dana.service.invite('priya@cf.test');
    await priya.service.signIn(); await priya.service.acceptInvite(dana.service.state().team.id);
  });
  afterEach(async () => { disk.setLineAuthor(null); for (const m of [dana, priya]) await m.service.signOut(); });
  const both = async (n = 3) => { for (let k = 0; k < n; k += 1) { await dana.service.syncNow(); await priya.service.syncNow(); } };
  const asksOnPriya = () => priya.store.listItems().filter((i) => (i as { ask?: unknown }).ask);

  async function taggedTwice() {
    disk.setLineAuthor(dana.personId);
    const t = dana.store.composeItem('api', { title: 'Checkout failure states', body: 'Draw them.' });
    await both();
    await dana.service.askTeammate({ product: 'api', id: t.id, to: priya.personId, kind: 'help', note: '@Priya does this read right?' });
    await both();
    await dana.service.askTeammate({ product: 'api', id: t.id, to: priya.personId, kind: 'help', note: '@Priya and at 390px?' });
    await both();
    return t;
  }

  it('one answer closes every open tag from that person on that thread', async () => {
    const t = await taggedTwice();
    expect(asksOnPriya().filter((i) => i.status !== 'done')).toHaveLength(2);
    const newest = askOnMe(asksOnPriya() as never, priya.personId, dana.personId, t.id)!;
    expect((newest as { ask: { note: string } }).ask.note).toBe('@Priya and at 390px?');
    disk.setLineAuthor(priya.personId);
    await priya.service.handBack({ product: (newest as { product: string }).product, id: newest.id, verdict: 'done', words: '@Dana Yes, and it fits.' });
    await both(); await both();
    expect(asksOnPriya().filter((i) => i.status !== 'done')).toEqual([]);
  });

  it('comes back as one message carrying both questions, in order, then the answer', async () => {
    const t = await taggedTwice();
    const newest = askOnMe(asksOnPriya() as never, priya.personId, dana.personId, t.id)!;
    disk.setLineAuthor(priya.personId);
    await priya.service.handBack({ product: (newest as { product: string }).product, id: newest.id, verdict: 'done', words: '@Dana Yes, and it fits.' });
    await both(); await both();
    const backs = told.filter((x) => x.hold);
    expect(backs).toHaveLength(1);
    const read = readHandBack(backs[0].text)!;
    expect(read.askedAll.map((a) => a.note)).toEqual(['@Priya does this read right?', '@Priya and at 390px?']);
    expect(read.words).toBe('@Dana Yes, and it fits.');
  });
});

describe('the asks on you', () => {
  const ask = (id: string, at: number, o: Record<string, unknown> = {}) => ({ id, product: 'dm', status: 'open', assignee: 'priya', createdBy: 'dana', createdAt: at, labels: [GIVEN_TASK], ask: { kind: 'help', owner: 'dana', thread: 'w-1', product: 'api', note: id }, wrote: { ask: { by: 'dana', ts: at } }, ...o });
  const rows = [ask('b', 20), ask('a', 10), ask('c', 30, { status: 'done', wrote: { ask: { by: 'dana', ts: 30 }, status: { by: 'priya', ts: 31 } } }), ask('other', 15, { ask: { kind: 'help', owner: 'dana', thread: 'w-2', product: 'api' } })];
  it('are every open tag from that person on that thread, oldest first', () => {
    expect(asksOnMe(rows as never, 'priya', 'dana', 'w-1').map((r) => r.id)).toEqual(['a', 'b']);
    expect(asksOnMe(rows as never, 'dana', 'dana', 'w-1')).toEqual([]);
  });
  it('are answered on the newest', () => {
    expect(askOnMe(rows as never, 'priya', 'dana', 'w-1')?.id).toBe('b');
    expect(askOnMe(rows as never, 'priya', 'dana', 'w-9')).toBeNull();
  });
});

describe('the answer on his thread', () => {
  it('carries each question once, oldest first', () => {
    const text = handedBackWords({ kind: 'help', name: 'Priya', verdict: 'done', words: '@Dana Yes.', asked: [{ by: 'Dana', note: 'Reads right?' }, { by: 'Dana', note: 'At 390px?' }] });
    expect(text).toBe('Priya handed this back.\n\nDana had asked: “Reads right?”\n\nDana had asked: “At 390px?”\n\n@Dana Yes.');
    const read = readHandBack(text)!;
    expect(read.asked).toEqual({ by: 'Dana', note: 'Reads right?' });
    expect(read.askedAll.map((a) => a.note)).toEqual(['Reads right?', 'At 390px?']);
    expect(read.words).toBe('@Dana Yes.');
    // One question reads as it always did.
    expect(readHandBack(handedBackWords({ kind: 'help', name: 'Priya', verdict: 'done', words: 'Yes.', asked: { by: 'Dana', note: 'Ok?' } }))!.askedAll).toEqual([{ by: 'Dana', note: 'Ok?' }]);
  });
  it('is drawn as each of your questions, then her answer', () => {
    expect(askedLines('You asked: “Reads right?”\n\nYou asked: “At 390px?”').map((a) => a.asked)).toEqual(['Reads right?', 'At 390px?']);
    expect(askedLines(undefined)).toEqual([]);
    const team = { me: 'dana', byId: new Map([['priya', { id: 'priya', name: 'Priya Shah', email: '', avatarUrl: null }]]), state: {}, products: new Map() };
    const html = renderToStaticMarkup(h(TeamContext.Provider, { value: team as never }, h(Thread, { events: [{ at: 50, who: 'it', fromId: 'priya', says: 'hand-back', askKind: 'help', asked: 'You asked: “Reads right?”\n\nYou asked: “At 390px?”', text: '@Dana Yes.' }], name: 'Claude', md: (t: string) => t } as never)));
    expect(html.indexOf('Reads right?')).toBeLessThan(html.indexOf('At 390px?'));
    expect(html.indexOf('At 390px?')).toBeLessThan(html.indexOf('@Dana'));
    expect(html.match(/asked-before/g)).toHaveLength(2);
  });
});

describe('carrying answers back', () => {
  const help = (id: string, at: number, closed: number, o: Record<string, unknown> = {}) => ({
    id, status: 'done', assignee: 'priya', createdBy: 'dana', createdAt: at, labels: [GIVEN_TASK], verdict: 'done',
    ask: { kind: 'help', owner: 'dana', thread: 'w-1', product: 'api', note: `note ${id}` },
    wrote: { ask: { by: 'dana', ts: at }, status: { by: 'priya', ts: closed }, verdict: { ts: closed } }, ...o,
  });
  const worded = (id: string, at: number, closed: number, words: string) => help(id, at, closed, { answer: words, wrote: { ask: { by: 'dana', ts: at }, status: { by: 'priya', ts: closed }, verdict: { ts: closed }, answer: { by: 'priya', ts: closed } } });
  const carrier = (rows: unknown[]) => {
    const said: string[] = [];
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'carry-')), 'asks.json');
    const asks = createAsks({
      file, me: () => 'dana', nameOf: (id: string) => (id === 'priya' ? 'Priya Shah' : 'Dana Whitfield'),
      products: () => [{ slug: 'dm', dir: '/dm', team: { direct: true } }, { slug: 'api', dir: '/api' }] as never,
      readRows: (dir: string) => (dir === '/dm' ? rows : [{ id: 'w-1', status: 'open' }]) as never,
      tell: (_p: string, _t: string, o: { text: string }) => { said.push(o.text); },
      putAway: () => {},
    } as never);
    return { said, asks, rows };
  };
  it('sends tags answered together as one message', () => {
    const { said, asks } = carrier([help('a', 10, 100), worded('b', 20, 101, 'Yes.')]);
    asks.carryBack();
    expect(said).toHaveLength(1);
    expect(readHandBack(said[0])!.askedAll.map((a) => a.note)).toEqual(['note a', 'note b']);
  });
  it('keeps two answers written at different times apart', () => {
    const { said, asks } = carrier([worded('a', 10, 100, 'First.'), worded('b', 20, 30_000, 'Second.')]);
    asks.carryBack();
    expect(said.map((t) => readHandBack(t)!.words)).toEqual(['First.', 'Second.']);
  });
  it('drops a tag closed with an answer it already carried, when it arrives late', () => {
    const rows: unknown[] = [worded('b', 20, 101, 'Yes.')];
    const { said, asks } = carrier(rows);
    asks.carryBack();
    rows.push(help('a', 10, 100));
    asks.carryBack();
    expect(said).toHaveLength(1);
  });
  it('still sends an answer with no words of its own on its own', () => {
    const { said, asks } = carrier([help('a', 10, 100)]);
    asks.carryBack();
    expect(said).toHaveLength(1);
  });
});

describe('her lists and yours', () => {
  const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
  it('show a thread you were tagged on several times once, as its newest tag', () => {
    expect(app).toMatch(/const olderTags = useMemo\(\(\) => \{/);
    expect(app).toContain('if (olderTags.has(i.id)) return false;');
    expect(app.match(/if \(olderTags\.has\(i\.id\)\) return false;/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it('list a thread you tagged someone on several times once under Tasks you gave', () => {
    const given = (id: string, at: number, thread = 'w-1') => ({ id, status: 'open', assignee: 'priya', createdBy: 'dana', createdAt: at, labels: [GIVEN_TASK], ask: { kind: 'help', owner: 'dana', thread, product: 'api' } });
    expect(youWaitOn([given('a', 10), given('b', 20), given('c', 15, 'w-2')] as never, 'dana', 'priya').map((r) => r.id).sort()).toEqual(['b', 'c']);
  });
  it('draws each open tag on her page, oldest first', () => {
    const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');
    expect(page).toContain('asksOnMe(rows, team?.me ?? null, personId, threadId)');
    expect(page).toMatch(/tagsShown\.map\(\(t\) => <AskAsMessage key=\{t\.id\}/);
  });
});
