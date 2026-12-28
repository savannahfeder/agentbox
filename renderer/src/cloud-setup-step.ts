// Which step the cloud's setup screen opens on. A signed-in cloud needs a plan
// before it asks for any Claude or Codex account, and Agentbox sells none any
// more, so an account without one is told so. Until the plan has been read it
// shows neither, so nobody sees the accounts flash first.
import type { CloudPlan } from './types';

export function setupStep({ managed, plan }: { managed?: boolean; plan: CloudPlan | null }): 'loading' | 'no-plan' | 'accounts' {
  if (!managed) return 'accounts';
  if (!plan) return 'loading';
  return plan.signedIn !== false && plan.plan === 'none' ? 'no-plan' : 'accounts';
}
