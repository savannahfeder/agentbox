// THE APP FROZE FOR ABOUT 7 SECONDS AS IT OPENED, READING THE CONNECTIONS FILE.
//
// The freeze log on the founder's Mac had one stall at start on 2026-11-28
// (6,766 ms) and one on 2026-11-30 (7,478 ms), both under createWindow, with
// the top stack `isEncryptionAvailable` <- `decrypt main/main.mts` <-
// `load main/connections/vault.mts` <- `read`. PostHog's app_health named
// `decrypt` as the longest freeze on two installs. safeStorage's sync calls
// wait on the Mac's keychain on the main thread; Electron 43's
// `decryptStringAsync` does not.
//
// So `read()` decrypts with the cipher's `decryptAsync` when it has one. If
// that throws, gives nothing or gives something that is not the file, it
// falls back to the sync decrypt, so a sign-in the async route cannot open is
// never read as lost (an empty read followed by a write would erase it).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectionVault } from '../main/connections/vault.mts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const key = crypto.randomBytes(32);
const seal = (text: string) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
};
const open = (b: Buffer) => {
  const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
};
const SAVED = { connections: { 'test-tracker': { tokens: { access: 'kept' } } } };

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-async-'));
  file = path.join(dir, 'connections.enc');
  fs.writeFileSync(file, seal(JSON.stringify(SAVED)));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function cipherWith(decryptAsync?: (b: Buffer) => Promise<string | null>) {
  const calls = { sync: 0, async: 0 };
  const cipher = {
    encrypt: (text: string) => seal(text),
    decrypt: (b: Buffer) => { calls.sync += 1; return open(b); },
    ...(decryptAsync ? { decryptAsync: (b: Buffer) => { calls.async += 1; return decryptAsync(b); } } : {}),
  };
  return { cipher, calls };
}

describe('reading the connections file does not hold the app', () => {
  it('reads with the async decrypt and never the one that waits on the keychain', async () => {
    const { cipher, calls } = cipherWith(async (b) => open(b));
    expect(await connectionVault({ file, cipher }).read()).toEqual(SAVED);
    expect(calls).toEqual({ sync: 0, async: 1 });
  });

  it('falls back to the sync decrypt when the async one throws, and the sign-in is still there', async () => {
    const { cipher, calls } = cipherWith(async () => { throw new Error('async encryptor not ready'); });
    expect(await connectionVault({ file, cipher }).read()).toEqual(SAVED);
    expect(calls).toEqual({ sync: 1, async: 1 });
  });

  it('falls back when the async one gives nothing', async () => {
    const { cipher, calls } = cipherWith(async () => null);
    expect(await connectionVault({ file, cipher }).read()).toEqual(SAVED);
    expect(calls.sync).toBe(1);
  });

  it('falls back when the async one gives something that is not the file', async () => {
    const { cipher, calls } = cipherWith(async () => '\u0000garbled');
    expect(await connectionVault({ file, cipher }).read()).toEqual(SAVED);
    expect(calls.sync).toBe(1);
  });

  it('a cipher with no async decrypt reads as it always did', async () => {
    const { cipher, calls } = cipherWith();
    expect(await connectionVault({ file, cipher }).read()).toEqual(SAVED);
    expect(calls).toEqual({ sync: 1, async: 0 });
  });

  it('a worker\'s start still reads at once, without waiting', () => {
    const { cipher, calls } = cipherWith(async (b) => open(b));
    expect(connectionVault({ file, cipher }).readNow()).toEqual(SAVED);
    expect(calls).toEqual({ sync: 1, async: 0 });
  });

  it('the app\'s keychain cipher offers the async decrypt from Electron', () => {
    const main = fs.readFileSync(path.join(root, 'main', 'main.mts'), 'utf8');
    const block = main.slice(main.indexOf('const connectionsKeychain'), main.indexOf('} : null;', main.indexOf('const connectionsKeychain')));
    expect(block).toMatch(/decryptAsync: async \(buf: Buffer\) =>/);
    expect(block).toMatch(/safeStorage\.isAsyncEncryptionAvailable\(\)/);
    expect(block).toMatch(/safeStorage\.decryptStringAsync\(buf\)\)\.result/);
  });
});
