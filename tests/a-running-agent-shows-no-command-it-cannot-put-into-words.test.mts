// A RUNNING AGENT SHOWS NO COMMAND IT CANNOT PUT INTO WORDS (w-ae4dfe60bd).
//
// What broke: when the app had no words for a command, the line under a
// running thread printed it as typed ("Running export $(grep -v '^#' .env |
// xargs) && curl -s -H "Authorization: Bearer $POSTHOG_KEY"…"), and so did the
// step in the thread after it. Someone who is not a programmer reads that as
// something happening to their computer. Measured on one real run's log: 6 of
// 29 commands got words and the other 23 showed as typed. The words come from
// the app reading what ran, never from asking the agent to write more.
import { describe, expect, it } from 'vitest';
import { acpActivity, claudeActivity, codexActivity, currentActivity, type ActivitySession } from '../main/agent-activity.mts';
import { commandWork } from '../shared/work-lines.mts';
import { heldStepWord } from '../renderer/src/live-line.ts';
import { runNodes } from '../renderer/src/item-thread.ts';
import { activitySummary } from '../renderer/src/activity-summary.ts';

const POSTHOG = `cd ~/acme && export $(grep -v '^#' .env | xargs) && curl -s -H "Authorization: Bearer $POSTHOG_KEY" "https://us.posthog.com/api/projects/4821/query/" -d '{}' | python3 -c 'import json,sys; print(1)'`;
const JQ = `jq -r '.results[] | select(.[1] < 100) | .[0]' /tmp/signups.json | sort | uniq -c`;

const claudeRunning = (name: string, input: Record<string, unknown>) => {
  const session: ActivitySession = {};
  claudeActivity(session, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name, input }] } }));
  return currentActivity(session)[0];
};

describe('the line under a running thread', () => {
  it('says "Working" for a command it has no words for, and keeps the command behind it', () => {
    const step = claudeRunning('Bash', { command: JQ });
    expect(step.label).toBe('Running a command');
    expect(step.detail).toBe(JQ);
    expect(heldStepWord(step, undefined)).toBe('Working');
  });

  it('says it the same way for Codex and for the other harnesses', () => {
    const codex: ActivitySession = {};
    codexActivity(codex, 'item/started', { item: { id: 'c1', type: 'commandExecution', command: JQ, status: 'inProgress' } });
    expect(currentActivity(codex)[0].label).toBe('Running a command');
    const acp: ActivitySession = {};
    acpActivity(acp, 'agentbox/tool', { id: 'a1', kind: 'execute', detail: JQ, status: 'started' });
    expect(currentActivity(acp)[0].label).toBe('Running a command');
  });

  it('still says a command it knows in its own words', () => {
    const step = claudeRunning('Bash', { command: 'npm test -- signup 2>&1 | tail -20' });
    expect(heldStepWord(step, undefined)).toBe('Running the tests');
  });

  it('reads past the settings loaded in front of a command, and names the site it fetched', () => {
    expect(heldStepWord(claudeRunning('Bash', { command: POSTHOG }), undefined)).toBe('Fetching us.posthog.com');
  });

  it('names a search only when the pattern is words', () => {
    expect(claudeRunning('Grep', { pattern: 'EMAIL_PATTERN' }).label).toBe('Searching for EMAIL_PATTERN');
    expect(claudeRunning('Grep', { pattern: "^\\s*['a-z_]+:|name:" }).label).toBe('Searching the files');
    expect(commandWork('grep -rn "sign-up page" src')?.subject).toBe('sign-up page');
    expect(commandWork(`grep -n -E "^\\s*['a-z_]+:|name:" x.mts`)).toMatchObject({ verb: 'searched the files', subject: '' });
  });

  it('waits for memory without printing the command', () => {
    expect(heldStepWord(claudeRunning('Bash', { command: JQ }), 1000)).toBe('Waiting for memory to run a command');
  });
});

describe('the step in the thread afterwards', () => {
  const trace = (text: string) => ({ startedAt: new Date(2026, 10, 29, 10).getTime(), text });

  it('reads "Ran a command", with the whole command one press away', () => {
    const [step] = runNodes(trace(`10:00:01  [Bash] ${JQ}\n`)) as { verb: string; subject: string; full?: string }[];
    expect(step).toMatchObject({ verb: 'ran a command', subject: '', full: JQ });
    expect(activitySummary([step])).toBe('Ran a command');
  });

  it('says a script ran without printing its code, and keeps a script file\'s name', () => {
    expect(commandWork(`node -e "const re=/^[a-z]+$/; for (const e of ['a']) console.log(e, re.test(e))"`))
      .toMatchObject({ verb: 'ran a script', subject: '' });
    expect(commandWork('node scripts/scratch/measure.mjs')?.subject).toBe('measure.mjs');
  });

  it('leaves out the agent\'s to-do list, which is its own note and not a step', () => {
    expect(runNodes(trace('10:00:01  [TodoWrite] \n10:00:02  [Bash] npm test\n')).map((n) => ('verb' in n ? n.verb : 'said')))
      .toEqual(['ran the tests']);
  });
});
