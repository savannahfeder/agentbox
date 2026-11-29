// TWO ANSWERS IN A ROW FROM A TEAMMATE BOTH READ AS THEIRS (w-d4fd997910).
//
// Round two of the team testers, both sides: Priya tagged Dana twice on one
// thread and Dana answered twice. Dana's second answer then showed "under You,
// marked To the agent and You asked", on her page and on Priya's. Measured on
// the testers' own shared thread: the stored line was right, and the thread's
// fold for an agent repeating itself (two messages in a row with the same
// first line keep it once) took "Dana handed this back." off the second, after
// which nothing could tell it was an answer. A person's words are never an
// agent repeating itself, so they are not folded; two agent messages still are.
import { describe, it, expect } from 'vitest';
import { itemThread } from '../renderer/src/item-thread.ts';
import { shownOnTheirThread } from '../renderer/src/threads/teammate-thread.ts';

const dana = { teammate: 'p-dana', name: 'Dana Whitfield' };
const back = (ts: number, asked: string, words: string) => ({ id: 'w-1', ts, source: 'system', uid: `l-${ts}`, patch: { answer: `Dana handed this back.\n\nPriya had asked: “${asked}”\n\n${words}`, from: dana } });
const agent = (ts: number, result: string) => ({ id: 'w-1', ts, source: 'agent', uid: `l-${ts}`, patch: { result } });
const said = (lines: unknown[]) => (itemThread(lines as never, [], null, { whole: true }).events as Array<{ kind?: string; text?: string; fromId?: string; says?: string; askKind?: string }>)
  .filter((e) => !e.kind && e.text);

describe('answers from a teammate one after another', () => {
  const lines = [
    agent(1, 'The checkout preview is saved.'),
    back(2, '@Dana does this read right?', '@Priya Yes, keep the order.'),
    back(3, '@Dana one more check at 390px?', '@Priya Checked, it fits.'),
  ];
  // Since w-9767199d02 a hand-back reaches the thread as the message itself, marked as a hand-back.
  it('keeps each one an answer, with its own words', () => {
    const answers = said(lines).filter((e) => e.fromId === 'p-dana');
    expect(answers.map((e) => [e.says, e.askKind, e.text])).toEqual([['hand-back', 'help', '@Priya Yes, keep the order.'], ['hand-back', 'help', '@Priya Checked, it fits.']]);
  });
  it('never turns the second into her words to the agent on her own page', () => {
    const hers = shownOnTheirThread(said(lines) as never, { me: 'p-dana', helping: false, owner: 'Priya' }) as Array<{ who?: string; says?: string; text?: string; asked?: string }>;
    expect(hers.filter((e) => e.says === 'to-agent')).toEqual([]);
    expect(hers.filter((e) => e.says === 'hand-back').map((e) => e.asked)).toEqual(['Priya asked: “@Dana does this read right?”', 'Priya asked: “@Dana one more check at 390px?”']);
  });
});
