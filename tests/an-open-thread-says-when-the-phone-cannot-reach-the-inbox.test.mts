// On native Android, a running thread left open with the network off kept
// counting "Thinking, 1m" with Stop and Reply ready and no notice, while
// search and the inbox said "Can't reach your inbox online." (QA session m29,
// 2026-11-25, 90 s offline in the emulator). The thread page never drew the
// status line.
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { phoneStatusLine } from '../renderer/src/phone-rows';
import { threadNotice } from '../mobile/src/lib/offline';

const now = Date.parse('2026-11-25T12:00:00Z');
const macSeen = now - 5_000;

it('says it cannot reach the inbox while the reads fail', () => {
  const status = phoneStatusLine({ error: 'Network request failed', fetchedAt: now - 120_000, macSeen }, now);
  expect(threadNotice(status, 0)).toBe("Can't reach your inbox online. This is how it was 2 minutes ago.");
});

it('says nothing once the inbox reads again', () => {
  const status = phoneStatusLine({ error: null, fetchedAt: now, macSeen }, now);
  expect(threadNotice(status, now)).toBeNull();
});

it('leaves the computer-away line to the inbox, where it already says what to do', () => {
  const status = phoneStatusLine({ error: null, fetchedAt: now, macSeen: now - 3_600_000 }, now);
  expect(status).not.toBeNull();
  expect(threadNotice(status, now)).toBeNull();
});

it('says nothing before the first read has come back', () => {
  expect(threadNotice(null, 0)).toBeNull();
});

it('draws the notice on the thread page with the one dismissible component', () => {
  const page = readFileSync(new URL('../mobile/src/app/thread/[product]/[id].tsx', import.meta.url), 'utf8');
  expect(page).toContain('<StatusNotice message={threadNotice(c.status, c.onlineAt)} />');
});
