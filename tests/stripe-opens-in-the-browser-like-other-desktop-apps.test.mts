// STRIPE OPENS IN THE BROWSER, THE WAY OTHER DESKTOP APPS DO IT.
//
// Stripe's hosted pages opened in a sheet on the app's window. Drawn at full
// window size it was a white page dropped over the dark app, cut off at the
// bottom, with no Apple Pay (Apple offers it only in Safari). The owner
// (w-2c627fdea8, 2026-10-23): "this looks a little wild. we basically want to
// do what other desktop apps do". So: the browser; the plan is read again
// whenever the window comes back to the front; and Stripe's last page names
// the plan and has a button back into the app.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { paidPage } from '../cloud/gateway/gateway.mjs';
import { ourLink, JOIN_SCHEME } from '../shared/room-links.mts';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const exists = (p) => fs.existsSync(new URL(`../${p}`, import.meta.url));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the app hands Stripe to the browser', () => {
  const ipc = read('main/ipc.mts');
  it('the billing page opens with the browser', () => {
    expect(ipc).toMatch(/cloudCall\('openCloudBilling'\)/);
    expect(ipc).toMatch(/openExternal: \(u\) => shell\.openExternal\(u\)/);
  });
  it('and no window of its own is opened for Stripe', () => {
    expect(exists('main/cloud/stripe-window.mjs')).toBe(false);
    expect(ipc).not.toContain('openStripeSheet');
  });
  it('and Settings reads the plan again when the window comes back to the front', () => {
    expect(read('renderer/src/components/Settings.tsx')).toMatch(/addEventListener\('focus', [a-zA-Z]+\)/);
  });
});

describe("Stripe's last page", () => {
  const page = (q) => paidPage(new URLSearchParams(q));
  it('names the plan that was paid for, and goes back to the app', () => {
    const html = page('plan=pro');
    expect(text(html)).toContain('You’re on Agentbox Cloud Pro');
    expect(html).toContain(`href="${JOIN_SCHEME}://cloud"`);
  });
  it('says nothing was charged when checkout was cancelled', () => {
    const html = page('cancelled=1');
    expect(text(html)).toContain('Nothing was charged');
    expect(html).toContain(`href="${JOIN_SCHEME}://cloud"`);
  });
  it('after the billing page, only offers the way back', () => {
    const html = page('billing=1');
    expect(text(html)).not.toMatch(/You’re on|Nothing was charged/);
    expect(html).toContain(`href="${JOIN_SCHEME}://cloud"`);
  });
  it('names only a plan the server sells, never what the address says', () => {
    expect(text(page('plan=gold'))).toContain('You’re on Agentbox Cloud');
    expect(text(page('plan=gold'))).not.toContain('gold');
    expect(page('plan=%3Cscript%3Ealert(1)%3C%2Fscript%3E')).not.toContain('<script>');
    expect(page('plan=none')).not.toMatch(/Cloud None|Cloud none/);
  });
  // The checkout's return address carries the plan: tests/a-paying-account-opens-its-stripe-billing-page.
});

describe('a link back into the app', () => {
  it('is any link on the app\'s own scheme', () => {
    expect(ourLink(`${JOIN_SCHEME}://cloud`)).toBe(true);
    expect(ourLink(`${JOIN_SCHEME}://join/abcdefghijklmnop`)).toBe(true);
  });
  it('and nothing else', () => {
    expect(ourLink('https://agentbox.ac/cloud')).toBe(false);
    expect(ourLink(`not${JOIN_SCHEME}://cloud`)).toBe(false);
    expect(ourLink(`${JOIN_SCHEME}x://cloud`)).toBe(false);
    expect(ourLink('')).toBe(false);
    expect(ourLink(undefined)).toBe(false);
  });
  it('brings the window to the front when it opens the app', () => {
    const main = read('main/main.mts');
    expect(main).toMatch(/app\.on\('open-url', \(e, url\) => \{[^}]*ourLink\(url\)[^}]*showWindow\(\)/);
  });
});
