// A RUN THAT ONLY SAYS "NO RESPONSE REQUESTED." TRIES ONCE MORE, THEN SAYS SO.
//
// 2026-11-23, a cloud run on "Tagging people to hand off tasks": both tool
// servers timed out connecting, the agent made no tool call and its whole
// answer was "No response requested." That line was written on the row as the
// answer and her reply was settled, so the thread looked finished while her
// three design notes went undone. Driven through the real methods the exit
// handler and a cloud turn's end call.

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Supervisor } from '../main/supervisor.mts';
import { Name } from '../shared/product-name.mjs';
import { endedOnANonAnswer, saysARunGotNowhere } from '../shared/spawn-trouble.mts';

const ITEM = {
  id: 'w-d4fd997910', product: 'agentbox-team', status: 'open', labels: ['founder'],
  title: 'Tagging people to hand off tasks',
  answer: 'Make these changes',
  wrote: { answer: { ts: 1_795_000_000_000, source: 'founder' } },
};
const ANSWER = ITEM.answer;

let sup; let written; let settled; let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'non-answer-'));
  written = []; settled = [];
  sup = new Supervisor(
    { storeRoot: root, maxConcurrentSessions: 3, authProfiles: ['default'] },
    {
      listItems: () => [ITEM],
      listProducts: () => [{ slug: 'agentbox-team', name: Name, dir: root }],
      readItem: () => ITEM,
      settleAnswer: (...a) => settled.push(a),
      recordSessionResult(product, id, patch) { written.push(patch); },
    },
    root,
  );
  sup._saveState = () => {};
  sup.storeMcpCommand = () => '/bin/agentbox-mcp.sh';
});

const mark = () => sup._handledAnswers.add(sup._answerKey(ITEM, ANSWER));
const nothing = (over = {}) => ({ engine: 'claude', tail: [], result: 'No response requested.', resultIsError: false, usedATool: false, sessionId: 's1', startedAt: Date.now() - 3_000, product: ITEM.product, itemId: ITEM.id, ...over });

describe('what counts as a run that answered nothing', () => {
  it('the reported line, and its near spellings, with no tool used', () => {
    for (const result of ['No response requested.', 'no response requested', '  No response needed.\n', 'Nothing to do.']) {
      expect(endedOnANonAnswer(nothing({ result }))).toBe(true);
    }
  });

  it('not once a tool was used, not an error, and not a real answer that mentions it', () => {
    expect(endedOnANonAnswer(nothing({ usedATool: true }))).toBe(false);
    expect(endedOnANonAnswer(nothing({ resultIsError: true }))).toBe(false);
    expect(endedOnANonAnswer(nothing({ result: 'No response requested from Margaret yet, so I left her row alone.' }))).toBe(false);
    expect(endedOnANonAnswer(nothing({ result: 'Done, the three changes are in.' }))).toBe(false);
    expect(endedOnANonAnswer(nothing({ result: null }))).toBe(false);
  });
});

describe('her reply, carried by a run that answered nothing', () => {
  it('is not written on the row as the answer', () => {
    expect(sup.closingMessageIsTheAnswer(nothing())).toBe(false);
    expect(sup.closingMessageIsTheAnswer(nothing({ result: 'Done, the three changes are in.' }))).toBe(true);
  });

  it('is started once more, quietly', () => {
    mark();
    expect(sup.settleDeliveryAndSay(ITEM, ANSWER, nothing(), null)).toBe('retrying');
    expect(sup._handledAnswers.has(sup._answerKey(ITEM, ANSWER))).toBe(false);
    expect(written).toEqual([]);
    expect(settled).toEqual([]);
  });

  it('and when the second run answers nothing too, the row says so and stays open for her', () => {
    mark(); sup.settleDeliveryAndSay(ITEM, ANSWER, nothing(), null);
    mark(); expect(sup.settleDeliveryAndSay(ITEM, ANSWER, nothing(), null)).toBe('given up');
    expect(written).toHaveLength(1);
    expect(written[0].status).toBe('open');
    expect(written[0].result).toMatch(/^Your reply did not reach this task\. Claude Code started twice/);
    expect(written[0].result).toContain('"No response requested."');
    expect(saysARunGotNowhere(written[0].result)).toBe(true);
    expect(settled).toEqual([]);
  });

  it('a run that did the work after one that answered nothing is delivered as usual', () => {
    mark(); sup.settleDeliveryAndSay(ITEM, ANSWER, nothing(), null);
    const answered = { ...ITEM, wrote: { ...ITEM.wrote, result: { ts: ITEM.wrote.answer.ts + 1_000, source: 'agent' } } };
    sup.store.readItem = () => answered;
    mark();
    expect(sup.settleDeliveryAndSay(answered, ANSWER, nothing({ usedATool: true, result: 'Done.' }), null)).toBe('delivered');
    expect(written).toEqual([]);
  });

  it('any other clean run that never reached the row still gets its three tries', () => {
    const silent = () => nothing({ result: 'I had a look at this.' });
    mark(); expect(sup.settleDeliveryAndSay(ITEM, ANSWER, silent(), null)).toBe('retrying');
    mark(); expect(sup.settleDeliveryAndSay(ITEM, ANSWER, silent(), null)).toBe('retrying');
  });
});

describe('a cloud turn that answered nothing', () => {
  it('does not wait for the next reply, so its try again is a fresh run with fresh tools', () => {
    expect(sup._mayWaitForNextReply(ITEM, nothing({ cloud: true }))).toBe(false);
    expect(sup._mayWaitForNextReply(ITEM, nothing({ cloud: true, result: 'Done, the three changes are in.' }))).toBe(true);
  });
});

describe('the held-thread limit', () => {
  it('counts a run that answered nothing as one that never began, even a slow cloud one', () => {
    const key = `${ITEM.product}:${ITEM.id}`;
    sup._noteHowTheRunStarted(ITEM, nothing({ cloud: true, startedAt: Date.now() - 5 * 60_000 }));
    expect(sup._deadStarts[key]).toHaveLength(1);
    sup._noteHowTheRunStarted(ITEM, nothing({ result: 'Done.', usedATool: true }));
    expect(sup._deadStarts[key]).toBeUndefined();
  });
});
