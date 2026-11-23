// WHAT THE TEAMMATE YOU TAG SEES, AND HOW THEIR ANSWER COMES BACK (w-d4fd997910).
//
// Tagging "@Margaret can you check this?" in a reply made a help ask, and on her
// side it still read as one: "Jordan asked you to help", a "Hand back to Jordan"
// button beside a box that went to Jordan's agent, "Jordan asks for help" in her
// inbox, and "Margaret handed this back." heading her answer on his thread. The
// owner chose the plain version drawn on the real app: his words as his message,
// her reply starting with @Jordan going back to him, her answer reading as hers.
//
// Measured: the ask's card for a help ask and for a review (which keeps its
// words), her reply box with the tag and without it, her inbox and Home words,
// and a hand-back as he reads it, with words and without, a review, and a line
// that is not a hand-back at all.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import React, { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AskBar } from '../renderer/src/team/AskBar.tsx';
import { CommentBox } from '../renderer/src/threads/TeammateThread.tsx';
import { TeamContext } from '../renderer/src/team/people.tsx';
import { taskWords } from '../renderer/src/team/company.ts';
import { answerAsRead, goesBackTo } from '../renderer/src/team/reply-tags.ts';
import { GIVEN_TASK } from '../shared/team-rules.mts';
import { messageKind } from '../renderer/src/threads/message-kind.ts';
globalThis.React = React;

const jordan = { id: 'p-jordan', name: 'Jordan Lee', email: '', avatarUrl: null };
const margaret = { id: 'p-margaret', name: 'Margaret Chen', email: '', avatarUrl: null };
const team = { me: margaret.id, byId: new Map([[jordan.id, jordan], [margaret.id, margaret]]), state: {}, products: new Map() };
const inTeam = (el: React.ReactElement) => renderToStaticMarkup(h(TeamContext.Provider, { value: team as never }, el));
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const ask = (kind: 'help' | 'review', note: string) => ({ id: 't', product: 'dm', productName: '', createdAt: Date.parse('2026-11-23T09:25:00'), ask: { kind, owner: jordan.id, thread: 'w', product: 'website', note } });
const card = (kind: 'help' | 'review', note: string) => inTeam(h(AskBar, { task: ask(kind, note) as never, owner: jordan as never, className: 'handoff', answeredBelow: true, onHandBack: async () => true }));

describe('the message that tags her', () => {
  const html = card('help', '@Margaret can you check the headline on your phone?');
  it('reads as his message: his name and his words, with no kind of ask and no hand-back button', () => {
    expect(text(html)).toContain('Jordan');
    expect(text(html)).toContain('can you check the headline on your phone?');
    expect(text(html)).not.toMatch(/asked you to help|Hand back/);
  });
  it('wears the tag as a chip', () => {
    expect(html).toMatch(/<span class="chat-at tag-at">@Margaret<\/span>/);
  });
  it('leaves a review saying it is one', () => {
    expect(text(card('review', 'Is the copy right?'))).toContain('asked for your review');
  });
});

describe('her reply box', () => {
  const box = (draft: string, replyTo: typeof jordan | null = jordan) => text(inTeam(h(CommentBox, {
    owner: 'Jordan', helping: true, replyTo, draft, setDraft() {}, sending: false, onSend() {}, open: true, onOpen() {}, onFold() {},
  })));
  it('says it goes to him when she tags him', () => {
    expect(box('@Jordan looks good on my phone')).toContain('Send to Jordan');
    expect(box('@Jordan looks good on my phone')).not.toContain("Goes to Jordan's agent.");
  });
  it('still goes to his agent without the tag', () => {
    expect(box('make the headline shorter')).toContain("Goes to Jordan's agent.");
    expect(box('make the headline shorter')).not.toContain('Send to Jordan');
  });
  it('does not go back when nothing is asked of her', () => {
    expect(box('@Jordan hi', null)).not.toContain('Send to Jordan');
  });
  it('counts only a tag of him, as a whole word', () => {
    expect(goesBackTo('@Jordan yes', jordan)).toBe(true);
    expect(goesBackTo('@jordan yes', jordan)).toBe(true);
    expect(goesBackTo('@Jordans yes', jordan)).toBe(false);
    expect(goesBackTo('mail jordan@x.dev', jordan)).toBe(false);
    expect(goesBackTo('@Theo yes', jordan)).toBe(false);
    expect(goesBackTo('@Jordan yes', null)).toBe(false);
  });
  it('starts with the tag, and sends a tagged reply back to him', () => {
    const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');
    expect(page).toMatch(/tagWords\(replyTo\)/);
    expect(page).toMatch(/goesBackTo\(text, replyTo\)[\s\S]{0,200}handBack\('done', text\)/);
    expect(page).toMatch(/answeredBelow=\{reviewing \|\| helping \|\| !ask\}/);
  });
});

describe('her inbox and Home', () => {
  const product = { slug: 'dm', team: { direct: true, projectId: 'd1', people: [jordan.id, margaret.id] } };
  const row = (kind: 'help' | 'review') => ({ id: 'k', product: 'dm', labels: [GIVEN_TASK], status: 'open', assignee: margaret.id, createdBy: jordan.id, people: [jordan.id, margaret.id], ask: { kind, owner: jordan.id, thread: 'w', product: 'website' } });
  const words = (kind: 'help' | 'review') => taskWords(row(kind) as never, product as never, margaret.id, (id) => (id === jordan.id ? 'Jordan' : 'Margaret'))?.word;
  it('says he wrote to her, and a review still says it is one', () => {
    expect(words('help')).toBe('Jordan wrote to you');
    expect(words('review')).toBe('Jordan asks for a review');
  });
  it('says the same on Home', () => {
    const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
    expect(app).toMatch(/i\.ask\.kind === 'help' \? ' wrote to you' : ' asks for a review'/);
  });
});

describe('her answer on his thread', () => {
  it('reads as her reply under what he asked, not as a hand-back', () => {
    expect(answerAsRead('Margaret handed this back.\n\nYou asked: “@Margaret can you check it?”\n\n@Jordan looks good'))
      .toBe('> @Margaret can you check it?\n\n@Jordan looks good');
  });
  it('reads the same on her page, where the line names him', () => {
    expect(answerAsRead('You handed this back.\n\nJordan asked: “@Margaret can you check it?”\n\n@Jordan looks good'))
      .toBe('> @Margaret can you check it?\n\n@Jordan looks good');
  });
  it('quotes every line of what he asked', () => {
    expect(answerAsRead('Margaret handed this back.\n\nYou asked: “one\ntwo”\n\nDone.')).toBe('> one\n> two\n\nDone.');
  });
  it('is her words alone when nothing was asked in words', () => {
    expect(answerAsRead('Margaret handed this back.\n\nLooks good')).toBe('Looks good');
  });
  it('keeps the line when she sent no words, which is then all there is to say', () => {
    expect(answerAsRead('Margaret handed this back.')).toBe('Margaret handed this back.');
    expect(answerAsRead('Margaret handed this back.\n\nYou asked: “X”')).toBe('Margaret handed this back.\n\nYou asked: “X”');
  });
  it('is rewritten only where it is drawn, so it still reads as an answer to him and not "To the agent"', () => {
    const thread = fs.readFileSync(new URL('../renderer/src/components/Thread.tsx', import.meta.url), 'utf8');
    expect(thread).toMatch(/md\(helperOf\(e\) \? answerAsRead\(e\.text \?\? ''\) : e\.text \?\? ''\)/);
    const back = 'Margaret handed this back.\n\nYou asked: “@Margaret can you check it?”\n\n@Jordan looks good';
    expect(messageKind({ text: back }, { helper: true })).toBeNull();
    expect(messageKind({ text: 'make the headline shorter' }, { helper: true })?.word).toBe('To the agent');
  });
  it('leaves a review and anything that is not a hand-back as they are', () => {
    expect(answerAsRead('Theo reviewed this and it looks good.\n\nShip it')).toBe('Theo reviewed this and it looks good.\n\nShip it');
    expect(answerAsRead('The new hero is in.')).toBe('The new hero is in.');
  });
});
