// AN ASK YOU SENT IS NOT A SECOND ROW BESIDE YOUR THREAD (w-f702d60afe, round six, 2026-11-20).
//
// The PM tester asked Priya to review a thread and read In progress: "Two
// adjacent entries have the same title: PRIYA IS REVIEWING and NOTHING RUNNING
// PAYMENTS API." Then, once Priya handed it back: "It appeared under Done
// today with Reopen, even though Priya just handed it back". One was the
// thread, the other the task the ask sent her. The thread says all of it (who
// has it, and Back from Priya when it returns), so the task you sent stays off
// your In progress and Done. It is still in your conversation with them and in
// Tasks you gave on their page.
//
// sentAwayByMe (shared/thread-asks.mts) holds an ask you sent and, since w-f702d60afe 2026-11-21, a thread you handed over.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
const block = (start: string) => { const at = app.indexOf(start); return app.slice(at, app.indexOf('}, [', at)); };

describe('an ask you sent', () => {
  it('is kept out of In progress', () => {
    expect(block('const progress = useMemo(() => [')).toMatch(/if \(sentAwayByMe\(i, team\?\.me \?\? null\)\) return false;/);
  });
  // Round seven: the board still showed it, "Nothing running" beside "Theo is helping".
  it('is kept off the board', () => {
    expect(app).toMatch(/const boardItemsHere = useMemo\(\(\) => items\.filter\(\(i\) => !sentAwayByMe\(i, team\?\.me \?\? null\)\), \[items, team\?\.me\]\);/);
    expect(block('const boardArgs = useMemo(')).toMatch(/items: evBoard \? boardItems\(boardItemsHere, evBoard, teammateIdOf\) : boardItemsHere/);
  });
  // Photographed on Sam's copy: with the sent task gone from In progress the list
  // said "Nothing is running." while his thread was out with Theo. The thread is
  // the row, and it is in progress until it comes back.
  it('leaves your thread itself in In progress while it is out', () => {
    // Unless a note on it names you: then it is in Needs you (a-note-that-names-you-reaches-you-while-they-have-the-thread).
    expect(block('const progress = useMemo(() => [')).toMatch(/if \(askedOut\.has\(i\.id\) && i\.status !== 'done'\) return !callsForYou\(fileNewsFor\(i, team\?\.me \?\? null, \{ myName \}\)\);/);
  });
  it('is kept out of Done', () => {
    expect(block('const done = useMemo(() => {')).toMatch(/!sentAwayByMe\(i, team\?\.me \?\? null\)/);
  });
});
