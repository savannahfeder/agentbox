// TAGGING A TEAMMATE IN A REPLY SENDS IT TO THEM (w-d4fd997910).
//
// Typing @ in a reply to an agent did nothing, and asking someone to look at a
// thread meant Share, then a person, then Help, Review or Hand over. The owner
// asked for the plain version: "@AJ can you review this video?" and it lands
// in AJ's inbox, with no kind of ask to pick.
//
// What is measured here: which @ opens the people list and which does not (an
// email address, a word with an @ inside it), whom the list offers for what
// was typed, which words count as a tag once written (a restored draft
// included, any case, never a longer name that only starts the same), each
// person counted once, and what the send button says while someone is tagged.
import { describe, it, expect } from 'vitest';
import { tagQuery, tagRows, tagWords, findTags, taggedPeople, sendToWords } from '../renderer/src/team/reply-tags.ts';

const margaret = { id: 'p-margaret', name: 'Margaret Chen' };
const theo = { id: 'p-theo', name: 'Theo Park' };
const mar = { id: 'p-mar', name: 'Mar Silva' };
const team = [margaret, theo];

const at = (text: string) => tagQuery(text, text.length);

describe('which @ opens the list', () => {
  it('opens on an @ that starts the message or a word', () => {
    expect(at('@')).toEqual({ start: 0, query: '' });
    expect(at('Thanks, @Mar')).toEqual({ start: 8, query: 'Mar' });
    expect(at('(cc @th')).toEqual({ start: 4, query: 'th' });
  });
  it.each([
    ['an email address', 'write to ana@team.test'],
    ['an @ inside a word', 'foo@bar'],
    ['a finished word after the @', '@Margaret can'],
    ['no @ at all', 'ship it'],
  ])('stays shut for %s', (_, text) => expect(at(text)).toBeNull());
});

describe('whom the list offers', () => {
  it('offers everyone with nothing typed, in the order given', () => {
    expect(tagRows(team, '').map((p) => p.id)).toEqual([margaret.id, theo.id]);
  });
  it('matches the start of a first or last name, in any case', () => {
    expect(tagRows(team, 'mar').map((p) => p.id)).toEqual([margaret.id]);
    expect(tagRows(team, 'Park').map((p) => p.id)).toEqual([theo.id]);
  });
  it('offers nobody for a name nobody has', () => {
    expect(tagRows(team, 'zed')).toEqual([]);
  });
  it('writes the first name and a space', () => {
    expect(tagWords(margaret)).toBe('@Margaret ');
  });
});

describe('which words are a tag', () => {
  it('finds a tag at the start and in the middle, with where it sits', () => {
    const text = '@Margaret can you check this, and @Theo too?';
    expect(findTags(text, team)).toEqual([
      { start: 0, end: 9, person: margaret },
      { start: 34, end: 39, person: theo },
    ]);
  });
  it('reads a typed tag in any case, as a restored draft has it', () => {
    expect(findTags('@margaret look', team).map((t) => t.person.id)).toEqual([margaret.id]);
  });
  it('takes punctuation after the name', () => {
    expect(findTags('@Theo, quick one', team).map((t) => t.person.id)).toEqual([theo.id]);
    expect(findTags("is this @Margaret's?", team).map((t) => t.person.id)).toEqual([margaret.id]);
  });
  it('is not a tag inside an email address or a longer word', () => {
    expect(findTags('mail theo@park.dev', team)).toEqual([]);
    expect(findTags('@Margarets', team)).toEqual([]);
    expect(findTags('@Theodore', team)).toEqual([]);
  });
  it('is not a half-typed name', () => {
    expect(findTags('@Marg', team)).toEqual([]);
  });
  it('tells two people apart when one name starts the other', () => {
    expect(findTags('@Mar and @Margaret', [mar, margaret]).map((t) => t.person.id)).toEqual([mar.id, margaret.id]);
  });
  it('counts each person once, in the order first tagged', () => {
    expect(taggedPeople('@Theo and @Margaret, @Theo again', team).map((p) => p.id)).toEqual([theo.id, margaret.id]);
  });
  it('finds nobody when there is nobody to tag', () => {
    expect(taggedPeople('@Margaret hi', [])).toEqual([]);
  });
});

describe('what Send says while someone is tagged', () => {
  it('names one person by first name', () => expect(sendToWords([margaret])).toBe('Send to Margaret'));
  it('names two with and', () => expect(sendToWords([margaret, theo])).toBe('Send to Margaret and Theo'));
  it('names three with commas', () => expect(sendToWords([margaret, theo, mar])).toBe('Send to Margaret, Theo and Mar'));
});
