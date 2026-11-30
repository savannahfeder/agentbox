// "On mobile when I write too much text it won't scroll; hard to use." The
// New thread page held the message box inside a ScrollView, so on the iPhone
// the box grew with its words past the keyboard, pushing its chips off the
// page, and a drag that starts on the text never scrolls the page around it:
// the end of the message and the cursor sat behind the Send bar, out of reach.
// The box is now the one thing that scrolls, held between the top bar and the
// chips, so its own text view scrolls and follows the cursor. The empty
// inbox's copy of the form and the feedback box stop growing at a height.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const read = (f: string) => fs.readFileSync(new URL(`../mobile/src/${f}`, import.meta.url), 'utf8');
const page = read('app/new.tsx');
const form = read('ui/NewThreadForm.tsx');
const feedback = read('ui/FeedbackPage.tsx');
const boxStyle = (src: string) => {
  const at = src.indexOf('<TextInput');
  expect(at).toBeGreaterThan(-1);
  return src.slice(at, src.indexOf('/>', at));
};

describe('the New thread page on the phone', () => {
  it('does not wrap the message box in a page that scrolls', () => {
    expect(page).not.toContain('<ScrollView');
    expect(page).toMatch(/<View style=\{\{ flex: 1 \}\}>\s*<NewThreadFields form=\{form\} \/>/);
  });

  it('keeps the box to the room it is given, so its own text scrolls', () => {
    expect(boxStyle(form)).toMatch(/flex: inline \? undefined : 1/);
  });
});

describe('a box that grows on a page that scrolls', () => {
  it('stops growing in the empty inbox', () => {
    expect(boxStyle(form)).toMatch(/maxHeight: inline \? \d+ : undefined/);
  });

  it('stops growing on the feedback page', () => {
    expect(boxStyle(feedback)).toMatch(/maxHeight: \d+/);
  });

  it('every other growing box on the phone already stops at a height', () => {
    const thread = read('app/thread/[product]/[id].tsx');
    expect(boxStyle(thread)).toMatch(/maxHeight: \d+/);
  });
});
