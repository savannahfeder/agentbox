// In dark mode a teammate's face (Head of Marketing in the Inbox) sat on its
// light-mode pastel tile, a bright mint square among the dark rows, drawn in
// black ink. Measured by rendering MateFace with the app's real styles in a
// headless browser, in each theme, and reading the face's background and which
// drawing shows. Dark mode now draws the same face in light lines with no tile.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { faceLines, faceDrawing } from '../renderer/src/teammates/face-drawing.ts';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {}
const browserAvailable = chromium && existsSync(chromium.executablePath());

const css = ['styles.css', 'teammates/mate-face.css']
  .map((f) => readFileSync(new URL(`../renderer/src/${f}`, import.meta.url), 'utf8')).join('\n');
const svgOf = (uri: string) => decodeURIComponent(uri.replace(/^data:image\/svg\+xml;[^,]*,/, ''));

describe('the light-lines drawing', () => {
  it('has no white fills and no black ink, so nothing but its lines shows on a dark row', () => {
    const svg = svgOf(faceLines('t-marketing'));
    expect(svg).not.toMatch(/<path[^>]*fill="#(000|fff)"/);
    expect(svg).toMatch(/<path[^>]*fill="#[0-9a-f]{6}"/);
  });
  it('keeps the frame that clips the drawing, so the face does not vanish', () => {
    expect(svgOf(faceLines('t-marketing'))).toContain('<mask id="viewboxMask"><rect width="1744" height="1744" rx="0" ry="0" x="0" y="0" fill="#fff"');
  });
  it('is the same face as the light drawing, line for line', () => {
    const shapes = (uri: string) => (svgOf(uri).match(/ d="[^"]+"/g) ?? []).join();
    expect(shapes(faceLines('t-marketing'))).toBe(shapes(faceDrawing('t-marketing')));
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
      createRoot(document.getElementById('root')).render(<MateFace seed="t-marketing" className="face" style={{ width: 28, height: 28, display: 'block' }} />);`,
    resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.css': 'empty', '.svg': 'dataurl' },
  })).outputFiles[0].text;
  browser = await chromium.launch({ headless: true });
}, 60_000);
afterAll(async () => { await browser?.close(); });

async function look(theme: string) {
  const page = await browser.newPage();
  await page.setContent(`<html data-theme="${theme}"><style>${css}</style><div id="root"></div></html>`);
  await page.addScriptTag({ content: bundle });
  await page.locator('i.mate-face').waitFor();
  const m = await page.evaluate(() => {
    const face = document.querySelector('i.mate-face');
    const shown = [...face.querySelectorAll('img')].filter((i) => getComputedStyle(i).display !== 'none' && i.getBoundingClientRect().width > 0);
    return { background: getComputedStyle(face).backgroundColor, shown: shown.map((i) => i.getAttribute('src')) };
  });
  await page.close();
  return m;
}

describe.skipIf(!browserAvailable)("a teammate's face in each theme", () => {
  it('in dark mode has no tile behind it and shows only the light lines', async () => {
    const m = await look('dark');
    expect(m.background).toBe('rgba(0, 0, 0, 0)');
    expect(m.shown).toEqual([faceLines('t-marketing')]);
  }, 30_000);
  it('in light mode keeps its pastel paper and the ink drawing', async () => {
    const m = await look('light');
    expect(m.background).not.toBe('rgba(0, 0, 0, 0)');
    expect(m.shown).toEqual([faceDrawing('t-marketing')]);
  }, 30_000);
});
