// A PAYING ACCOUNT OPENS ITS STRIPE BILLING PAGE, AND READS WHICH PLAN IT IS ON.
//
// The cloud server sold plans through Stripe from 2026-10-20 (w-6633e825a7).
// Agentbox sells none any more (tests/no-screen-offers-a-cloud-plan), but
// someone who pays still has to reach the page that cancels. Only Stripe's own
// billing page is ever opened, so a server that answered with anything else
// opens nothing on this Mac. The server's checkout is still here for the apps
// that sell through it, and it names the plan in the page Stripe goes back to.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGateway, gatewayServer, memoryObjects } from '../cloud/gateway/gateway.mjs';
import { PLANS } from '../cloud/gateway/plans.mjs';
import { TERMS_VERSION } from '../cloud/gateway/terms.mjs';
import { signInToCloud, cloudPlan, openCloudBilling } from '../main/cloud/account.mts';
import { readCloudKey } from '../main/cloud/config.mts';

const P = '77777777-7777-4777-8777-777777777777';
const BILLING = 'https://billing.stripe.com/p/session/test_1';
let home; let server; let gateway; let opened; let stripe; const env = {};

function stubStripe() {
  const s = {
    paying: null,
    billingUrl: BILLING,
    asked: [],
    returns: {},
    async checkout(a) { s.asked.push(['checkout', a.plan]); s.returns = { success: a.successUrl, cancel: a.cancelUrl }; return { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }; },
    async session(id) { return { id, status: 'open', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }; },
    async expire(id) { return { id, status: 'expired' }; },
    async billing(a) { s.asked.push(['billing', a.customer]); return s.billingUrl; },
    async subscription() { return s.paying; },
    signed: () => true,
  };
  return s;
}

async function start({ billing = true } = {}) {
  stripe = billing ? stubStripe() : null;
  const gw = createGateway({
    agentcore: { async invoke() { return { ok: true }; }, async stop() {} },
    links: { get: async (k) => k, put: async (k) => k, head: async (k) => k },
    removeObject: async () => {},
    objects: memoryObjects(),
    whoIs: async (t) => (t === 'google-session' ? { id: P } : null),
    plans: PLANS,
    ...(stripe ? { stripe } : {}),
  });
  server = gatewayServer(gw);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  gateway = `http://127.0.0.1:${server.address().port}`;
  return gw;
}
const signIn = () => signInToCloud({ config: { gateway }, acceptedTerms: TERMS_VERSION, googleSignIn: async () => 'google-session', env, home });
const billing = () => openCloudBilling({ openExternal: (u) => { opened.push(u); }, env, home });
// Stripe says this person pays for `plan`, through the webhook.
const pays = async (gw, plan) => {
  stripe.paying = { id: 'sub_1', status: 'active', customer: 'cus_1', metadata: { person: P }, items: { data: [{ price: { lookup_key: `agentbox_cloud_${plan}_monthly` } }] } };
  await gw.handle({ method: 'POST', path: '/v1/stripe', headers: { 'stripe-signature': 'stub' }, body: JSON.stringify({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } }) });
};

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudpay-'));
  opened = [];
});

afterEach(async () => {
  if (server) { server.closeAllConnections(); await new Promise((r) => server.close(r)); server = null; }
  fs.rmSync(home, { recursive: true, force: true });
});

describe('billing', () => {
  it('someone who pays gets their billing page, in the browser', async () => {
    const gw = await start();
    await signIn();
    await pays(gw, 'plus');
    expect(await billing()).toEqual({ ok: true });
    expect(opened).toEqual([BILLING]);
  });

  it('someone who never paid is told so', async () => {
    await start();
    await signIn();
    expect(await billing()).toMatchObject({ ok: false, error: 'no-billing' });
    expect(opened).toEqual([]);
  });

  it('a page that is not Stripe\'s billing page is never opened', async () => {
    const gw = await start();
    await signIn();
    await pays(gw, 'pro');
    for (const url of ['https://billing.stripe.com.evil.example/x', 'http://billing.stripe.com/p/x', 'https://checkout.stripe.com/c/pay/x', 'file:///etc/passwd', 'https://example.com/']) {
      stripe.billingUrl = url;
      expect(await billing(), url).toMatchObject({ ok: false, error: 'not-stripe' });
    }
    expect(opened).toEqual([]);
  });

  it('signed out, nothing is asked and nothing opens', async () => {
    await start();
    expect(await billing()).toMatchObject({ ok: false, error: 'signed-out' });
    expect(opened).toEqual([]);
    expect(stripe.asked).toEqual([]);
  });

  it('a server with paying not set up says so', async () => {
    await start({ billing: false });
    await signIn();
    const out = await billing();
    expect(out).toMatchObject({ ok: false, error: 'billing' });
    expect(out.message).toMatch(/not set up/);
  });
});

describe('the server\'s checkout', () => {
  // Stripe's last page names the plan (tests/stripe-opens-in-the-browser-like-other-desktop-apps).
  it('sends Stripe back to a page that knows the plan, and to one that knows it was cancelled', async () => {
    const gw = await start();
    await signIn();
    await gw.handle({ method: 'POST', path: '/v1/checkout', headers: { authorization: `Bearer ${readCloudKey(env, home)}`, host: 'gw.example.on.aws' }, body: JSON.stringify({ plan: 'plus' }) });
    expect(stripe.returns).toEqual({ success: 'https://app.agentbox.ac/paid?plan=plus', cancel: 'https://app.agentbox.ac/paid?cancelled=1' });
  });
});

describe('which plan this Mac is on', () => {
  it('no plan until paid, then the plan Stripe says', async () => {
    const gw = await start();
    await signIn();
    expect(await cloudPlan({ env, home })).toMatchObject({ signedIn: true, plan: 'none', agents: 0, hoursPerMonth: 0 });
    await pays(gw, 'max');
    expect(await cloudPlan({ env, home })).toMatchObject({ signedIn: true, plan: 'max', unlimited: true, hoursPerMonth: 3000 });
  });

  it('signed out is not signed in, and asks nobody', async () => {
    expect(await cloudPlan({ env, home })).toEqual({ signedIn: false });
  });
});
