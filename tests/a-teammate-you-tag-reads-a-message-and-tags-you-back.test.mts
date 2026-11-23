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
import { askedAtFor, withWhom, goesBackTo, splitAnswer, withoutAsked, wordsBeyondTags } from '../renderer/src/team/reply-tags.ts';
import { ItemsContext } from '../renderer/src/items-context.ts';
import { AskedBefore } from '../renderer/src/team/TagsSent.tsx';
import { Thread } from '../renderer/src/components/Thread.tsx';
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
  // Round two, both testers: "The box is labeled Write to Dana's agent while the button says Send to Dana."
  it('is labelled as a reply to him while it tags him', () => {
    const html = (draft: string) => inTeam(h(CommentBox, { owner: 'Jordan', helping: true, replyTo: jordan, draft, setDraft() {}, sending: false, onSend() {}, open: true, onOpen() {}, onFold() {} }));
    expect(html('@Jordan looks good')).toContain('aria-label="Reply to Jordan"');
    expect(html('make the headline shorter')).toContain('aria-label="Write to Jordan&#x27;s agent"');
  });
  it('still goes to his agent without the tag', () => {
    expect(box('make the headline shorter')).toContain("Goes to Jordan's agent.");
    expect(box('make the headline shorter')).not.toContain('Send to Jordan');
  });
  it('does not go back when nothing is asked of her', () => {
    expect(box('@Jordan hi', null)).not.toContain('Send to Jordan');
  });
  // Round two: her words went nowhere after a preview closed, and Send posted "only @Priya".
  it('sends nothing that is only the tag', () => {
    const html = (draft: string) => inTeam(h(CommentBox, { owner: 'Jordan', helping: true, replyTo: jordan, draft, setDraft() {}, sending: false, onSend() {}, open: true, onOpen() {}, onFold() {} }));
    expect(html('@Jordan ')).toMatch(/<button type="submit" class="dock-send" disabled=""/);
    expect(html('@Jordan yes')).not.toMatch(/<button type="submit" class="dock-send" disabled=""/);
    expect(wordsBeyondTags('@Jordan  ', [jordan])).toBe('');
    expect(wordsBeyondTags('@Jordan yes, ship it', [jordan])).toBe('yes, ship it');
    expect(wordsBeyondTags('thanks @Jordan', [jordan])).toBe('thanks');
    const focus = fs.readFileSync(new URL('../renderer/src/components/Focus.tsx', import.meta.url), 'utf8');
    expect(focus).toMatch(/const bareTag = tagging && !wordsBeyondTags\(text, tags\.tagged\);/);
    expect(focus).toMatch(/disabled=\{!hasDraft \|\| saving \|\| bareTag\}/);
  });
  // Round two: "Priya tagged me again but checkout reply says it goes to her agent." The box started with the tag once a thread.
  it('starts with the tag again for each new tag', () => {
    const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');
    expect(page).toMatch(/const startedFor = ask\?\.id \?\? threadId;\s*if \(!replyTo \|\| startedWith\.current === startedFor\) return;/);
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
  // Round one of the team testers: with his words quoted inside her message, "my note and Dana's reply
  // read as one message from Dana". So what he asked is his message, and her answer hers, under it.
  it('splits into what he asked, who asked it, and her words', () => {
    expect(splitAnswer('Margaret handed this back.\n\nYou asked: “@Margaret can you check it?”\n\n@Jordan looks good'))
      .toEqual({ asker: 'You', asked: '@Margaret can you check it?', words: '@Jordan looks good' });
  });
  it('names him on her page, where the line says who asked', () => {
    expect(splitAnswer('You handed this back.\n\nJordan asked: “@Margaret can you check it?”\n\n@Jordan looks good'))
      .toEqual({ asker: 'Jordan', asked: '@Margaret can you check it?', words: '@Jordan looks good' });
  });
  it('keeps every line of what he asked', () => {
    expect(splitAnswer('Margaret handed this back.\n\nYou asked: “one\ntwo”\n\nDone.')?.asked).toBe('one\ntwo');
  });
  it('is her words alone when nothing was asked in words', () => {
    expect(splitAnswer('Margaret handed this back.\n\nLooks good')).toEqual({ asker: null, asked: null, words: 'Looks good' });
  });
  it('is nothing to split when she sent no words, so the stored line is drawn', () => {
    expect(splitAnswer('Margaret handed this back.')).toBeNull();
    expect(splitAnswer('Margaret handed this back.\n\nYou asked: “X”')).toBeNull();
  });
  it('leaves a review and anything that is not a hand-back alone', () => {
    expect(splitAnswer('Theo reviewed this and it looks good.\n\nShip it')).toBeNull();
    expect(splitAnswer('The new hero is in.')).toBeNull();
  });
  it('does not repeat what was asked under the message that asked it', () => {
    expect(withoutAsked('You handed this back.\n\nJordan asked: “X”\n\nYes')).toBe('You handed this back.\n\nYes');
    expect(withoutAsked('The new hero is in.')).toBe('The new hero is in.');
    const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');
    expect(page).toMatch(/const underAsk = [^\n]*withoutAsked\(/);
  });
  it('is split only where it is drawn, so it still reads as an answer to him and not "To the agent"', () => {
    const thread = fs.readFileSync(new URL('../renderer/src/components/Thread.tsx', import.meta.url), 'utf8');
    expect(thread).toMatch(/helperOf\(e\) && <AskedBefore answer=\{splitAnswer\(e\.text \?\? ''\)\} helper=\{helperOf\(e\)\?\.id \?\? null\} before=\{e\.at\} \/>/);
    expect(thread).toMatch(/typedParts\(helperOf\(e\) \? splitAnswer\(e\.text \?\? ''\)\?\.words \?\? e\.text \?\? '' : e\.text \?\? ''\)/);
    const back = 'Margaret handed this back.\n\nYou asked: “@Margaret can you check it?”\n\n@Jordan looks good';
    expect(messageKind({ text: back }, { helper: true })).toBeNull();
    expect(messageKind({ text: 'make the headline shorter' }, { helper: true })?.word).toBe('To the agent');
  });
  it('draws what he asked as his: You to him, his name and face to her', () => {
    const asked = (asker: string) => text(inTeam(h(AskedBefore, { answer: { asker, asked: '@Margaret can you check it?', words: 'x' } })));
    expect(asked('You')).toBe('You@Margaret can you check it?');
    expect(asked('Jordan')).toBe('JLJordan@Margaret can you check it?');
    expect(renderToStaticMarkup(h(AskedBefore, { answer: null }))).toBe('');
  });
  // Seen in the pictures: every message on his thread had its time but this one.
  it('gives what he asked the time he sent it', () => {
    const row = (assignee: string, createdAt: number, note: string) => ({ assignee, createdAt, ask: { kind: 'help', note } });
    const rows = [row(margaret.id, 10, 'check it'), row(margaret.id, 50, 'check it'), row(margaret.id, 90, 'check it'), row(jordan.id, 55, 'check it'), row(margaret.id, 52, 'other')];
    expect(askedAtFor(rows, ' check it', margaret.id, 60)).toBe(50);
    expect(askedAtFor(rows, 'check it', margaret.id, 5)).toBeNull();
    expect(askedAtFor(rows, 'never sent', margaret.id, 60)).toBeNull();
    expect(askedAtFor(rows, 'check it', null, 60)).toBeNull();
    const at = Date.parse('2026-11-23T09:25:00');
    const html = inTeam(h(ItemsContext.Provider, { value: [row(margaret.id, at, '@Margaret can you check it?')] as never },
      h(AskedBefore, { answer: { asker: 'You', asked: '@Margaret can you check it?', words: 'x' }, helper: margaret.id, before: at + 60_000 })));
    expect(text(html)).toMatch(/^You.*9:25am@Margaret can you check it\?$/);
  });
  // Round one: Priya opened Dana's answer and pressed Reply: "The box is empty and says What should the
  // agent do next? I held off sending until I picked Dana again." Her own box starts with the tag, so his does.
  it('starts his reply box with her tag while her answer is the newest thing on his thread', () => {
    const focus = fs.readFileSync(new URL('../renderer/src/components/Focus.tsx', import.meta.url), 'utf8');
    expect(focus).toMatch(/const back = tagPeople\?\.find\(\(p\) => p\.id === them\);[\s\S]{0,60}setText\(tagWords\(back\)\)/);
  });
  // Round three, nine times: after "Send to Dana" the header said Waiting on Dana and the folded box "Reply GPT-6.2-Sol",
  // so "I cannot tell from the button who would get my next note". While she has it, the box starts with her tag too.
  it('is with the teammate who answered last, else the one who has your tag', () => {
    const helpAsk = (to: string, at: number, open = true) => ({ id: `a${at}`, assignee: to, createdBy: jordan.id, createdAt: at, status: open ? 'open' : 'done', labels: [GIVEN_TASK], ask: { kind: 'help', owner: jordan.id, thread: 'w', product: 'website' }, wrote: { ask: { by: jordan.id, ts: at }, ...(open ? {} : { status: { ts: at + 5 } }) } });
    const thread = { id: 'w', product: 'website', status: 'open', answer: 'Done.', wrote: { result: { ts: 10 } } };
    expect(withWhom(thread, [], jordan.id)).toBeNull();
    expect(withWhom(thread, [helpAsk(margaret.id, 20)], jordan.id)).toBe(margaret.id);
    expect(withWhom(thread, [helpAsk(margaret.id, 20), helpAsk('p-dana', 30)], jordan.id)).toBe('p-dana');
    expect(withWhom(thread, [helpAsk(margaret.id, 20, false)], jordan.id)).toBeNull();
    expect(withWhom(thread, [helpAsk(margaret.id, 20)], margaret.id)).toBeNull();
    const back = { ...thread, status: 'blocked', answer: 'Margaret handed this back.\n\nLooks good', wrote: { answer: { ts: 40, source: 'system', teammate: margaret.id }, status: { ts: 41, source: 'system' } } };
    expect(withWhom(back, [helpAsk(margaret.id, 20, false)], jordan.id)).toBe(margaret.id);
    // A review's verdict is not a tag's answer.
    expect(withWhom({ ...back, answer: 'Margaret reviewed this and it looks good.' }, [], jordan.id)).toBeNull();
  });
  // Round two, both testers: the answer landed with the box open and it stayed a box for the agent, and folded
  // it read "Reply… GPT-6.2-Sol", so "the payment thread points my reply at Codex".
  it('starts with her tag even when her answer lands while his box is open, and folded says so', () => {
    const focus = fs.readFileSync(new URL('../renderer/src/components/Focus.tsx', import.meta.url), 'utf8');
    expect(focus).toMatch(/setText\(tagWords\(back\)\);[\s\S]{0,120}\}, \[item\.product, item\.id, them, lastSaid\]\)/);
    // Each message either way starts it again, though it is with the same person: a second tag, a second answer.
    expect(focus).toMatch(/const lastSaid = them \? `\$\{Math\.max\(0, \.\.\.asksOnThread\(items, me, item\.id\)\.map\(\(a\) => a\.at\)\)\}:\$\{item\.wrote\?\.answer\?\.ts \?\? 0\}` : '';/);
    expect(focus).toMatch(/if \(!said\.draft && withThem\) return \{ \.\.\.said, text: `Reply to \$\{withThem\.name\}…` \};/);
    expect(focus).toMatch(/\{modelWord && \(folded\.draft \|\| !withThem\) && \(/);
    // Round four: behind Search the folded box read "@Dana" over "GPT-6.2-Sol". Their tag alone is no draft.
    expect(focus).toMatch(/const onlyTheirTag = !!withThem && draft\.trim\(\) === tagWords\(withThem\)\.trim\(\);\s*const said = foldedReply\(onlyTheirTag \? '' : draft,/);
  });
  // Round two: "The panel leads with Priya can write to your agent until they reply to you. I was trying to ask Priya directly."
  it('says in the header\'s panel that she has his message, not what she can do with his agent', () => {
    const line = fs.readFileSync(new URL('../renderer/src/team/AsksLine.tsx', import.meta.url), 'utf8');
    expect(line).toContain('<b>{first}</b> has your message.');
    expect(line).not.toContain('can write to your agent');
  });
  // Round one: when Dana's ask ended while Priya had the page open, "the reply box became a collapsed @Dana button".
  it('lets go of the tag the box started with once nothing is asked of her', () => {
    const page = fs.readFileSync(new URL('../renderer/src/threads/TeammateThread.tsx', import.meta.url), 'utf8');
    expect(page).toMatch(/if \(replyTo \|\| !person\) return;[\s\S]{0,120}setDraftHere\(''\)/);
  });
  // Round one: "the confirmation said Handed back to Priya. I could not tell whether I had also changed who was responsible."
  // Seen in the pictures: "@Margaret" in his message was a tag, "@Jordan" in her answer just under it plain text.
  it('draws her words as typed, with her tags drawn as tags', () => {
    const back = 'Margaret handed this back.\n\nYou asked: “@Margaret can you check it?”\n\n@Jordan reads *well*, ship it';
    const html = inTeam(h(Thread, { events: [{ at: 1, who: 'it', fromId: margaret.id, text: back }], name: 'Claude', md: (t: string) => `MD:${t}` }));
    const said = html.slice(html.lastIndexOf('msg-body'));
    expect(said).toContain('typed');
    expect(said).toMatch(/<span class="chat-at tag-at">@Jordan<\/span> reads \*well\*, ship it/);
    expect(said).not.toContain('MD:');
    // An agent's answer is still markdown.
    expect(inTeam(h(Thread, { events: [{ at: 1, who: 'it', text: 'Done **now**' }], name: 'Claude', md: (t: string) => `MD:${t}` }))).toContain('MD:Done **now**');
  });
  it('says the answer was sent, not handed back', () => {
    const app = fs.readFileSync(new URL('../renderer/src/App.tsx', import.meta.url), 'utf8');
    expect(app).toMatch(/task\.ask\?\.kind === 'help' \? `Sent to \$\{first\}\.` : `Handed back to \$\{first\}\.`/);
  });
});
