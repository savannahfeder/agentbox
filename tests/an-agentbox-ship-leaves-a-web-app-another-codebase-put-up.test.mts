// AN AGENTBOX SHIP LEAVES ALONE A WEB APP THAT ANOTHER CODEBASE PUT UP.
//
// app.agentbox.ac served Dream's build (its stamp a Dream commit, titled
// "Dream"). An Agentbox ship of a link-colour change read that stamp, did not
// know the commit, took that as "behind", and put Agentbox's build over it: the
// page then read "Agentbox" (measured 2026-12-05 from the live page's stamp
// and title). The ship fetches main first, so a stamp it does not know is not
// an older Agentbox build; it is another codebase's, and stays.
import { describe, it, expect } from 'vitest';
import { deployWebApp } from '../scripts/lib/web-app-deploy.mjs';

const HEAD = '0123456789abcdef0123456789abcdef01234567';
const OURS = 'fedcba9876543210fedcba9876543210fedcba98';
const DREAMS = '4cfbe1561d8b2bfb0b0a6c0b1c17fc49743c389c';

const ship = (live: string) => {
  const ran: string[] = [];
  const said: string[] = [];
  const opts = {
    site: 'https://app.agentbox.ac',
    head: () => HEAD,
    mainTip: () => HEAD,
    fetchPage: async () => live,
    changedSince: () => ['renderer/src/styles.css'],
    known: (sha: string) => sha === OURS,
    deploy: () => { ran.push('deploy'); return { ok: true }; },
    log: (line: string) => said.push(line),
  };
  return { ran, said, opts };
};
const stamp = (sha: string) => `<title>x</title><meta name="agentbox-build" content="${sha} 2026-12-04T23:22:37.434Z">`;

describe('an Agentbox ship that changed the screens', () => {
  it('leaves the site when its live build is a commit this repository does not have', async () => {
    const s = ship(stamp(DREAMS));
    expect(await s.opts.fetchPage()).toContain(DREAMS);
    expect(await deployWebApp(s.opts)).toMatchObject({ deployed: false });
    expect(s.ran).toEqual([]);
    expect(s.said.join('\n')).toMatch(/another codebase/i);
    expect(s.said.join('\n')).toContain(DREAMS.slice(0, 7));
  });

  it('still puts it up over an older build of its own', async () => {
    const s = ship(stamp(OURS));
    expect(await deployWebApp(s.opts)).toMatchObject({ deployed: true });
    expect(s.ran).toEqual(['deploy']);
  });

  it('still puts it up where nothing stamped is live yet', async () => {
    const s = ship('<html><head></head></html>');
    expect(await deployWebApp(s.opts)).toMatchObject({ deployed: true });
  });
});
