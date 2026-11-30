// A PROJECT TIED TO AN ENDED ACCOUNT SAYS SO ON ITS THREAD (2026-11-30).
//
// What broke: a power tester tied one project to a Claude account whose
// subscription had ended while the app as a whole ran on another. A thread in
// that project died on "Claude Code can't use your Claude subscription", and
// its row read "Nothing came back" with Try again instead of the cause. The
// check for "this work has moved to another account" compared the dead run's
// account with the app-wide one, not the project's, so it answered yes and the
// sentence naming the cause was never written. Reproduced here on a bare
// supervisor with two logins and a project tie.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Supervisor } from '../main/supervisor.mts';

let home: string;
const login = (dir: string, uuid: string) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: uuid, emailAddress: `${uuid}@example.com` } }));
};
beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tied-ended-')));
  login(home, 'ended');
  login(path.join(home, '.claude-3'), 'other');
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

type Bare = Supervisor & Record<string, any>;
const other = () => path.join(home, '.claude-3');
const bare = ({ active, tied }: { active: string; tied?: Record<string, string> }): Bare => {
  const s = Object.create(Supervisor.prototype) as Bare;
  const profiles = ['default', other()];
  s.config = { home, authProfiles: profiles, activeAccount: { claude: active }, projectAccounts: tied ?? {} };
  s._profiles = () => [...profiles];
  s._fruitless = {};
  return s;
};
const item = { id: 'w-a', product: 'payments', engine: 'claude', status: 'open' } as any;
const diedOn = (s: Bare, profile: string) => ({ accountFault: { account: s._accountKey('claude', profile) } });

describe('a run that died on the account its project is tied to', () => {
  it('is not taken as work that moved to the app-wide account', () => {
    const s = bare({ active: other(), tied: { payments: 'default' } });
    expect(s._runsAgainElsewhere(item, diedOn(s, 'default'))).toBe(false);
  });

  it('has moved on once the project is tied to the other account', () => {
    const s = bare({ active: other(), tied: { payments: other() } });
    expect(s._runsAgainElsewhere(item, diedOn(s, 'default'))).toBe(true);
  });

  it('still moves on for an untied project when the app-wide account changed', () => {
    const s = bare({ active: other() });
    expect(s._runsAgainElsewhere(item, diedOn(s, 'default'))).toBe(true);
  });

  it('has not moved on for an untied project on the account it died on', () => {
    const s = bare({ active: 'default' });
    expect(s._runsAgainElsewhere(item, diedOn(s, 'default'))).toBe(false);
  });
});
