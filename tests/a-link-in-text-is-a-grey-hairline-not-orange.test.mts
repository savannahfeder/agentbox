// A LINK IN TEXT IS A GREY HAIRLINE, NOT ORANGE.
//
// A shared guide's links wore the accent's orange underline, which read as a
// browser extension flagging a grammar mistake; links in agent messages and
// options were orange text. The founder picked a thin underline in a faded
// shade of the text's own colour, solid on hover. Measured by reading every
// text-link rule in the app's and the shared page's stylesheets.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const sheets = {
  doc: read('renderer/src/components/doc-reading.css'),
  app: read('renderer/src/styles.css'),
  shared: read('renderer/src/shared-file/shared-file.css'),
};

const LINKS: [keyof typeof sheets, string][] = [
  ['doc', '.doc-prose.doc-prose a'],
  ['app', '.markdown a'],
  ['app', '.option-text a'],
  ['app', '.opt-text a, .opt-peek a'],
  ['app', '.artifact-embed-bar a'],
  ['shared', '.sf-offer a'],
];

const ruleFor = (css: string, selector: string, hover = false) => {
  const sel = hover ? selector.split(', ').map((s) => `${s}:hover`).join(', ') : selector;
  const at = css.indexOf(`\n${sel} {`);
  return at < 0 ? null : css.slice(at, css.indexOf('}', at) + 1);
};

describe.each(LINKS)('in %s, %s', (sheet, selector) => {
  const rule = ruleFor(sheets[sheet], selector) ?? '';
  it('is the text colour with a faded hairline underline', () => {
    expect(rule, selector).toMatch(/color: inherit;/);
    expect(rule).toMatch(/text-decoration: underline;/);
    expect(rule).toMatch(/text-decoration-thickness: 1px;/);
    expect(rule).toMatch(/text-decoration-color: color-mix\(in srgb, currentColor 32%, transparent\);/);
  });
  it('wears no orange', () => {
    expect(rule).not.toMatch(/--accent|--underline|rgba\(238, ?96, ?24/);
  });
  it('the underline goes solid on hover', () => {
    expect(ruleFor(sheets[sheet], selector, true)).toMatch(/text-decoration-color: currentColor;/);
  });
});

describe('what is not a link keeps its orange', () => {
  it('the selected row still underlines in the accent', () => {
    expect(sheets.app).toMatch(/\.row\.checked \.subject \{ text-decoration-color: var\(--underline\)/);
  });
});
