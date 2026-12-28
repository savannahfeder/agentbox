// NO SCREEN OFFERS A CLOUD PLAN.
//
// Agentbox stopped selling cloud plans in December 2026 and its Stripe prices
// were switched off, but the app still offered them: the setup's "Upgrade to
// Pro." page, three plan cards in Settings, "Try Pro free for 7 days" on the
// Team page and in Settings › Team, "See plans" on Files, "Choose a plan" in
// the cloud setup, and "Move to Plus" in the list. Measured by drawing each
// screen in a browser as a person with no plan, on Pro, in a trial, and on a
// free team. Someone who already pays keeps their hours and Manage billing.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cloudOffer, planSummary } from '../renderer/src/cloud-upgrade.ts';
import { cloudShows, type CloudStatus } from '../renderer/src/cloud-menu.ts';
import { setupStep } from '../renderer/src/cloud-setup-step.ts';
import { SETUP } from '../renderer/src/cloud-setup.ts';
import { pagesOn, searchSettings } from '../renderer/src/settings-search.ts';
import { setupSteps } from '../renderer/src/setup-split.ts';
import { CloudSetup } from '../renderer/src/components/CloudSetup.tsx';
import { CloudPlansPage } from '../renderer/src/components/Settings.tsx';
import { StartTeam } from '../renderer/src/team/StartTeam.tsx';
import { TeamBilling } from '../renderer/src/team/TeamBilling.tsx';
import { TeamPage } from '../renderer/src/team/TeamPage.tsx';
import type { CloudPlan } from '../renderer/src/types.ts';

globalThis.React = React;
const root = new URL('..', import.meta.url).pathname;
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
const draw = (component: unknown, props: object) => text(renderToStaticMarkup(React.createElement(component as React.FC<object>, props)));

const OFFER = /Try (Pro|Plus|Max)|Start (Pro|Plus|Max)|Choose (Pro|Plus|Max|a plan)|Switch to (Pro|Plus|Max)|Move to (Plus|Max)|Upgrade to Pro|free for 7 days|See plans|Change plan|Pay for \d/;

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : sources(at);
    return /\.(tsx?|mts|cjs)$/.test(e.name) ? [at] : [];
  });
}

describe('the app’s code', () => {
  const files = [...sources('renderer/src'), ...sources('mobile/src'), ...sources('main'), ...sources('shared'), 'preload.cjs'];
  it('is all read', () => {
    expect(files.length).toBeGreaterThan(300);
  });
  it('says no offer of a plan anywhere', () => {
    expect(files.filter((f) => OFFER.test(fs.readFileSync(path.join(root, f), 'utf8')))).toEqual([]);
  });
  it('has no way to open a checkout', () => {
    expect(files.filter((f) => /cloudAccountPay|cloud-account-pay|payForCloud|\/v1\/checkout|checkout\.stripe\.com/.test(fs.readFileSync(path.join(root, f), 'utf8')))).toEqual([]);
  });
});

describe('the setup', () => {
  const base = { chats: 2, team: true, teammates: false, project: true, signedIn: false };
  it('goes from the account to the look, with nothing to buy between', () => {
    expect(setupSteps(base)).toEqual(['chats', 'account', 'look']);
    expect(setupSteps({ ...base, signedIn: true })).toEqual(['chats', 'look']);
    expect(setupSteps({ ...base, signedIn: true, onTeam: true })).toEqual(['chats', 'look']);
  });
  it('still asks someone invited to a team to join it', () => {
    expect(setupSteps({ ...base, invited: true })).toEqual(['chats', 'account', 'join', 'look']);
  });
});

describe('the cloud button', () => {
  const cloud = (over: object) => ({ setUp: true, managed: true, mode: 'full', running: 0, ...over }) as unknown as CloudStatus;
  const signedOut = cloud({ setUp: false, managed: false, offered: true });
  it('is not drawn for someone who never had a plan', () => {
    expect(cloudShows(signedOut, false)).toBe(false);
    expect(cloudShows(cloud({ plan: 'none' }), false)).toBe(false);
    expect(cloudShows(null, true)).toBe(false);
  });
  it('is drawn for a plan, and for a cloud on the person’s own AWS account', () => {
    expect(cloudShows(cloud({ plan: 'pro' }), false)).toBe(true);
    expect(cloudShows(cloud({ managed: false }), false)).toBe(true);
  });
  it('is drawn, to sign in with, for a seat on a team that pays', () => {
    expect(cloudShows(signedOut, true)).toBe(true);
  });
});

describe('the cloud setup', () => {
  const cloud = { setUp: true, managed: true, offered: false, mode: 'full', whenOn: 'full', running: 0, accounts: [], signIns: [] };
  it('opens on a step for the plan the account has', () => {
    expect(setupStep({ managed: true, plan: { signedIn: true, plan: 'none' } as CloudPlan })).toBe('no-plan');
    expect(setupStep({ managed: true, plan: { signedIn: true, plan: 'pro' } as CloudPlan })).toBe('accounts');
    expect(setupStep({ managed: true, plan: { signedIn: false } as CloudPlan })).toBe('accounts');
    expect(setupStep({ managed: true, plan: null })).toBe('loading');
    expect(setupStep({ managed: false, plan: null })).toBe('accounts');
  });
  it('tells an account with no plan that none is sold, and asks it for nothing', () => {
    const t = draw(CloudSetup, { cloud, plan: { signedIn: true, plan: 'none' }, onMode: () => {}, onClose: () => {} });
    expect(t).toContain(SETUP.noPlanHead);
    expect(t).not.toContain(SETUP.homeLede);
    expect(t).not.toMatch(/\$\d/);
  });
});

describe('Settings', () => {
  const pages = (over: object) => pagesOn({ team: true, cloud: true, files: true, rooms: false, ...over }).map((p) => p.id);
  it('has Plan and Billing only where there is a plan to see', () => {
    expect(pages({})).toContain('cloud');
    expect(pages({ cloud: false })).not.toContain('cloud');
  });
  it('finds billing by name, and no way to change plan', () => {
    const labels = (q: string) => searchSettings(q, { pages: pages({}) }).map((h) => h.label);
    expect(labels('billing').length).toBeGreaterThan(0);
    expect(labels('change plan')).not.toContain('Change plan');
  });
  it('asks a signed-out person only whether they already have a plan', () => {
    const t = draw(CloudPlansPage, { signedIn: false, onSignIn: () => {} });
    expect(t).toContain('Already have a cloud plan?');
    expect(t).toContain('Sign in');
    expect(t).not.toMatch(/\$\d/);
  });
});

describe('someone who already pays', () => {
  const pro = { signedIn: true, plan: 'pro', unlimited: true, agents: null, hoursPerMonth: 400, running: 0, usedSeconds: 0, billing: 'stripe' } as unknown as CloudPlan;
  it('keeps their plan, its price and Manage billing', () => {
    expect(planSummary(pro)).toMatchObject({ name: 'Agentbox Cloud Pro', price: '$40 a month', manage: true });
  });
  it('is told when the month’s hours are used up, with nothing to buy', () => {
    const cloud = { setUp: true, managed: true, mode: 'full', noRoom: { error: 'hours', message: null } } as unknown as CloudStatus;
    expect(cloudOffer({ cloud, plan: pro, waiting: 1, macFull: true })).toEqual({ say: "This month's 400 hours are used up.", waiting: '1 thread is waiting.', go: null });
  });
});

describe('the Team page', () => {
  const me = { id: 'p-dana', name: 'Dana Whitfield', email: 'dana@example.test' };
  const team = { trial: true, endsAt: Date.UTC(2026, 11, 30), seats: 0, members: 1, owner: true, agents: null, running: 0, hours: 50, usedSeconds: 0, people: [{ id: me.id, usedSeconds: 0, running: 0 }] };
  const billing = (over: object) => draw(TeamBilling, { team: { ...team, ...over }, people: [{ ...me, role: 'owner' }], meId: me.id, billing: null, now: Date.UTC(2026, 11, 26) });
  it('with no team, sends you to a teammate for an invite', () => {
    expect(draw(StartTeam, { me })).toBe('DW Ask a teammate to invite you They invite dana@example.test, and it shows up here within a few seconds.');
  });
  it('on a free team, says inviting needs Pro and offers none', () => {
    const t = draw(TeamPage, { team: { configured: true, signedIn: true, me, team: { id: 't-1', name: 'Northwind' }, invites: [], people: [{ ...me, role: 'owner' }], cards: [], multiplayer: true, pro: false } });
    expect(t).toContain('Inviting people needs Pro, which is no longer sold.');
    expect(t).not.toMatch(OFFER);
  });
  it('in a trial with no card, shows its days and hours and nothing to pay', () => {
    const t = billing({});
    expect(t).toContain("4 days left in your team's trial");
    expect(t).not.toMatch(/\$\d|Manage billing/);
  });
  it('with a card in, keeps its price and Manage billing', () => {
    expect(billing({ seats: 1 })).toContain('Manage billing');
    expect(billing({ trial: false, endsAt: null, seats: 1 })).toMatch(/Team · \$40 a month.*Manage billing/);
  });
});
