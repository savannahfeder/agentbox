// HER PAGE READS AS A PLAIN CONVERSATION (w-d4fd997910, the founder's notes on simple-4-margaret-replies-light-v2.png).
//
// Margaret, tagged on Jordan's thread, read: "Jordan's thread in Website" with
// his face, and right under it his face and name again over his opening
// message, which only repeated the title; a large gap under that; his tag in a
// bordered card; and his agent's options offered above her reply to him. The
// founder: "UI-wise this all looks pretty funky". Measured on two copies of the
// app on one stand-in team: the opening message was the title word for word,
// the gap was an empty scroll anchor's 22px plus the answer's 28px, and a
// person's name sat 27px right of the words under it, behind an 18px face.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import React, { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { withoutTitleEcho } from '../renderer/src/threads/teammate-thread.ts';
import { AskAsMessage, AskedBefore } from '../renderer/src/team/TagsSent.tsx';
import { Thread } from '../renderer/src/components/Thread.tsx';
import { TeamContext } from '../renderer/src/team/people.tsx';
globalThis.React = React;

const jordan = { id: 'p-jordan', name: 'Jordan Lee', email: '', avatarUrl: null };
const margaret = { id: 'p-margaret', name: 'Margaret Chen', email: '', avatarUrl: null };
const team = { me: margaret.id, byId: new Map([[jordan.id, jordan], [margaret.id, margaret]]), state: {}, products: new Map() };
const inTeam = (el: React.ReactElement) => renderToStaticMarkup(h(TeamContext.Provider, { value: team as never }, el));
const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');

describe('his opening message', () => {
  const said = (text: string, at = 1) => ({ at, who: 'it', text });
  it('is left out when it only says the title again', () => {
    expect(withoutTitleEcho([said('Write the launch email for the March pricing'), said('Done.', 2)], 'Write the launch email for the March pricing')).toEqual([said('Done.', 2)]);
    expect(withoutTitleEcho([said('  write the launch email\nfor the March pricing ')], 'Write the launch email for the March pricing')).toEqual([]);
  });
  it('stays when it says more than the title, or comes later', () => {
    const longer = said('Write the launch email for the March pricing. Keep it under 150 words.');
    expect(withoutTitleEcho([longer], 'Write the launch email for the March pricing')).toEqual([longer]);
    const later = [said('Draft it'), said('Write the launch email for the March pricing', 2)];
    expect(withoutTitleEcho(later, 'Write the launch email for the March pricing')).toEqual(later);
    expect(withoutTitleEcho([said('Anything')], '')).toEqual([said('Anything')]);
  });
  it('is what her page draws', () => {
    expect(page).toContain("const before = withoutTitleEcho(everyBefore, card.title ?? '');");
  });
});

describe('his tag on her page', () => {
  it('is his message, with his name and when he sent it, not a card', () => {
    const html = inTeam(h(AskAsMessage, { name: 'Jordan', at: Date.parse('2026-11-23T20:54:00'), words: '@Margaret can you read it?' }));
    expect(html).not.toContain('ask-bar');
    expect(html).toContain('msg-who person');
    expect(html).toMatch(/8:54pm/);
    expect(html).toContain('<span class="chat-at tag-at">@Margaret</span> can you read it?');
  });
  it('replaces the card for a tag; a review keeps it', () => {
    expect(page).toMatch(/shownAsk\.ask\?\.kind === 'help'\s*\? <>\{tagsShown\.map\(\(t\) => <AskAsMessage key=\{t\.id\} name=\{owner\}/);
  });
});

describe('a person in a thread', () => {
  it('is their name, in line with their words and as dark as You, with no face pushing it right', () => {
    const html = inTeam(h(Thread, { events: [{ at: 1, who: 'it', fromId: jordan.id, says: 'to-agent', text: 'Shorter please' }], name: 'Claude', md: (t: string) => t }));
    expect(html).toContain('<span class="msg-who person">Jordan</span>');
    expect(html).not.toContain('tm-av');
    expect(inTeam(h(AskedBefore, { answer: { asker: 'Jordan', asked: 'Can you read it?', words: '' } }))).toContain('<span class="msg-who person">Jordan</span>');
    // Her own answer on her own page is You, as his is on his.
    const mine = inTeam(h(Thread, { events: [{ at: 1, who: 'it', fromId: margaret.id, says: 'hand-back', askKind: 'help', text: '@Jordan reads well' }], name: 'Claude', md: (t: string) => t }));
    expect(mine).toContain('<span class="msg-who person">You</span>');
    const css = fs.readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8');
    expect(css).toContain('.msg-who.person { color: var(--text); font-weight: 600; }');
  });
});

describe('his agent\'s options', () => {
  it('are offered only while her box is for his agent, not while it is for him', () => {
    expect(page).toContain('const toThem = !!replyTo && goesBackTo(draft, replyTo);');
    expect(page).toContain('const options = helping && newest && !answered && !toThem ? parseOptions(newest.text) : [];');
  });
});

describe('the space between', () => {
  it('has no empty anchor\'s gap under a thread on her page, and stands her messages as far apart as the rest', () => {
    const css = fs.readFileSync(new URL('../renderer/src/threads/pages.css', import.meta.url), 'utf8');
    expect(css).toContain('.tp-thread .thread > div:last-child:empty { margin-top: -22px; }');
    expect(css).toContain('.tp-thread .thread.tp-asked { margin-top: 28px; }');
  });
});
