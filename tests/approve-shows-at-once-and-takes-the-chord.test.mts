// Reported with a screenshot of a picture open full screen: "I always keep
// trying to hit Command-Enter to approve. When I hit the Approve button there's
// a long delay ... I can't tell if it's approved or not." Measured in the big
// viewer in Chromium: the button kept saying Approve until the save came back
// and the marks were read again, ⌘↵ with an empty note box did nothing, and
// Approved differed from Approve only by an 8% grey wash.
//
// Approve now turns to Approved the moment it is pressed (and back, with the
// reason, if the save fails), ⌘↵ approves when nothing is typed and no note
// waits to be sent, and Approved is a green mark rather than a button.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { noteBoxKey } from '../renderer/src/artifact-pins.ts';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {}
const browserAvailable = chromium && existsSync(chromium.executablePath());

describe('⌘↵ in an empty note box', () => {
  const press = (over: Partial<Parameters<typeof noteBoxKey>[0]>) =>
    noteBoxKey({ key: 'Enter', chord: true, shift: false, composing: false, typed: false, waiting: 0, ...over });
  it('approves when the file can be approved and nothing waits', () => expect(press({ approve: true })).toBe('approve'));
  it('sends what waits first', () => expect(press({ approve: true, waiting: 2 })).toBe('send waiting'));
  it('sends the typed note, never approves', () => expect(press({ approve: true, typed: true })).toBe('note and send'));
  it('is an empty Enter when there is nothing to approve', () => expect(press({ approve: false })).toBe('note'));
  it('plain Enter never approves', () => expect(press({ approve: true, chord: false })).toBe('note'));
});

const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
let browser, page, bundle;

// window.setup = { waiting, approved, fail, hold } decides the marks and how a save answers.
beforeAll(async () => {
  if (!browserAvailable) return;
  bundle = (await build({
    stdin: { contents: `
      import React, { useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import { ArtifactView } from './renderer/src/components/ArtifactView';
      import { setPictureLinks } from './renderer/src/picture';
      setPictureLinks(() => 'http://view.test/picture.png');
      const call = () => Promise.resolve(Object.assign([], { ok: true }));
      window.zero = new Proxy({}, { get: (_, k) => (k === 'liveRoom' ? () => Promise.resolve(null) : typeof k === 'string' && k.startsWith('on') ? () => () => {} : call) });
      const lines = [{ id: 'l1', ts: 1, source: 'agent', patch: { note: 'Here: [step-1.png](designs/w-1/step-1.png)' } }];
      const s = window.setup ?? {};
      window.wrote = [];
      function View() {
        const [marks, setMarks] = useState({
          notes: s.waiting ? [{ id: 'n1', file: 'step-1.png', v: 1, place: { kind: 'whole' }, text: 'Less padding.', by: 'me', ts: 1, wait: true }] : [],
          approvals: s.approved ? [{ file: 'step-1.png', by: 'me', ts: 1 }] : [], seen: {},
        });
        const write = (m) => {
          window.wrote.push(m);
          if (s.fail) return Promise.resolve({ ok: false, error: 'offline' });
          if (s.throws) return Promise.reject(new Error('the save broke'));
          return new Promise((done) => {
            window.land = () => {
              if (m.do === 'approve') setMarks((was) => ({ ...was, approvals: [...was.approvals, { file: m.file, by: 'me', ts: 2 }] }));
              done({ ok: true });
            };
            if (!s.hold) window.land();
          });
        };
        return <ArtifactView product="p" thread="t" lines={lines} marks={marks} me="me" people={[]}
          open={{ path: 'designs/w-1/step-1.png', at: 1 }} ownerOfRow="me" withAgent
          write={write} onNewVersion={async () => null} onClose={() => {}}
          files={{ find: async (p) => p, readText: async () => '' }} />;
      }
      createRoot(document.getElementById('root')).render(<View />);`,
    resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, format: 'iife', jsx: 'automatic', logLevel: 'error',
    loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'empty', '.mp3': 'empty' },
  })).outputFiles[0].text;
  browser = await chromium.launch({ headless: true });
}, 60_000);
afterAll(async () => { await browser?.close(); });

async function openWith(setup: Record<string, boolean>) {
  await page?.close();
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(5_000);
  await page.route('http://view.test/**', (r) => (r.request().url().endsWith('.png')
    ? r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PICTURE })
    : r.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' })));
  await page.goto('http://view.test/');
  await page.evaluate((s) => {
    (window as unknown as { setup: unknown }).setup = s;
    if (s.notesShut) localStorage.setItem('agentbox.notesSidebar.closed', '1');
  }, setup);
  await page.addScriptTag({ content: bundle });
  await page.locator('.av-picture img').waitFor();
}
const approveButton = () => page.locator('.av-side').getByRole('button', { name: /^Approve\b/ });
const approvedMark = () => page.locator('.av-side .av-approved');
const wrote = () => page.evaluate(() => (window as unknown as { wrote: unknown[] }).wrote);
const chord = () => page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');

describe.skipIf(!browserAvailable)('approving a picture', () => {
  beforeEach(() => openWith({ hold: true }));

  it('says Approved the moment it is pressed, while the save is still on its way', async () => {
    await approveButton().click();
    await approvedMark().waitFor();
    expect(await approveButton().count()).toBe(0);
    expect(await wrote()).toEqual([{ do: 'approve', file: 'step-1.png' }]);
  });

  it('stays Approved once the save lands', async () => {
    await approveButton().click();
    await page.evaluate(() => (window as unknown as { land: () => void }).land());
    await approvedMark().waitFor();
    await page.waitForTimeout(100);
    expect(await approvedMark().count()).toBe(1);
  });

  it('⌘↵ with nothing typed approves', async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
    await chord();
    await approvedMark().waitFor();
    expect(await wrote()).toEqual([{ do: 'approve', file: 'step-1.png' }]);
  });

  it('⌘↵ in the note box with nothing typed approves too', async () => {
    await page.locator('.av-write textarea').focus();
    await chord();
    await approvedMark().waitFor();
    expect(await wrote()).toEqual([{ do: 'approve', file: 'step-1.png' }]);
  });

  it('⌘↵ with words in the box sends the note and does not approve', async () => {
    await page.locator('.av-write textarea').fill('Make it bigger');
    await chord();
    await expect.poll(async () => (await wrote()).length).toBeGreaterThan(0);
    expect((await wrote() as { do: string }[]).some((m) => m.do === 'approve')).toBe(false);
    expect(await approveButton().count()).toBe(1);
  });
});

describe.skipIf(!browserAvailable)('when it cannot simply approve', () => {
  it('a save that fails puts Approve back and says why', async () => {
    await openWith({ fail: true });
    await approveButton().click();
    await approveButton().waitFor();
    expect(await approvedMark().count()).toBe(0);
    expect(await page.locator('.av-trouble').textContent()).toMatch(/offline/);
  });

  // A review on 2026-11-29: a save that threw, rather than answered not ok,
  // left Approved on screen with nothing saved; and ⌘↵ in a one-line box such
  // as the Share popover's Reply or Add people approved the file instead of
  // sending what was typed there.
  it('a save that throws puts Approve back too', async () => {
    await openWith({ throws: true });
    await approveButton().click();
    await approveButton().waitFor();
    expect(await approvedMark().count()).toBe(0);
    expect(await page.locator('.av-trouble').textContent()).toMatch(/did not save|the save broke/);
  });

  it('⌘↵ in a one-line box on the page approves nothing', async () => {
    await openWith({});
    await page.evaluate(() => { const box = document.createElement('input'); box.type = 'text'; box.id = 'oneline'; document.body.appendChild(box); });
    await page.locator('#oneline').fill('Thanks, looks right');
    await chord();
    await page.waitForTimeout(200);
    expect(await wrote()).toEqual([]);
    expect(await approveButton().count()).toBe(1);
  });

  it('⌘↵ with a note waiting sends it rather than approving', async () => {
    await openWith({ waiting: true });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await chord();
    await expect.poll(wrote).toEqual([{ do: 'toagent', on: ['n1'] }]);
    expect(await approveButton().count()).toBe(1);
  });

  it('⌘↵ on a file you already approved does not take the approval back', async () => {
    await openWith({ approved: true });
    await approvedMark().waitFor();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await chord();
    await page.waitForTimeout(200);
    expect(await wrote()).toEqual([]);
  });

  it('⌘↵ with the notes shut approves nothing, since no Approve is on screen', async () => {
    await openWith({ notesShut: true });
    expect(await page.locator('.av-side').count()).toBe(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await chord();
    await page.waitForTimeout(200);
    expect(await wrote()).toEqual([]);
  });

  it('pressing Approved takes it back at once', async () => {
    await openWith({ approved: true, hold: true });
    await approvedMark().click();
    await approveButton().waitFor();
    expect(await wrote()).toEqual([{ do: 'unapprove', file: 'step-1.png' }]);
  });
});
