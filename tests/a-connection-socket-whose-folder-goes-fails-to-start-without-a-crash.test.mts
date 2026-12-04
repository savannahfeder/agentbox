// A CONNECTION SOCKET WHOSE FOLDER GOES AWAY FAILS TO START, IT DOES NOT CRASH.
//
// The broker set the socket's permissions inside the listening callback with
// chmodSync, outside the promise `listen` returns. When the temp folder was
// removed between the bind and that callback, the ENOENT was thrown with
// nothing to catch it: an uncaught exception in the app, and in a ship's test
// run it failed whichever file was running (measured 2026-11-29, two uncaught
// ENOENTs on chmod once each test file got its own temp folder, removed when
// the file ends). Now the start is refused and start.mts's catch reports it.
import { afterEach, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBroker } from '../main/connections/broker.mts';

const connections = { workingNow: () => [] };
const made: string[] = [];
const brokers: ReturnType<typeof createBroker>[] = [];
afterEach(async () => {
  while (brokers.length) await brokers.pop()!.stop();
  while (made.length) fs.rmSync(made.pop()!, { recursive: true, force: true });
});

function brokerIn(dir: string) {
  const b = createBroker({ connections, storeRoot: dir, socketPath: path.join(dir, 'c.sock'), proxyFile: '/app/mcp/connection-proxy.mts' });
  brokers.push(b);
  return b;
}

function freshDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conn-gone-'));
  made.push(dir);
  return dir;
}

it.skipIf(process.platform === 'win32')('refuses to start, rather than throws, when the folder is removed as it starts listening', async () => {
  const dir = freshDir();
  const uncaught: unknown[] = [];
  const note = (err: unknown) => { uncaught.push(err); };
  process.on('uncaughtException', note);
  try {
    const started = brokerIn(dir).listen();
    fs.rmSync(dir, { recursive: true, force: true });
    await expect(started).rejects.toThrow(/ENOENT/);
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    process.off('uncaughtException', note);
  }
  expect(uncaught).toEqual([]);
});

it.skipIf(process.platform === 'win32')('still starts, readable by its owner only, when the folder stays', async () => {
  const dir = freshDir();
  const b = brokerIn(dir);
  await b.listen();
  expect(fs.statSync(b.socketPath).mode & 0o777).toBe(0o600);
});
