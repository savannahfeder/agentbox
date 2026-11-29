// AN OPEN FILE HAS BACK TOP LEFT AND "BESIDE THE CHAT" TOP RIGHT.
//
// A picture opened big showed, in one bar: the thread's name as a hidden way
// back, the file name, a PICTURE tag, the version arrows, "Side by side",
// "Approved by Jo", Approve, "Open outside" and "Back". Read off a 1440x900
// shot of the viewer with three versions and a teammate's approval
// (2026-11-08). The person picked a layout with a way back at the top left,
// Approve in the notes column, and, in place of a second close, the side
// pane's own full-screen toggle at the top right, which puts the file beside
// the chat. Documents already had that toggle; pictures and tables did not.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
const src = read('renderer/src/components/ArtifactView.tsx');
const header = src.slice(src.indexOf('<header className="av-top">'), src.indexOf('</header>', src.indexOf('<header className="av-top">')));
const side = src.slice(src.indexOf('<aside className="av-side"'), src.indexOf('</aside>', src.indexOf('<aside className="av-side"')));
const buttons = header.match(/<button[\s\S]*?<\/button>/g) ?? [];

describe('the open file header', () => {
  it('starts with a back arrow that leaves the file', () => {
    const first = buttons[0] ?? '';
    expect(header.indexOf(first)).toBeLessThan(header.indexOf('className="av-name"'));
    expect(first).toMatch(/className="doc-mark av-back"/);
    expect(first).toMatch(/onClick=\{leave\}/);
    expect(first).toMatch(/aria-label="Back"/);
    expect(first).toMatch(/title="Back to the thread \(esc\)"/);
  });

  // A cross took the top-right corner on 2026-11-08: pressing the corner moved the
  // picture beside the chat when the person meant to close it
  // (tests/escape-and-the-corner-cross-close-an-open-picture.test.mts).
  it('has no Back word', () => {
    expect(header).not.toMatch(/>Back</);
  });

  it('has the side pane\'s full-screen toggle, which puts the file beside the chat, just left of the cross', () => {
    expect(header).toMatch(/onBeside && family && <FocusControl style="corners-bare" focused onClick=\{\(\) => onBeside\([^\n]*\)\} \/>/);
    expect(header.indexOf('<OpenWithMark')).toBeGreaterThan(-1);
    expect(header.lastIndexOf('<FocusControl')).toBeGreaterThan(header.indexOf('<OpenWithMark'));
    expect(header.lastIndexOf('<FocusControl')).toBeLessThan(header.indexOf('aria-label="Close"'));
  });

  it('offers Open outside and Share as icons alone', () => {
    // Open outside is the open mark with its menu of apps (OpenWith.tsx): a doc-mark holding only the glyph.
    expect(header).toMatch(/<OpenWithMark [^>]*title="Open outside"[^>]*><ArtifactControlGlyph kind="open" \/><\/OpenWithMark>/);
    const mark = read('renderer/src/components/OpenWith.tsx').match(/<button type="button" className="doc-mark"[\s\S]*?<\/button>/)?.[0] ?? '';
    expect(mark).toMatch(/>\s*\{children\}\s*<\/button>/);
    expect(header).not.toMatch(/>Open outside</);
    expect(header).toMatch(/<ShareLink icon /);
  });

  it('keeps the version arrows, and leaves Approve to the notes column', () => {
    expect(header).toMatch(/aria-label="Older version"/);
    expect(header).toMatch(/aria-label="Newer version"/);
    expect(header).not.toMatch(/Approve/);
    expect(side).toMatch(/className="av-verdict"/);
    expect(side).toMatch(/>Approved<\/button>/);
    expect(side).toMatch(/aria-label="Approve"/);
  });

  it('has no Side by side, thread-name link or kind tag', () => {
    expect(src).not.toMatch(/Side by side/);
    expect(src).not.toMatch(/setCompare|av-split|av-compare/);
    expect(header).not.toMatch(/av-thread|className="av-kind"/);
    expect(read('renderer/src/components/artifact-view.css')).not.toMatch(/\.av-(split|compare|pane-head|pane-v|pane-name)\b/);
  });
});

describe('beside the chat', () => {
  it('a thread\'s file goes beside the chat, where its own toggle brings it back full screen', () => {
    expect(read('renderer/src/components/ThreadArtifacts.tsx')).toMatch(/onBeside=\{onBeside\}/);
    const focus = read('renderer/src/components/Focus.tsx');
    const beside = focus.slice(focus.indexOf('onBeside={onOpenArtifact ? (path) => {'), focus.indexOf('} : undefined} />', focus.indexOf('onBeside={onOpenArtifact')));
    expect(beside).toContain('setArtifact(null);');
    expect(beside).toContain("onOpenArtifact(path, 'beside');");
  });
});
