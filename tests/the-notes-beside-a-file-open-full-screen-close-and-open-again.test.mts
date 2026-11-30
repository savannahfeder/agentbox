// Reported: "I don't see how to close the sidebar here in full screen." A
// document opened full screen in the file view (version stepper, Approve,
// "Select words to note them") drew its Notes column with no way to put it
// away; the other full-screen document view has had a Hide notes mark since
// w-4ad34d6a27. Measured in Chromium on this view: no button named Hide or
// Show notes, and the Notes column always drawn.
//
// Now the same mark sits in the top bar, the choice is the one both views
// remember, Send all stays reachable while the notes are shut, and selecting
// words to comment on opens them again.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { NOTES_CLOSED_KEY } from '../renderer/src/notes-sidebar.ts';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {}
const browserAvailable = chromium && existsSync(chromium.executablePath());

let browser, page, bundle;

beforeAll(async () => {
  if (!browserAvailable) return;
  bundle = (await build({
    stdin: { contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { ArtifactView } from './renderer/src/components/ArtifactView';
      const call = () => Promise.resolve(Object.assign([], { ok: true }));
      window.zero = new Proxy({}, { get: (_, k) => (k === 'liveRoom' ? () => Promise.resolve(null) : typeof k === 'string' && k.startsWith('on') ? () => () => {} : call) });
      const DOC = '# Answers\\n\\nCoding agents work on your computer.\\n\\nThe platforms kept banning our accounts.\\n';
      const lines = [{ id: 'l1', ts: 1, source: 'agent', patch: { note: 'Here: [answers.md](yc/answers.md)' } }];
      const note = (id, text, quote) => ({ id, file: 'answers.md', v: 1, place: { kind: 'quote', text: quote }, text, by: 'me', ts: 1, wait: true });
      const withNotes = !location.hash.includes('none');
      const marks = { notes: withNotes ? [note('n1', 'More detail here.', 'Coding agents work'), note('n2', 'This is wrong.', 'The platforms kept')] : [], approvals: [], seen: {} };
      window.wrote = [];
      createRoot(document.getElementById('root')).render(
        <ArtifactView product="p" thread="t" lines={lines} marks={marks} me="me" people={[]}
          open={{ path: 'yc/answers.md', at: 1 }} ownerOfRow="me" withAgent
          write={async (m) => { window.wrote.push(m); return { ok: true }; }}
          onNewVersion={async () => null} onClose={() => {}}
          files={{ find: async (p) => (location.hash.includes('gone') ? null : p), readText: async () => (location.hash.includes('gone') ? null : DOC) }} />);`,
    resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'empty', '.mp3': 'empty' },
  })).outputFiles[0].text;
  browser = await chromium.launch({ headless: true });
}, 60_000);
afterAll(async () => { await browser?.close(); });

const open = async (hash = '', closedBefore = false) => {
  await page?.close();
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(5_000);
  await page.route('http://doc.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto(`http://doc.test/${hash}`);
  await page.evaluate(([key, closed]) => { if (closed) localStorage.setItem(key, '1'); else localStorage.removeItem(key); }, [NOTES_CLOSED_KEY, closedBefore]);
  await page.addScriptTag({ content: bundle });
  if (!hash.includes('gone')) await page.locator('.ProseMirror').waitFor();
};
const side = () => page.locator('aside.av-side');
const hide = () => page.locator('.av-top').getByRole('button', { name: 'Hide notes' });
const show = () => page.locator('.av-top').getByRole('button', { name: 'Show notes' });

describe.skipIf(!browserAvailable)('the notes beside a document open full screen', () => {
  it('are open at first, with a mark in the top bar that hides them', async () => {
    await open();
    expect(await side().count()).toBe(1);
    await hide().click();
    expect(await side().count()).toBe(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), NOTES_CLOSED_KEY)).toBe('1');
  });

  it('closed, the mark counts the notes not sent and opens them again', async () => {
    await open('', true);
    expect(await side().count()).toBe(0);
    expect((await show().textContent()).trim()).toBe('2');
    await show().click();
    expect(await side().count()).toBe(1);
    expect(await page.evaluate((k) => localStorage.getItem(k), NOTES_CLOSED_KEY)).toBe(null);
  });

  it('closed with nothing waiting, the mark shows no count', async () => {
    await open('#none', true);
    expect((await show().textContent()).trim()).toBe('');
  });

  it('closed, Send all is still on screen and still sends', async () => {
    await open('', true);
    await page.getByRole('button', { name: /Send all/ }).click();
    await expect.poll(() => page.evaluate(() => window.wrote)).toEqual([{ do: 'toagent', on: ['n1', 'n2'] }]);
  });

  it('closed, selecting words and pressing Comment opens them with the words in the note box', async () => {
    await open('', true);
    await page.evaluate(() => {
      const walk = document.createTreeWalker(document.querySelector('.ProseMirror'), NodeFilter.SHOW_TEXT);
      let t;
      while ((t = walk.nextNode())) if (t.textContent.includes('banning')) break;
      const at = t.textContent.indexOf('banning');
      const r = document.createRange();
      r.setStart(t, at); r.setEnd(t, at + 'banning'.length);
      getSelection().removeAllRanges(); getSelection().addRange(r);
      document.dispatchEvent(new MouseEvent('mouseup'));
    });
    await page.locator('.selection-bar-comment').click();
    expect(await side().count()).toBe(1);
    await expect.poll(() => page.locator('.av-chip-words').textContent()).toContain('banning');
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.av-write') !== null)).toBe(true);
  });

  it('a file that cannot be found has no column and so no mark', async () => {
    await open('#none-gone');
    await page.locator('.av-top').waitFor();
    await expect.poll(() => side().count()).toBe(0);
    expect(await hide().count()).toBe(0);
    expect(await show().count()).toBe(0);
  });
});
