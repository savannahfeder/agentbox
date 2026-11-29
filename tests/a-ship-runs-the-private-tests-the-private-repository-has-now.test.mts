// A ship's push hook runs the private skill tests from the task folder's own
// copy of `.claude/skills`, which is copied when the folder is made and was
// brought up to date only when the task had changed something in it. A task
// that changed nothing there kept a copy days old, so its ship was refused
// for tests the private repository had already fixed, and the thread sat
// blocked (w-3e516bd973, then w-c98a364cb8 holding w-cd50b2ea49). Measured by
// building a task copy one commit behind its remote and shipping it: the copy
// stayed on the old commit.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { pushPrivateFolder } from '../scripts/lib/private-folder.mjs';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const env = { ...process.env, GIT_AUTHOR_NAME: 'Someone', GIT_AUTHOR_EMAIL: 'someone@example.com', GIT_COMMITTER_NAME: 'Someone', GIT_COMMITTER_EMAIL: 'someone@example.com' };
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const read = (file: string) => fs.readFileSync(file, 'utf8');

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'private-current-'));
  made.push(dir);
  const remote = path.join(dir, 'private.git');
  const seed = path.join(dir, 'seed');
  git(dir, 'init', '-q', '--bare', '-b', 'main', remote);
  git(dir, 'clone', '-q', remote, seed);
  git(seed, 'config', 'commit.gpgsign', 'false');
  put(path.join(seed, 'tests/a-skill.test.mts'), 'old\n');
  git(seed, 'add', '-A');
  git(seed, 'commit', '-q', '-m', 'first');
  git(seed, 'push', '-q', 'origin', 'HEAD:main');
  const folder = path.join(dir, 'task');
  fs.mkdirSync(folder);
  fs.symlinkSync(path.resolve(import.meta.dirname, '..', 'scripts'), path.join(folder, 'scripts'));
  put(path.join(folder, '.agentbox/private.json'), JSON.stringify({ path: '.claude/skills', url: remote }));
  const at = path.join(folder, '.claude/skills');
  git(dir, 'clone', '-q', remote, at);
  git(at, 'config', 'commit.gpgsign', 'false');
  const fixedUpstream = () => {
    put(path.join(seed, 'tests/a-skill.test.mts'), 'fixed\n');
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', 'Fix the test');
    git(seed, 'push', '-q', 'origin', 'HEAD:main');
  };
  return { remote, folder, at, fixedUpstream };
}

describe('a ship and a private folder older than its repository', () => {
  it('brings a copy that changed nothing up to the repository before the tests run', () => {
    const w = world();
    w.fixedUpstream();
    const r = pushPrivateFolder(w.folder, { message: 'x', env });
    expect(r).toMatchObject({ pushed: false, caughtUp: 1 });
    expect(r.why).toBeUndefined();
    expect(read(path.join(w.at, 'tests/a-skill.test.mts'))).toBe('fixed\n');
    expect(git(w.at, 'status', '--porcelain')).toBe('');
    expect(git(w.at, 'rev-parse', 'HEAD')).toBe(git(w.remote, 'rev-parse', 'main'));
  });

  it('leaves a copy already at the repository as it is', () => {
    const w = world();
    const before = git(w.at, 'rev-parse', 'HEAD');
    expect(pushPrivateFolder(w.folder, { message: 'x', env })).toEqual({ pushed: false });
    expect(git(w.at, 'rev-parse', 'HEAD')).toBe(before);
  });

  it('still pushes its own edit, on top of the newer repository', () => {
    const w = world();
    w.fixedUpstream();
    put(path.join(w.at, 'unslop/SKILL.md'), 'mine\n');
    expect(pushPrivateFolder(w.folder, { message: 'Mine', env })).toMatchObject({ pushed: true, commits: 1 });
    expect(read(path.join(w.at, 'tests/a-skill.test.mts'))).toBe('fixed\n');
  });

  // On main's macOS run (2026-11-28) the first case above failed once with the
  // copy's tree updated but its index and refs never handed back. Git 2.47+
  // starts maintenance in the background after a fetch; its lock in the copy
  // can vanish while the hand-back reads it, and the hand-back's error is
  // swallowed. This git stands in for that maintenance by leaving its lock.
  it('starts no maintenance in its copy, so the hand-back reads a git folder nothing else writes', () => {
    const w = world();
    w.fixedUpstream();
    const bin = path.join(path.dirname(w.folder), 'bin');
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    put(path.join(bin, 'git'), [
      '#!/bin/sh',
      `"${real}" "$@"; s=$?`,
      'case " $* " in *" maintenance.auto=false "*) exit $s;; esac',
      'd=; f=; for a in "$@"; do case "$a" in --git-dir=*) d="${a#--git-dir=}";; fetch) f=1;; esac; done',
      '[ -n "$d" ] && [ -n "$f" ] && : > "$d/objects/maintenance.lock"',
      'exit $s',
    ].join('\n'));
    fs.chmodSync(path.join(bin, 'git'), 0o755);
    const r = pushPrivateFolder(w.folder, { message: 'x', env: { ...env, PATH: `${bin}:${process.env.PATH}` } });
    expect(r).toMatchObject({ pushed: false, caughtUp: 1 });
    expect(fs.existsSync(path.join(w.at, '.git/objects/maintenance.lock'))).toBe(false);
    expect(git(w.at, 'status', '--porcelain')).toBe('');
  });

  it('changes nothing when the repository cannot be reached', () => {
    const w = world();
    git(w.at, 'remote', 'set-url', 'origin', '/nowhere/at/all.git');
    const r = pushPrivateFolder(w.folder, { message: 'x', env });
    expect(r.pushed).toBe(false);
    expect(r.why).toMatch(/could not reach/);
    expect(read(path.join(w.at, 'tests/a-skill.test.mts'))).toBe('old\n');
  });
});
