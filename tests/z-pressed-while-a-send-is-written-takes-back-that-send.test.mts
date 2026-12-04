// Z PRESSED WHILE A SEND IS BEING WRITTEN TOOK BACK THE THING BEFORE IT.
//
// An action's undo entry went on the pile only once its write came back. A
// reply, a pick, a close, or a new thread takes a moment to write, and a Z in
// that moment found the previous action on top and took that back instead,
// often on another thread. Seen twice in one day in a fork of this app: send,
// Z at once, and the app returned to the thread before.
//
// So the place on the pile is held the moment the action starts, Z waits for
// the newest place to fill, and a place whose action wrote nothing is let go.
import { describe, it, expect } from 'vitest';
import { undoPile } from '../renderer/src/undo-pile.ts';

type Entry = { label: string; at?: number };

function later<T>() {
  let settle!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { settle = res; fail = rej; });
  return { promise, settle, fail };
}

describe('Z pressed while a send is written', () => {
  it('waits for that send and takes it back, not the action before it', async () => {
    const pile = undoPile<Entry>();
    await pile.holdFor(async () => ({ label: 'closed the first thread' }));
    const write = later<void>();
    const sending = pile.holdFor(async () => { await write.promise; return { label: 'sent the reply' }; });
    const z = pile.newest();
    write.settle();
    await sending;
    expect((await z)?.label).toBe('sent the reply');
  });

  it('a place held by hand waits the same way until it is filled', async () => {
    const pile = undoPile<Entry>();
    await pile.holdFor(async () => ({ label: 'closed the first thread' }));
    const spot = pile.hold();
    const z = pile.newest();
    spot.fill({ label: 'made a new thread' });
    expect((await z)?.label).toBe('made a new thread');
  });

  it('stops, rather than reaching past, when the action wrote nothing', async () => {
    const pile = undoPile<Entry>();
    await pile.holdFor(async () => ({ label: 'closed the first thread' }));
    const write = later<void>();
    const refused = pile.holdFor(async () => { await write.promise; return undefined; });
    const z = pile.newest();
    write.settle();
    await refused;
    expect(await z).toBeNull();
    // The next Z reaches the close, as it should once nothing is in the way.
    expect((await pile.newest())?.label).toBe('closed the first thread');
  });

  it('a write that throws lets its place go and keeps the throw', async () => {
    const pile = undoPile<Entry>();
    await pile.holdFor(async () => ({ label: 'closed the first thread' }));
    await expect(pile.holdFor(async () => { throw new Error('the store refused it'); })).rejects.toThrow('the store refused it');
    expect((await pile.newest())?.label).toBe('closed the first thread');
  });

  it('keeps the order the actions were taken in, not the order their writes finished', async () => {
    const pile = undoPile<Entry>();
    const slow = later<void>();
    const first = pile.holdFor(async () => { await slow.promise; return { label: 'first, slow to write' }; });
    await pile.holdFor(async () => ({ label: 'second, quick to write' }));
    slow.settle();
    await first;
    const top = await pile.newest();
    expect(top?.label).toBe('second, quick to write');
    pile.remove(top!);
    expect((await pile.newest())?.label).toBe('first, slow to write');
  });

  it('stamps an entry with when the action was taken, on the same object', async () => {
    const pile = undoPile<Entry>();
    const entry: Entry = { label: 'sent the reply' };
    const before = Date.now();
    await pile.holdFor(async () => entry);
    const top = await pile.newest();
    expect(top).toBe(entry);
    expect(top!.at).toBeGreaterThanOrEqual(before);
  });

  it('remove takes an entry off by identity, and putBack puts a failed undo back on top', async () => {
    const pile = undoPile<Entry>();
    const a = await pile.holdFor(async () => ({ label: 'a' }));
    const b = await pile.holdFor(async () => ({ label: 'b' }));
    expect(pile.remove(b!)).toBe(true);
    expect(pile.remove(b!)).toBe(false);
    expect((await pile.newest())?.label).toBe('a');
    pile.putBack(b!);
    expect((await pile.newest())?.label).toBe('b');
    expect(a!.label).toBe('a');
  });

  it('a place nobody fills does not hold Z for ever', async () => {
    const pile = undoPile<Entry>({ waitsAtMost: 20 });
    pile.hold();
    expect(await pile.newest()).toBe('still-writing');
  });

  it('with nothing done there is nothing to undo', async () => {
    expect(await undoPile<Entry>().newest()).toBeNull();
  });
});
