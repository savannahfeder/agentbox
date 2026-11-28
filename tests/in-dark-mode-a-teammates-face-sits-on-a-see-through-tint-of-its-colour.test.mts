// In dark mode a teammate's face (Head of Marketing in the Inbox) sat on its
// light-mode pastel tile, a bright mint square among the dark rows. Two tries
// were turned down: a grey tile, and the drawing in light lines, which read as
// a photo negative. Measured by rendering MateFace with the app's real styles
// in a headless browser, in each theme, and in an Inbox row, reading the face's
// background, ring and drawing. Dark mode keeps the ink drawing on a
// see-through tint of the face's own colour, with a ring of that colour you
// can see.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { faceDrawing } from '../renderer/src/teammates/face-drawing.ts';
import { faceTint, facePaper, FACE_TINTS, FACE_PAPERS } from '../shared/teammate-face.mts';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {}
const browserAvailable = chromium && existsSync(chromium.executablePath());

const css = ['styles.css', 'threads/pages.css', 'teammates/mate-face.css']
  .map((f) => readFileSync(new URL(`../renderer/src/${f}`, import.meta.url), 'utf8')).join('\n');
const SEED = 't-marketing';

describe("a face's tint", () => {
  it('is one for each paper, and the same face always gets the same one', () => {
    expect(FACE_TINTS.length).toBe(FACE_PAPERS.length);
    expect(FACE_TINTS.indexOf(faceTint(SEED) as never)).toBe(FACE_PAPERS.indexOf(facePaper(SEED) as never));
  });
});

let browser, bundle;
beforeAll(async () => {
  if (!browserAvailable) return;
  bundle = (await build({
    stdin: { contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { MateFace } from './renderer/src/teammates/MateFace';
      createRoot(document.getElementById('root')).render(<>
        <MateFace seed="${SEED}" className="face" style={{ width: 28, height: 28, display: 'block' }} />
        <div className="list th-table"><div className="row"><span className="th-slot"><MateFace seed="${SEED}" className="tq" /></span></div></div>
      </>);`,
    resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.css': 'empty', '.svg': 'dataurl' },
  })).outputFiles[0].text;
  browser = await chromium.launch({ headless: true });
}, 60_000);
afterAll(async () => { await browser?.close(); });

const alpha = (c: string) => Number(c.match(/\/ ([\d.]+)\)$/)?.[1] ?? (c.startsWith('rgba') ? c.match(/([\d.]+)\)$/)?.[1] : 1));

async function look(theme: string) {
  const page = await browser.newPage();
  await page.setContent(`<html data-theme="${theme}"><style>${css}</style><div id="root"></div></html>`);
  await page.addScriptTag({ content: bundle });
  await page.locator('.th-slot i.mate-face').waitFor();
  const m = await page.evaluate(() => {
    const read = (face) => {
      const s = getComputedStyle(face);
      return { background: s.backgroundColor, ring: s.boxShadow, border: s.borderTopColor, borderWidth: s.borderTopWidth,
        drawings: [...face.querySelectorAll('img')].filter((i) => getComputedStyle(i).display !== 'none').map((i) => i.getAttribute('src')) };
    };
    return { home: read(document.querySelector('i.face')), inbox: read(document.querySelector('.th-slot i.mate-face')) };
  });
  await page.close();
  return m;
}

describe.skipIf(!browserAvailable)("a teammate's face in each theme", () => {
  it('in dark mode keeps its ink drawing, not an inverted one', async () => {
    const { home, inbox } = await look('dark');
    expect(home.drawings).toEqual([faceDrawing(SEED)]);
    expect(inbox.drawings).toEqual([faceDrawing(SEED)]);
  }, 30_000);
  it("in dark mode sits on a see-through tint of its own colour, not the pastel and not grey", async () => {
    const { home } = await look('dark');
    expect(home.background).toMatch(/^color\(srgb /);
    expect(alpha(home.background)).toBeGreaterThan(0.15);
    expect(alpha(home.background)).toBeLessThan(0.4);
    const [r, g, b] = home.background.match(/[\d.]+/g).slice(0, 3).map(Number);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThan(0.3);
  }, 30_000);
  it('in dark mode has a ring you can see, on Home and as the Inbox border', async () => {
    const { home, inbox } = await look('dark');
    expect(home.ring).toMatch(/inset/);
    expect(alpha(home.ring.match(/color\([^)]*\)/)[0])).toBeGreaterThanOrEqual(0.5);
    expect(inbox.borderWidth).toBe('1px');
    expect(alpha(inbox.border)).toBeGreaterThanOrEqual(0.5);
  }, 30_000);
  it('in light mode keeps its pastel paper and the ink drawing', async () => {
    const { home } = await look('light');
    const p = facePaper(SEED);
    expect(home.background).toBe(`rgb(${[1, 3, 5].map((i) => parseInt(p.slice(i, i + 2), 16)).join(', ')})`);
    expect(home.drawings).toEqual([faceDrawing(SEED)]);
  }, 30_000);
});
