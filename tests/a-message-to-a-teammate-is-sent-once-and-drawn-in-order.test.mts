// A MESSAGE TO A TEAMMATE IS SENT ONCE AND DRAWN IN ORDER (w-d4fd997910, round three of the team testers).
//
// "My 1:23 reply appears in the thread, and its full text is also in the box with Send to Priya enabled."
// The app froze while the answer was going; she left the thread and came back, and the box read its draft
// from storage, which the send only cleared once it finished. And "the new 1:09 reply appeared above my
// previous 1:06 reply": messages still out with someone were drawn newest first.
//
// Measured: the order two open messages are drawn in, and that both boxes forget the saved draft as the
// send starts and put it back only if the send fails.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import React, { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TagsSent } from '../renderer/src/team/TagsSent.tsx';
import { TeamContext } from '../renderer/src/team/people.tsx';
import { GIVEN_TASK } from '../shared/team-rules.mts';
globalThis.React = React;

const priya = { id: 'p-priya', name: 'Priya Shah', email: '', avatarUrl: null };
const dana = { id: 'p-dana', name: 'Dana Whitfield', email: '', avatarUrl: null };
const team = { me: dana.id, byId: new Map([[dana.id, dana], [priya.id, priya]]), state: {}, products: new Map() };
const ask = (at: number, note: string) => ({ id: `a${at}`, product: 'direct', assignee: priya.id, createdBy: dana.id, createdAt: at, status: 'open', labels: [GIVEN_TASK], ask: { kind: 'help', owner: dana.id, thread: 'w', product: 'web', note }, wrote: { ask: { by: dana.id, ts: at } } });

it('draws your messages still out with them oldest first', () => {
  const html = renderToStaticMarkup(h(TeamContext.Provider, { value: team as never },
    h(TagsSent, { item: { id: 'w', product: 'web' } as never, items: [ask(2000, '@Priya second'), ask(1000, '@Priya first'), ask(3000, '@Priya third')] as never })));
  expect(html.indexOf('first')).toBeLessThan(html.indexOf('second'));
  expect(html.indexOf('second')).toBeLessThan(html.indexOf('third'));
});

it('forgets the saved draft as the send starts, on both sides, and keeps it if the send fails', () => {
  const focus = fs.readFileSync(new URL('../renderer/src/components/Focus.tsx', import.meta.url), 'utf8');
  expect(focus).toMatch(/setSaving\(true\);\s*clearDraft\(item\);\s*const ok = await onTag\(tags\.tagged, said\)\.finally\(\(\) => setSaving\(false\)\);\s*if \(!ok\) \{ saveDraft\(item, text\); return; \}/);
  const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');
  expect(page).toMatch(/if \(!toAgent && goesBackTo\(text, replyTo\)\) \{\s*setSending\(true\);\s*saveDraft\(draftAt, ''\);[\s\S]{0,240}if \(!ok\) \{ saveDraft\(draftAt, draft\); return; \}/);
});

// Seen in the pictures, on her page: her answer sat 16px under the card that asked, and his first message 8px
// under the agent's answer, while the card stands 28px under it.
it('stands the messages on her page as far from the answer and the card as the card from the answer', () => {
  const css = fs.readFileSync(new URL('../renderer/src/threads/pages.css', import.meta.url), 'utf8');
  expect(css).toContain('.tp-thread .one-answer + .thread,\ndiv:has(> .ask-bar.handoff) + .thread { margin-top: 28px; }');
  expect(fs.readFileSync(new URL('../renderer/src/team/asks.css', import.meta.url), 'utf8')).toContain('.ask-bar:not(.ask-under) { margin: 28px 0 0;');
  const chat = fs.readFileSync(new URL('../renderer/src/team/chat.css', import.meta.url), 'utf8');
  expect(chat).toContain('.msg.asked-before { margin-bottom: 22px; }');
});
