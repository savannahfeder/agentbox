// A plan page said "Try Pro free for 7 days" to every team, while the team's
// checkout gave only the free days it had left, and none once 2 or fewer were:
// such a team was charged the same day. Measured by opening the team checkout
// on the gateway at each point in a team's first weeks and comparing the trial
// Stripe is given with the free days the cloud says for the same moment.
import { describe, it, expect } from 'vitest';
import { createGateway, memoryObjects } from '../cloud/gateway/gateway.mjs';
import { PLANS, TEAM, teamFreeDays } from '../cloud/gateway/plans.mjs';
import { TERMS_VERSION } from '../cloud/gateway/terms.mjs';
import { stripeClient } from '../cloud/gateway/stripe.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const DAY = 24 * 60 * 60_000;
const MADE = Date.UTC(2026, 10, 17, 9);
const ENDS = MADE + TEAM.trialDays * DAY;

// The free days the cloud says at `at`, and the ones the checkout then gives Stripe.
async function checkoutTrialDays(at: number, { freeUntil = null as number | null, hadSubscription = false } = {}): Promise<{ checkout: number; says: number }> {
  let form: Record<string, string> = {};
  const fetchImpl = async (url: string, init: { method: string; body?: string }) => {
    const u = new URL(url);
    const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
    if (u.pathname === '/v1/prices') return json(200, { data: [{ id: 'price_team' }] });
    if (u.pathname === '/v1/checkout/sessions') { form = Object.fromEntries(new URLSearchParams(init.body)); return json(200, { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }); }
    return json(404, { error: { message: 'not faked' } });
  };
  const team = { id: 'team-1', createdAt: MADE, freeUntil, members: [A], owners: [A] };
  const objects = memoryObjects();
  if (hadSubscription) await objects.put('ledger/teams/team-1.json', JSON.stringify({ plan: 'none', seats: 0, stripe: { customer: 'cus_1', subscription: 'sub_old', status: 'canceled', paid: true } }));
  const gw = createGateway({
    agentcore: { async invoke() { return { ok: true }; }, async stop() {} },
    links: { get: async (k: string) => k, put: async (k: string) => k, head: async (k: string) => k },
    removeObject: async () => {},
    objects,
    whoIs: async (t: string) => (t === 'session-a' ? { id: A } : null),
    teams: async (p: string) => (team.members.includes(p) ? team : null),
    stripe: stripeClient({ key: 'sk_test_x', webhookSecret: 'whsec_x', fetchImpl }),
    now: () => at,
    plans: PLANS,
  });
  const key = (await gw.handle({ method: 'POST', path: '/v1/devices', headers: { authorization: 'Bearer session-a' }, body: JSON.stringify({ acceptedTerms: TERMS_VERSION }) })).body.key;
  const me = (await gw.handle({ method: 'GET', path: '/v1/me', headers: { authorization: `Bearer ${key}` }, body: '' })).body;
  await gw.handle({ method: 'POST', path: '/v1/checkout', headers: { authorization: `Bearer ${key}`, host: 'gw.example.on.aws' }, body: JSON.stringify({ plan: 'team' }) });
  const days = form['subscription_data[trial_period_days]'];
  return { checkout: days ? Number(days) : 0, says: me.teamFreeDays ?? 0 };
}

describe('the free days a team has left', () => {
  it('are none at exactly 2 days left, which Stripe will not trial', () => {
    expect(teamFreeDays(ENDS, ENDS - 2 * DAY)).toBe(0);
  });
  it('are 3 just past 2 days left, rounded up as the checkout rounds them', () => {
    expect(teamFreeDays(ENDS, ENDS - 2 * DAY - 1)).toBe(3);
    expect(teamFreeDays(ENDS, ENDS - 3 * DAY)).toBe(3);
  });
  it('are none at the end and after it', () => {
    expect(teamFreeDays(ENDS, ENDS)).toBe(0);
    expect(teamFreeDays(ENDS, ENDS + DAY)).toBe(0);
  });
  it('are all 7 for a team made today', () => {
    expect(teamFreeDays(ENDS, MADE + 60_000)).toBe(TEAM.trialDays);
  });
  // Since 2026-11-21 the week runs from the checkout, once a team (w-61142123a4).
  it('are what the team checkout gives Stripe, whenever the team was made, with days given by hand or without', async () => {
    const cases: Array<[number, Parameters<typeof checkoutTrialDays>[1], number]> = [
      [MADE + 60_000, {}, 7],
      [ENDS + 30 * DAY, {}, 7],
      [MADE + DAY, { freeUntil: MADE + 3 * DAY }, 7],
      [MADE + DAY, { freeUntil: MADE + 11.5 * DAY }, 11],
      [MADE + DAY, { hadSubscription: true }, 0],
      [MADE + DAY, { hadSubscription: true, freeUntil: MADE + 4 * DAY }, 3],
      [MADE + DAY, { hadSubscription: true, freeUntil: MADE + 3 * DAY }, 0],
    ];
    for (const [at, opts, days] of cases) expect(await checkoutTrialDays(at, opts)).toEqual({ checkout: days, says: days });
  });
});
