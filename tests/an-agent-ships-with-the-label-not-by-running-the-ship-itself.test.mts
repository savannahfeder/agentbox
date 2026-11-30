// An agent in a task folder of a project the app ships ran `npm run ship`
// itself, as CLAUDE.md tells a person to, instead of adding the `ship` label
// its brief asked for. Its push had no GitHub sign-in, so it parked the thread
// on a "GitHub sign-in is missing" row, and the change the person had said to
// ship sat unshipped for about 17 hours (w-3a42448afd, 2026-11-30). The app's
// own ship queue had the sign-in all along. Reproduced by running the real
// scripts/ship.mjs in a dummy task folder with the app's ship settings named.

import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { shipsThroughTheApp } from '../scripts/lib/ship-rules.mjs';
import { runScript, SHIP_SETTINGS_ENV } from '../main/ship-queue.mts';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 'Someone', GIT_AUTHOR_EMAIL: 'someone@example.com', GIT_COMMITTER_NAME: 'Someone', GIT_COMMITTER_EMAIL: 'someone@example.com' };
delete gitEnv.AGENTBOX_SHIP_SETTINGS;
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env: gitEnv, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// A checkout the app ships, with one task folder on its own branch and a remote that is never reached.
function world(base: (app: string) => string | null) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ship-by-label-')));
  made.push(dir);
  const app = path.join(dir, 'app');
  fs.mkdirSync(app);
  git(app, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(app, 'a.txt'), 'one\n');
  git(app, 'add', '-A');
  git(app, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'first');
  git(app, 'remote', 'add', 'origin', path.join(dir, 'nowhere.git'));
  const folder = path.join(app, '.claude/worktrees/w-1');
  git(app, 'worktree', 'add', '-q', '-b', 'agentbox/w-1', folder);
  const settings = path.join(dir, 'ship.json');
  const to = base(app);
  fs.writeFileSync(settings, JSON.stringify(to ? { 'some-project': { script: 'scripts/ship.mjs', base: to } } : {}));
  return { dir, app, folder, settings, commonDir: path.join(app, '.git') };
}

const runShip = (cwd: string, settings: string | null) => spawnSync(process.execPath, [path.resolve(import.meta.dirname, '..', 'scripts/ship.mjs')], {
  cwd, encoding: 'utf8', timeout: 60_000,
  env: { ...gitEnv, GIT_TERMINAL_PROMPT: '0', ...(settings ? { AGENTBOX_SHIP_SETTINGS: settings } : {}) },
});

describe('an agent ships with the label, not by running the ship itself', () => {
  it('refuses at once in a task folder of a checkout the app ships, and says to add the label', () => {
    const w = world((app) => app);
    const r = runShip(w.folder, w.settings);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/add the label `ship`/);
    expect(r.stderr).not.toMatch(/git fetch origin/);
  });

  it('finds the checkout behind a linked path', () => {
    const w = world(() => null);
    const link = path.join(w.dir, 'linked');
    fs.symlinkSync(w.app, link);
    const settings = { 'some-project': { script: 'scripts/ship.mjs', base: link } };
    expect(shipsThroughTheApp({ root: w.folder, commonDir: w.commonDir, settings })).toMatch(/add the label `ship`/);
  });

  it('lets a ship go on where the app does not ship that checkout', () => {
    const w = world(() => path.join(os.tmpdir(), 'some-other-checkout'));
    const r = runShip(w.folder, w.settings);
    expect(r.stderr).not.toMatch(/add the label `ship`/);
    expect(r.stderr).toMatch(/git fetch origin/);
  });

  it('lets a ship go on outside the app, where no settings are named', () => {
    const w = world((app) => app);
    const r = runShip(w.folder, null);
    expect(r.stderr).not.toMatch(/add the label `ship`/);
  });

  it('leaves the app\'s own ship of the task folder alone, which never names the settings', () => {
    const w = world(() => null);
    const settings = { 'some-project': { script: 'scripts/ship.mjs', base: w.app } };
    expect(shipsThroughTheApp({ root: w.folder, commonDir: w.commonDir, settings })).toMatch(/label/);
    expect(shipsThroughTheApp({ root: w.app, commonDir: w.commonDir, settings })).toBeNull();
    expect(shipsThroughTheApp({ root: w.folder, commonDir: w.commonDir, settings: { 'some-project': { base: w.app } } })).toBeNull();
    expect(shipsThroughTheApp({ root: w.folder, commonDir: w.commonDir, settings: null })).toBeNull();
  });

  it('never names the settings to the ship the app runs itself', async () => {
    const w = world((app) => app);
    const script = path.join(w.app, 'scripts/ship.mjs');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(script, 'console.log(`named: ${process.env.AGENTBOX_SHIP_SETTINGS ?? "nothing"}`);\n');
    const r = await runScript(script, w.folder, { base: w.app, env: { ...gitEnv, [SHIP_SETTINGS_ENV]: w.settings } });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/named: nothing/);
  });
});

