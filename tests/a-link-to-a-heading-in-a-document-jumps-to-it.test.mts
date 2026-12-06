// A LINK TO A HEADING IN A DOCUMENT JUMPS TO IT, IN THE APP AND ON ITS SHARED PAGE.
//
// A guide's note ended "[How virality has changed](#how-virality-has-changed)
// has the numbers." On its shared page the words came out as plain text: the
// page kept only http, https and mailto links and dropped the rest to a span,
// and no heading had an id to land on. In the app the link was drawn, but its
// card's Visit turned "#how-virality-has-changed" into
// "https://#how-virality-has-changed" and asked the system to open that.
// Measured by rendering the shared page's file view and reading the editor's
// link code.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { headingSlug, isInPageLink, findHeading } from '../renderer/src/components/heading-links.ts';
import { FilePage } from '../renderer/src/shared-file/SharedFilePage.tsx';

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('a heading is named the way markdown links write it', () => {
  it('the heading from the guide', () => {
    expect(headingSlug('How virality has changed')).toBe('how-virality-has-changed');
  });
  it('drops punctuation and keeps numbers', () => {
    expect(headingSlug("Reverse engineer, don't copy.")).toBe('reverse-engineer-dont-copy');
    expect(headingSlug('Part 1: The Standard Launch Video')).toBe('part-1-the-standard-launch-video');
    expect(headingSlug('  "You always start with the music."  ')).toBe('you-always-start-with-the-music');
  });
});

describe('which links point inside the page', () => {
  it('a # link does', () => {
    expect(isInPageLink('#how-virality-has-changed')).toBe(true);
  });
  it('a web address, a bare # and a path do not', () => {
    expect(isInPageLink('https://x.com/a#b')).toBe(false);
    expect(isInPageLink('#')).toBe(false);
    expect(isInPageLink('notes.md#top')).toBe(false);
    expect(isInPageLink('')).toBe(false);
  });
});

describe('finding the heading a link names', () => {
  const headings = [{ textContent: 'Reverse engineer, don\'t copy.' }, { textContent: 'How virality has changed' }, { textContent: 'What the ranking code weighs' }];
  it('finds it by its words', () => {
    expect(findHeading(headings, '#how-virality-has-changed')).toBe(headings[1]);
  });
  it('finds nothing for a heading that is not there, or a link that is not a # link', () => {
    expect(findHeading(headings, '#how-virality-changed')).toBeNull();
    expect(findHeading(headings, 'https://example.com/#how-virality-has-changed')).toBeNull();
  });
});

describe('on the shared page', () => {
  const file = { name: 'guide.md', kind: 'markdown', type: 'text/markdown', version: 1, createdAt: 0, updatedAt: 0, ownerName: 'Maya Chen', ownerAvatar: null, mine: false,
    body: '# Guide\n\n[How virality has changed](#how-virality-has-changed) has the numbers. [Bad](javascript:alert(1)) and [a path](notes.md).\n\n## How virality has changed\n\nWords.' };
  const html = renderToStaticMarkup(h(FilePage, { file, token: '0123456789abcdef0123456789abcdef01234567' } as never));

  it('the # link is a link, and opens in the same page', () => {
    expect(html).toMatch(/<a href="#how-virality-has-changed"[^>]*>How virality has changed<\/a>/);
    expect(html).not.toMatch(/<a href="#how-virality-has-changed"[^>]*target=/);
  });
  it('the heading it names carries that id', () => {
    expect(html).toContain('<h2 id="how-virality-has-changed">How virality has changed</h2>');
  });
  it('a script and a relative path are still not links', () => {
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('href="notes.md"');
  });
});

describe('in the app', () => {
  const src = read('renderer/src/components/DocText.tsx');
  it('a click on a # link jumps to its heading instead of opening a card', () => {
    expect(src).toMatch(/isInPageLink\(href\)\)\s*\{\s*jumpTo\(href\)/);
  });
  it('Visit on a # link jumps too, rather than asking the system to open it', () => {
    expect(src).toMatch(/const visitHref = \(url: string\) => \{\s*if \(isInPageLink\(url\)\) \{ jumpTo\(url\); return; \}/);
  });
  it('typing a # link into the link card keeps it a # link', () => {
    expect(src).toMatch(/if \(isInPageLink\(s\)\) return s;/);
  });
});
