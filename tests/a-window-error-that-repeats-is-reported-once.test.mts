// ONE WINDOW ERROR REPEATING SENT TENS OF THOUSANDS OF CRASH REPORTS.
//
// Measured in PostHog on 2026-11-30: 43,961 `crash_report` events in 48 hours,
// all but two of them one benign browser warning (a resize observer's loop
// note) from three installs, about one every four seconds from Nov 28 on. Each
// one was a file written to disk and an event sent, and the two real crashes
// that day were buried under them.
//
// The window hands every uncaught error to the main process, and the main
// process reported each one it was given. Now an error the window already
// reported in this run of the app is not reported again, and the run stops
// reporting window errors after a fixed number of different ones.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installCrashReports, reportFromRenderer, setTransport, type CrashPayload } from '../main/crash-report.mts';

let dir: string;
let took: CrashPayload[];
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbox-window-error-'));
  took = [];
  setTransport((payload) => { took.push(payload); return true; });
  installCrashReports({ appDir: process.cwd(), dir, version: '0.1.35' });
});
afterEach(() => {
  setTransport(null);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

const loopNote = { name: 'Error', message: 'ResizeObserver loop completed with undelivered notifications.', stack: '' };

describe('a window error that repeats', () => {
  it('is reported once however often the window sends it', () => {
    for (let i = 0; i < 500; i++) reportFromRenderer(loopNote);
    expect(took).toHaveLength(1);
    expect(took[0].kind).toBe('renderer-error');
  });

  it('still reports a different error after it', () => {
    reportFromRenderer(loopNote);
    reportFromRenderer(loopNote);
    reportFromRenderer({ name: 'TypeError', message: 'cannot read the wobble of nothing', stack: '' });
    expect(took.map((p) => (p.error as { message: string }).message)).toEqual([
      loopNote.message,
      'cannot read the wobble of nothing',
    ]);
  });

  it('counts the same message under another name as another error', () => {
    reportFromRenderer({ name: 'TypeError', message: 'same words', stack: '' });
    reportFromRenderer({ name: 'RangeError', message: 'same words', stack: '' });
    expect(took).toHaveLength(2);
  });

  it('stops after a fixed number of different errors in one run', () => {
    for (let i = 0; i < 500; i++) reportFromRenderer({ name: 'Error', message: `widget ${i} fell over`, stack: '' });
    expect(took.length).toBeGreaterThan(1);
    expect(took.length).toBeLessThanOrEqual(25);
  });

  it('reports it again in the next run of the app', () => {
    reportFromRenderer(loopNote);
    installCrashReports({ appDir: process.cwd(), dir, version: '0.1.35' });
    reportFromRenderer(loopNote);
    expect(took).toHaveLength(2);
  });
});
