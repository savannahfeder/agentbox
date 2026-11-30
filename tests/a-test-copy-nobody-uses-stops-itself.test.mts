// TEST COPIES OF THE APP OUTLIVED THE AGENTS THAT STARTED THEM, FOR DAYS.
//
// On 2026-11-29 the founder's 16 GB Mac had nine `node bin/agentbox.mjs`
// copies running under launchd, started on 24, 25 and 27 Nov by agents and
// subagents that had long finished; two of their task folders were already
// deleted. `footprint` put seven of them at 357 to 413 MB, about 2.9 GB in
// all, every hour of the 27th and 28th, when the memory log counted 324 and
// 307 short minutes. None had a window or a connection open. A test copy is
// started detached and without ZERO_ITEM on purpose (so its workers never
// write to a real thread), which is also why the leftovers sweep cannot tie
// it to a task and never stops it.
//
// So a test copy (AGENTBOX_NO_SYSTEM_WINDOWS, which only test harnesses set)
// stops itself once nothing has used it for two hours: no connection open, no
// request, no agent of its own running. A copy someone runs for real never
// does.

import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isTestCopy, stopWhenUnused, TEST_COPY_IDLE_MS } from '../main/test-copy-idle.mts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIN = 60_000;

function rig({ busy = () => false } = {}) {
  let now = 1_000_000;
  const server = new EventEmitter();
  let stopped = 0;
  const watch = stopWhenUnused({ server, busy: () => busy(), clock: () => now, onUnused: () => { stopped += 1; }, timer: false });
  const at = (ms: number) => { now += ms; watch.check(); };
  const connect = () => { const socket = new EventEmitter(); server.emit('connection', socket); return () => socket.emit('close'); };
  const request = () => server.emit('request');
  return { at, connect, request, stopped: () => stopped };
}

describe('a test copy nobody uses stops itself', () => {
  it('stops after two hours with no connection, no request and no agent', () => {
    const r = rig();
    r.at(TEST_COPY_IDLE_MS - MIN);
    expect(r.stopped()).toBe(0);
    r.at(MIN);
    expect(r.stopped()).toBe(1);
    r.at(TEST_COPY_IDLE_MS);
    expect(r.stopped()).toBe(1);
  });

  it('never stops while a window holds its connection open, however long', () => {
    const r = rig();
    r.connect();
    r.at(10 * TEST_COPY_IDLE_MS);
    expect(r.stopped()).toBe(0);
  });

  it('counts the two hours from the last window closing, not from the start', () => {
    const r = rig();
    const close = r.connect();
    r.at(3 * TEST_COPY_IDLE_MS);
    close();
    r.at(TEST_COPY_IDLE_MS - MIN);
    expect(r.stopped()).toBe(0);
    r.at(MIN);
    expect(r.stopped()).toBe(1);
  });

  it('counts from the last request', () => {
    const r = rig();
    r.at(TEST_COPY_IDLE_MS - MIN);
    r.request();
    r.at(TEST_COPY_IDLE_MS - MIN);
    expect(r.stopped()).toBe(0);
    r.at(MIN);
    expect(r.stopped()).toBe(1);
  });

  it('waits while one of its own agents runs, and counts from when it ended', () => {
    let running = true;
    const r = rig({ busy: () => running });
    r.at(5 * TEST_COPY_IDLE_MS);
    expect(r.stopped()).toBe(0);
    running = false;
    r.at(TEST_COPY_IDLE_MS - MIN);
    expect(r.stopped()).toBe(0);
    r.at(MIN);
    expect(r.stopped()).toBe(1);
  });

  it('is a test copy only when a test harness marked it', () => {
    expect(isTestCopy({ AGENTBOX_NO_SYSTEM_WINDOWS: '1' })).toBe(true);
    expect(isTestCopy({})).toBe(false);
    expect(isTestCopy({ AGENTBOX_NO_SYSTEM_WINDOWS: '' })).toBe(false);
  });

  it('the browser copy watches itself only when it is a test copy, and stops the way control-C does', () => {
    const bin = fs.readFileSync(path.join(root, 'bin', 'agentbox.mjs'), 'utf8');
    expect(bin).toMatch(/if \(isTestCopy\(\)\) stopWhenUnused\(\{/);
    expect(bin).toMatch(/busy: \(\) => booted\.supervisor\.sessions\.size > 0/);
    expect(bin).toMatch(/onUnused: \(\) => \{[\s\S]{0,300}process\.kill\(process\.pid, 'SIGTERM'\)/);
  });
});
