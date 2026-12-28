// WHAT THE CLOUD SAYS TO SOMEONE WHO ALREADY HAS IT: a last row in the list and
// a card on the board when threads wait, and their plan on Settings › Plan and
// Billing. Agentbox sells no cloud plan any more, so nothing here starts or
// changes one (tests/no-screen-offers-a-cloud-plan).
import { PLANS } from '../../cloud/gateway/plans.mjs';
import { Name } from '../../shared/product-name.mjs';
import type { CloudStatus } from './cloud-menu';
import type { CloudPlan } from './types';

type PaidPlan = 'pro' | 'plus' | 'max';
const NAME: Record<PaidPlan, string> = { pro: 'Pro', plus: 'Plus', max: 'Max' };
const n = (x: number) => x.toLocaleString('en-US');
const paidOf = (plan: CloudPlan | null): PaidPlan | null => (plan?.plan && plan.plan in NAME ? (plan.plan as PaidPlan) : null);

export interface OfferGo { label: string; act: 'sign-in' | 'cloud-on' }
export interface Offer { say: string; waiting: string; go: OfferGo | null }

export function cloudOffer({ cloud, plan, waiting, macFull, teamPays = false }: {
  cloud: Pick<CloudStatus, 'setUp' | 'offered' | 'managed' | 'mode' | 'noRoom'> | null;
  plan: CloudPlan | null;
  waiting: number;
  macFull: boolean;
  /** A seat on a team that pays, which only needs signing in to. */
  teamPays?: boolean;
}): Offer | null {
  if (!cloud || waiting <= 0) return null;
  const them = waiting === 1 ? 'it' : 'them';
  const waitingLine = waiting === 1 ? '1 thread is waiting.' : `${waiting} threads are waiting.`;
  const room = cloud.noRoom?.error;
  const paid = paidOf(plan);
  if (paid && room === 'hours') {
    const say = plan?.trial ? `Your ${n(plan.trial.hours)} trial hours are used.` : `This month's ${n(plan?.hoursPerMonth ?? PLANS[paid].hoursPerMonth)} hours are used up.`;
    return { say, waiting: waitingLine, go: null };
  }
  // No plan limits how many run at once; this is the ceiling one account shares with nobody.
  if (paid && room === 'agents') return { say: `${PLANS[paid].agents} cloud agents are running, the most one account can run at once.`, waiting: waitingLine, go: null };
  if (!macFull) return null;
  const go = (act: OfferGo['act']): Offer => ({ say: 'This computer is running all it can.', waiting: waitingLine, go: { label: `Start ${them} in the cloud`, act } });
  if (!cloud.setUp) return cloud.offered && teamPays ? go('sign-in') : null;
  if (cloud.managed && (!plan || plan.plan === 'none')) return null;
  return cloud.mode === 'mac' ? go('cloud-on') : null;
}

export interface PlanSummary {
  name: string; price: string; who: string;
  /** Whether Stripe bills it, so there is a billing page to open. */
  manage: boolean;
  /** Over the meters. A team's plan has a page of its own (team/TeamBilling.tsx). */
  period: string;
  agents: { line: string; percent: number };
  hours: { label: string; line: string; percent: number };
}

/** The top of Settings › Plan and Billing: the plan paid for, and this month's agents and hours as meters. */
export function planSummary(plan: CloudPlan | null): PlanSummary | null {
  const mine = paidOf(plan);
  if (!plan || !mine) return null;
  const running = plan.running ?? 0;
  const hoursAll = plan.hoursPerMonth ?? PLANS[mine].hoursPerMonth;
  const manage = plan.billing !== 'given';
  const trial = plan.trial;
  return {
    name: `${Name} Cloud ${NAME[mine]}`,
    price: trial ? 'Free trial' : `$${PLANS[mine].dollarsPerMonth} a month`,
    who: trial ? (trial.usedSeconds >= trial.hours * 3600 ? `Your ${n(trial.hours)} trial hours are used` : `then $${PLANS[mine].dollarsPerMonth} a month`) : manage ? 'Billed monthly by Stripe' : 'Set up for you, nothing to pay',
    manage,
    period: trial ? 'Your trial' : 'This month',
    agents: plan.unlimited
      ? { line: `${running} running, no limit`, percent: 0 }
      : { line: `${running} of ${plan.agents ?? 0} running`, percent: Math.min(100, Math.round((running / Math.max(1, plan.agents ?? 1)) * 100)) },
    hours: trial
      ? trialLeft(trial.hours, trial.usedSeconds)
      : { label: 'Hours used', line: `${n(Math.floor((plan.usedSeconds ?? 0) / 3600))} of ${n(hoursAll)} hours`, percent: usedPercent(plan) },
  };
}

// The trial's hours never renew, so it says what is left; rounded up, so 0 means none.
const trialLeft = (hours: number, usedSeconds: number) => {
  const left = Math.max(0, hours * 3600 - usedSeconds) / 3600;
  return { label: 'Trial hours left', line: `${n(Math.min(hours, Math.ceil(left * 10) / 10))} of ${n(hours)}`, percent: hours > 0 ? Math.round((left / hours) * 100) : 0 };
};

const usedPercent = (plan: CloudPlan) => Math.min(100, Math.round(((plan.usedSeconds ?? 0) / 3600 / Math.max(1, plan.hoursPerMonth ?? 1)) * 100));
