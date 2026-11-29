// A NOTE THAT NAMES YOU REACHES YOU WHILE THEY HAVE THE THREAD (w-d4fd997910, round three of the team testers).
//
// Priya tagged Dana on her style note. Dana answered on the file, "Approved for the build handoff", a note
// naming Priya. Priya's row stayed under In progress reading Waiting on Dana, because a thread out with
// someone you tagged kept every note on it out of Needs you. A note that names you, or an approval, is
// meant for you; their other notes on your file still wait until they answer.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import { callsForYou, fileNewsFor } from '../shared/artifact-marks.mts';

const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
const row = (marks: Record<string, unknown>) => ({ createdBy: 'priya', artifacts: { notes: [], approvals: [], seen: {}, ...marks } });
const news = (marks: Record<string, unknown>) => fileNewsFor(row(marks) as never, 'priya', { myName: 'Priya Shah' });

it('a note naming you and an approval call for you', () => {
  expect(callsForYou(news({ notes: [{ id: 'n1', by: 'dana', ts: 5, file: 'style.md', text: 'Priya, approved for the build handoff?' }] }))).toBe(true);
  expect(callsForYou(news({ notes: [{ id: 'n1', by: 'dana', ts: 5, file: 'style.md', text: 'ok', mentions: ['priya'] }] }))).toBe(true);
  expect(callsForYou(news({ approvals: [{ by: 'dana', ts: 6, file: 'style.md' }] }))).toBe(true);
});

it('a note on your file that does not name you waits', () => {
  expect(news({ notes: [{ id: 'n1', by: 'dana', ts: 5, file: 'style.md', text: 'the grey is too light' }] })).toHaveLength(1);
  expect(callsForYou(news({ notes: [{ id: 'n1', by: 'dana', ts: 5, file: 'style.md', text: 'the grey is too light' }] }))).toBe(false);
  expect(callsForYou([])).toBe(false);
});

it('is what lets a thread out with someone into Needs you', () => {
  expect(app).toContain('if (askedOut.has(i.id) && !asking(i) && !callsForYou(fileNewsFor(i, team?.me ?? null, { myName }))) return false;');
  // And out of In progress, so it is not in two lists.
  expect(app).toContain("if (askedOut.has(i.id) && i.status !== 'done') return !callsForYou(fileNewsFor(i, team?.me ?? null, { myName }));");
});
