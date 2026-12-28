// A FULL MAC OFFERS THE CLOUD TO SOMEONE WHO HAS IT.
//
// The founder designed this flow on 2026-10-13 in the cloud buildout thread
// (w-1dc7ee2408): never a pop-up, a last row in the list ("This computer is
// running all it can. 2 threads are waiting." with "Start them in the cloud")
// and a card on the board. It also offered a plan to someone with none, and
// the next plan up once the hours ran out. No plan is sold since December 2026
// (tests/no-screen-offers-a-cloud-plan), so the row now shows only to someone
// whose cloud can take the threads.
//
// The sentence said "This Mac" until 2026-10-26, which is what a Linux box
// read (w-ddd9cc8f34). It names this computer now, and the guard is in
// tests/the-screens-never-name-a-mac.
import { describe, it, expect } from 'vitest';
import { cloudOffer } from '../renderer/src/cloud-upgrade';

const managed = (extra = {}) => ({ setUp: true, managed: true, mode: 'full', running: 0, month: { runs: 0, agentHours: 0, estimatedCost: 0, costPerAgentHour: null }, ...extra });
const signedOut = { setUp: false, offered: true, mode: 'full', running: 0 };
const pro = { signedIn: true, plan: 'pro', unlimited: false, agents: 10, hoursPerMonth: 400, running: 6, usedSeconds: 88 * 3600 };

describe('when the Mac is full and threads wait', () => {
  it('a seat on a team that pays is asked to start them in the cloud, which signs in', () => {
    expect(cloudOffer({ cloud: signedOut, plan: null, waiting: 2, macFull: true, teamPays: true }))
      .toEqual({ say: 'This computer is running all it can.', waiting: '2 threads are waiting.', go: { label: 'Start them in the cloud', act: 'sign-in' } });
    expect(cloudOffer({ cloud: signedOut, plan: null, waiting: 1, macFull: true, teamPays: true })?.go).toEqual({ label: 'Start it in the cloud', act: 'sign-in' });
  });

  it('someone with no plan is offered nothing, signed in or not', () => {
    expect(cloudOffer({ cloud: signedOut, plan: null, waiting: 2, macFull: true })).toBe(null);
    expect(cloudOffer({ cloud: managed(), plan: { signedIn: true, plan: 'none', agents: 0 }, waiting: 1, macFull: true })).toBe(null);
    expect(cloudOffer({ cloud: managed({ mode: 'mac' }), plan: { signedIn: true, plan: 'none', agents: 0 }, waiting: 1, macFull: true })).toBe(null);
  });

  it('with a plan and the cloud off, the row turns the cloud on', () => {
    expect(cloudOffer({ cloud: managed({ mode: 'mac' }), plan: pro, waiting: 3, macFull: true })?.go).toEqual({ label: 'Start them in the cloud', act: 'cloud-on' });
    expect(cloudOffer({ cloud: { ...managed({ mode: 'mac' }), managed: false }, plan: null, waiting: 3, macFull: true })?.go).toEqual({ label: 'Start them in the cloud', act: 'cloud-on' });
  });

  it('with a plan and the cloud on, nothing is offered: the cloud takes them', () => {
    expect(cloudOffer({ cloud: managed(), plan: pro, waiting: 3, macFull: true })).toBe(null);
  });

  it('a copy of the app with no cloud offers nothing', () => {
    expect(cloudOffer({ cloud: null, plan: null, waiting: 3, macFull: true, teamPays: true })).toBe(null);
    expect(cloudOffer({ cloud: { ...signedOut, offered: false }, plan: null, waiting: 3, macFull: true, teamPays: true })).toBe(null);
  });

  it('nothing waiting, or a Mac with room, offers nothing', () => {
    expect(cloudOffer({ cloud: signedOut, plan: null, waiting: 0, macFull: true, teamPays: true })).toBe(null);
    expect(cloudOffer({ cloud: signedOut, plan: null, waiting: 2, macFull: false, teamPays: true })).toBe(null);
  });
});

describe('when the plan has no room', () => {
  it('says the month\'s hours are used up, on any plan, with nothing to buy', () => {
    const max = { ...pro, plan: 'max', unlimited: true, agents: null, hoursPerMonth: 3000 };
    const cloud = managed({ noRoom: { error: 'hours', message: null } });
    expect(cloudOffer({ cloud, plan: pro, waiting: 2, macFull: true })).toEqual({ say: 'This month\'s 400 hours are used up.', waiting: '2 threads are waiting.', go: null });
    expect(cloudOffer({ cloud, plan: max, waiting: 1, macFull: false })).toEqual({ say: 'This month\'s 3,000 hours are used up.', waiting: '1 thread is waiting.', go: null });
  });

  // No plan limits how many run at once since 2026-11-16.
  it('says when the ceiling one account can run at once is reached', () => {
    const o = cloudOffer({ cloud: managed({ noRoom: { error: 'agents', message: null } }), plan: pro, waiting: 2, macFull: true });
    expect(o).toEqual({ say: '200 cloud agents are running, the most one account can run at once.', waiting: '2 threads are waiting.', go: null });
  });
});
