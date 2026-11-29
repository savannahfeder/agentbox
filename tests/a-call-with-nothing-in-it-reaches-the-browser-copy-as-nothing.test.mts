// Two power testers on 2026-11-29 opened Files in the browser copy and read
// "Nothing in Files yet" while ⌘K listed their files, and after a reload the
// page went empty again on the first change. Files reads fresh with no
// argument; the browser bridge sent that as JSON null, and the handler's
// `{ soon } = {}` defaults only a missing value, so it threw on null and the
// page drew the error as an empty list. Measured in a copy: the page said
// "Nothing in Files yet" from 1.1 s for the whole 20 s watched. The desktop
// passes a missing argument through as missing, so the browser door must too.
// 58 handlers in main/ipc.mts default their argument the same way.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { createServer, newToken } from '../main/serve.mts';

type Bridge = Record<string, (...a: unknown[]) => Promise<unknown>>;
let server: Server;
let bridge: Bridge;

beforeAll(async () => {
  const channels = new Map<string, (e: unknown, arg?: unknown) => unknown>([
    // Shaped as the real Files handler is.
    ['zero:files-place', async (_e: unknown, { soon }: { soon?: unknown } = {}) => ({ soon: soon ?? 'not asked' })],
    ['zero:snapshot', async (_e: unknown, arg?: unknown) => ({ got: arg === null ? 'null' : arg === undefined ? 'nothing' : arg })],
  ]);
  const token = newToken();
  server = createServer({ channels, token, dist: '/no-screen-here' } as unknown as Parameters<typeof createServer>[0]);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const g = globalThis as Record<string, unknown>;
  const store = new Map<string, string>();
  g.location = new URL(`${base}/?token=${token}`);
  g.history = { replaceState: (_s: unknown, _t: unknown, next: string) => { g.location = new URL(next); } };
  g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)) };
  const realFetch = globalThis.fetch;
  g.fetch = (input: string, init?: RequestInit) => realFetch(new URL(input, base), init);
  g.EventSource = class { constructor() {} };
  g.window = globalThis;
  const { installBrowserBridge } = await import('../renderer/src/browser-bridge.ts');
  expect(installBrowserBridge()).toBe(true);
  bridge = g.zero as Bridge;
});

afterAll(async () => {
  if (server) await new Promise((done) => server.close(done));
  for (const key of ['location', 'history', 'sessionStorage', 'EventSource', 'window', 'zero']) delete (globalThis as Record<string, unknown>)[key];
});

describe('a call from the browser copy with nothing in it', () => {
  it('reaches a handler that defaults its argument, as it does on the desktop', async () => {
    await expect(bridge.filesPlace()).resolves.toEqual({ soon: 'not asked' });
  });

  it('still carries what was asked when something was', async () => {
    await expect(bridge.filesPlace({ soon: true })).resolves.toEqual({ soon: true });
  });

  it('arrives as nothing, and a null sent on purpose arrives as null', async () => {
    await expect(bridge.snapshot()).resolves.toEqual({ got: 'nothing' });
    await expect(bridge.snapshot(null)).resolves.toEqual({ got: 'null' });
  });
});
