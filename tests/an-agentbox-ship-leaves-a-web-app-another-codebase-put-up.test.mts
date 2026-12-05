// AN AGENTBOX SHIP LEAVES ALONE A WEB APP THAT ANOTHER CODEBASE PUT UP.
//
// app.agentbox.ac served Dream's build (its stamp a Dream commit, titled
// "Dream"). An Agentbox ship of a link-colour change read that stamp, did not
// know the commit, took that as "behind", and put Agentbox's build over it: the
// page then read "Agentbox" (measured 2026-12-05 from the live page's stamp
// and title). The ship fetches main first, so a stamp it does not know is not
// an older Agentbox build; it is another codebase's, and stays.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { deployWebApp, isOnMain } from '../scripts/lib/web-app-deploy.mjs';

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

// The ship that carried the check above still put Agentbox over Dream: the app
// runs the app folder's ship script, from before the check. A commit this
// checkout can read is not enough either, since another codebase's commits can
// sit in the same object store, so "ours" means on this repository's main.
describe('a build counts as this repository\'s only when it is on its main', () => {
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).trim();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ours-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'agentbox');
  const ours = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'update-ref', 'refs/remotes/origin/main', ours);
  git(dir, 'checkout', '-q', '--orphan', 'dream');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'dream');
  const theirs = git(dir, 'rev-parse', 'HEAD');

  it('a commit on main is ours', () => {
    expect(isOnMain(dir, ours)).toBe(true);
  });
  it('another codebase\'s commit in the same store is not', () => {
    expect(git(dir, 'cat-file', '-t', theirs)).toBe('commit');
    expect(isOnMain(dir, theirs)).toBe(false);
  });
  it('a commit that is nowhere here is not', () => {
    expect(isOnMain(dir, 'a'.repeat(40))).toBe(false);
  });
  it('the ship asks it', () => {
    const src = fs.readFileSync(new URL('../scripts/lib/web-app-deploy.mjs', import.meta.url), 'utf8');
    expect(src).toMatch(/known: \(sha\) => isOnMain\(root, sha\)/);
  });
});
